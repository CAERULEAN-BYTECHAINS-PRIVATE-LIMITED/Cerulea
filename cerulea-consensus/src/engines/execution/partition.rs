//! The conflict domain partitioner.
//!
//! A conflict domain is a maximal set of pending transactions whose state
//! reaches never meet the state reaches of another domain. Domains execute on
//! their own cores and commit on their own.
//!
//! The partitioner builds a graph over the pending transactions. An edge joins
//! two transactions where a write of one meets a write or a read of the other,
//! inside one collection, over an overlapping key span. The connected
//! components of that graph become the domains.
//!
//! A disjoint set structure carries the components. Each transaction joins the
//! set once. Union and find both run in close to constant time, so the pass
//! visits each declared key byte and each stored prefix. It does not enumerate
//! every pair of transactions that conflicts on a popular key.

use std::collections::BTreeMap;

use crate::engines::manifest::DeclaresAccess;
use crate::engines::{CollectionId, ConflictDomain, KeyRange, TransactionClass};

/// A disjoint set over the pending transactions.
///
/// The structure answers whether two transactions already share a domain, and
/// joins two domains into one. Union by size keeps the trees shallow. Path
/// compression flattens a path on every lookup.
#[derive(Clone, Debug)]
pub struct DisjointSet {
    parent: Vec<usize>,
    size: Vec<usize>,
}

impl DisjointSet {
    /// Start a structure holding one member per pending transaction.
    pub fn new(members: usize) -> Self {
        DisjointSet {
            parent: (0..members).collect(),
            size: vec![1; members],
        }
    }

    /// The representative of the domain holding this member.
    pub fn find(&mut self, member: usize) -> usize {
        let mut root = member;
        while self.parent[root] != root {
            root = self.parent[root];
        }
        let mut walk = member;
        while self.parent[walk] != root {
            let next = self.parent[walk];
            self.parent[walk] = root;
            walk = next;
        }
        root
    }

    /// Join the domains holding two members.
    ///
    /// The call reports whether the two members sat in separate domains before.
    pub fn union(&mut self, left: usize, right: usize) -> bool {
        let mut left_root = self.find(left);
        let mut right_root = self.find(right);
        if left_root == right_root {
            return false;
        }
        if self.size[left_root] < self.size[right_root] {
            core::mem::swap(&mut left_root, &mut right_root);
        }
        self.parent[right_root] = left_root;
        self.size[left_root] = self.size[left_root].saturating_add(self.size[right_root]);
        true
    }

    /// The number of members held.
    pub fn len(&self) -> usize {
        self.parent.len()
    }

    /// Report whether the structure holds zero members.
    pub fn is_empty(&self) -> bool {
        self.parent.is_empty()
    }
}

/// One declared access, reduced to the shape the partitioner reads.
#[derive(Clone, Debug, PartialEq, Eq)]
struct Reach {
    member: usize,
    writes: bool,
}

/// Prefixes form a tree. Exact declarations occupy a separate terminal child,
/// so an exact key never covers a longer key starting with the same bytes.
#[derive(Default)]
struct Span {
    children: BTreeMap<Option<u8>, usize>,
    reaches: Vec<Reach>,
    subtree_writer: Option<usize>,
}

#[derive(Default)]
struct CollectionReaches {
    spans: Vec<Span>,
}

impl CollectionReaches {
    fn insert(&mut self, keys: &KeyRange, reach: Reach) {
        if self.spans.is_empty() {
            self.spans.push(Span::default());
        }
        let (bytes, exact): (&[u8], bool) = match keys {
            KeyRange::Full => (&[], false),
            KeyRange::Prefix(prefix) => (prefix, false),
            KeyRange::Exact(key) => (key, true),
        };
        let mut index = 0;
        for edge in bytes.iter().copied().map(Some).chain(exact.then_some(None)) {
            index = match self.spans[index].children.get(&edge).copied() {
                Some(child) => child,
                None => {
                    let child = self.spans.len();
                    self.spans.push(Span::default());
                    self.spans[index].children.insert(edge, child);
                    child
                }
            };
        }
        if reach.writes {
            self.spans[index].subtree_writer = Some(reach.member);
        }
        self.spans[index].reaches.push(reach);
    }
}

/// The Execution Engine partitioner.
///
/// The partitioner holds no state between passes. Two nodes running the same
/// pending list produce the same domains.
#[derive(Clone, Copy, Debug, Default)]
pub struct DomainPartitioner;

impl DomainPartitioner {
    /// Build a partitioner.
    pub fn new() -> Self {
        DomainPartitioner
    }

    /// Group the pending transactions into conflict domains.
    ///
    /// The returned domains appear in the order of their lowest member
    /// position. Members inside a domain appear in position order. The
    /// ordering step settles the execution order afterwards.
    pub fn partition_domains<T: DeclaresAccess>(&self, pending: &[T]) -> Vec<ConflictDomain> {
        let mut set = DisjointSet::new(pending.len());
        let mut reaches = collect_reaches(pending);
        for collection in reaches.values_mut() {
            join_collection(collection, &mut set);
        }
        assemble(pending, &mut set)
    }
}

fn collect_reaches<T: DeclaresAccess>(pending: &[T]) -> BTreeMap<CollectionId, CollectionReaches> {
    let mut reaches: BTreeMap<CollectionId, CollectionReaches> = BTreeMap::new();
    for (member, transaction) in pending.iter().enumerate() {
        let manifest = transaction.manifest();
        for (accesses, writes) in [(&manifest.writes, true), (&manifest.reads, false)] {
            for access in accesses.iter() {
                reaches
                    .entry(access.collection)
                    .or_default()
                    .insert(&access.keys, Reach { member, writes });
            }
        }
    }
    reaches
}

fn join_collection(collection: &mut CollectionReaches, set: &mut DisjointSet) {
    let spans = &mut collection.spans;
    // A reader connects to every writer underneath it. One representative
    // suffices here; the downward pass connects the rest to that same reader.
    for index in (0..spans.len()).rev() {
        if spans[index].subtree_writer.is_none() {
            let writer = spans[index]
                .children
                .values()
                .find_map(|&child| spans[child].subtree_writer);
            spans[index].subtree_writer = writer;
        }
    }
    let mut stack = vec![(0, None::<usize>, None::<usize>)];
    while let Some((index, mut reader, mut writer)) = stack.pop() {
        let span = &spans[index];
        if let (Some(parent_reader), Some(descendant_writer)) = (reader, span.subtree_writer) {
            set.union(parent_reader, descendant_writer);
        }
        for reach in &span.reaches {
            if let Some(parent) = writer {
                set.union(reach.member, parent);
            }
            if reach.writes {
                if let Some(parent) = reader {
                    set.union(reach.member, parent);
                }
                writer = Some(reach.member);
            } else {
                reader = Some(reach.member);
            }
            if let Some(descendant) = span.subtree_writer {
                set.union(reach.member, descendant);
            }
        }
        stack.extend(span.children.values().map(|&child| (child, reader, writer)));
    }
}

fn assemble<T: DeclaresAccess>(pending: &[T], set: &mut DisjointSet) -> Vec<ConflictDomain> {
    let mut grouped: BTreeMap<usize, Vec<usize>> = BTreeMap::new();
    for member in 0..pending.len() {
        let root = set.find(member);
        grouped.entry(root).or_default().push(member);
    }
    let mut domains: Vec<ConflictDomain> = grouped
        .into_values()
        .map(|members| {
            let highest_class = members
                .iter()
                .map(|member| pending[*member].class())
                .max()
                .unwrap_or(TransactionClass::Routine);
            ConflictDomain {
                members,
                highest_class,
            }
        })
        .collect();
    domains.sort_by_key(|domain| domain.members.first().copied().unwrap_or(usize::MAX));
    domains
}

#[cfg(test)]
#[path = "partition_tests.rs"]
mod tests;
