//! The per-domain state root and the combined root.
//!
//! A state root is a cryptographic summary of the state after execution. The
//! Execution Engine produces one root per conflict domain plus one combined
//! root. The block header carries both in a digest item.
//!
//! Each domain root is the Merkle root over the records that domain changed. A
//! Merkle root is the top of a tree of hashes. Every record sits at a leaf, so
//! a later inclusion proof shows one record belongs to the domain without
//! sending the whole domain.
//!
//! The combined root is the Merkle root over the domain roots in domain order.
//! Two nodes running the same block reach the same domain roots, so they reach
//! the same combined root.

use codec::{Decode, Encode};
use scale_info::TypeInfo;
use sp_runtime::generic::{Digest, DigestItem};

use crate::engines::execution::ordering::order_domains;
use crate::engines::execution::partition::DomainPartitioner;
use crate::engines::execution::runner::{DomainOutcome, DomainRunner, DomainStore, ExecutionReport};
use crate::engines::manifest::{DeclaresAccess, PendingTransaction};
use crate::engines::manifest_guard::{ManifestGuard, MemoryStateStore};
use crate::engines::{CollectionId, KeyRange};
use crate::CERULEA_ENGINE_ID;

/// The separator mixed into the hash of an empty tree.
pub const EMPTY_DOMAIN: &[u8] = b"cerulea.roots.empty.v1";

/// The separator mixed into the hash of one record.
pub const LEAF_DOMAIN: &[u8] = b"cerulea.roots.leaf.v1";

/// The separator mixed into the hash of one tree node.
pub const NODE_DOMAIN: &[u8] = b"cerulea.roots.node.v1";

/// A state root.
#[derive(
    Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash, Encode, Decode, TypeInfo, Default,
)]
pub struct StateRoot(pub [u8; 32]);

impl StateRoot {
    /// Read the root as bytes.
    pub const fn as_bytes(&self) -> &[u8; 32] {
        &self.0
    }
}

/// The root of a tree holding zero records.
pub fn empty_root() -> StateRoot {
    StateRoot(sp_core::hashing::blake2_256(EMPTY_DOMAIN))
}

/// The hash of one changed record.
///
/// A record that the domain removed hashes under a separate tag, so a removal
/// and a write of empty bytes take two different hashes.
pub fn leaf_hash(collection: &CollectionId, key: &[u8], value: Option<&[u8]>) -> [u8; 32] {
    let mut preimage = Vec::with_capacity(LEAF_DOMAIN.len() + 64 + key.len());
    preimage.extend_from_slice(LEAF_DOMAIN);
    preimage.extend_from_slice(collection.as_bytes());
    preimage.extend_from_slice(&(key.len() as u32).to_be_bytes());
    preimage.extend_from_slice(key);
    match value {
        Some(body) => {
            preimage.push(1);
            preimage.extend_from_slice(&(body.len() as u32).to_be_bytes());
            preimage.extend_from_slice(body);
        }
        None => preimage.push(0),
    }
    sp_core::hashing::blake2_256(&preimage)
}

/// The hash of one tree node.
pub fn node_hash(left: &[u8; 32], right: &[u8; 32]) -> [u8; 32] {
    let mut preimage = Vec::with_capacity(NODE_DOMAIN.len() + 64);
    preimage.extend_from_slice(NODE_DOMAIN);
    preimage.extend_from_slice(left);
    preimage.extend_from_slice(right);
    sp_core::hashing::blake2_256(&preimage)
}

/// The Merkle root over a list of leaf hashes.
///
/// A level holding an odd count carries the last hash up unchanged. An empty
/// list takes the empty root.
pub fn merkle_root(leaves: &[[u8; 32]]) -> StateRoot {
    if leaves.is_empty() {
        return empty_root();
    }
    let mut level: Vec<[u8; 32]> = leaves.to_vec();
    while level.len() > 1 {
        let mut next = Vec::with_capacity(level.len().div_ceil(2));
        let mut index = 0;
        while index < level.len() {
            if index + 1 < level.len() {
                next.push(node_hash(&level[index], &level[index + 1]));
            } else {
                next.push(level[index]);
            }
            index += 2;
        }
        level = next;
    }
    StateRoot(level[0])
}

/// The state root of one domain.
///
/// The root summarises the records the domain changed. The changes read back in
/// key order, so every node builds the same tree.
pub fn domain_root(outcome: &DomainOutcome) -> StateRoot {
    let leaves: Vec<[u8; 32]> = outcome
        .changes
        .iter()
        .map(|(collection, key, value)| leaf_hash(collection, key, value.as_deref()))
        .collect();
    merkle_root(&leaves)
}

/// The per-domain roots and the combined root of one block.
#[derive(Clone, Debug, PartialEq, Eq, Encode, Decode, TypeInfo, Default)]
pub struct StateRoots {
    /// One root per domain, in domain order.
    pub domains: Vec<StateRoot>,
    /// The root over the domain roots.
    pub combined: StateRoot,
}

impl StateRoots {
    /// Build the roots from a list of domain roots.
    pub fn from_domain_roots(domains: Vec<StateRoot>) -> Self {
        let leaves: Vec<[u8; 32]> = domains.iter().map(|root| root.0).collect();
        let combined = merkle_root(&leaves);
        StateRoots { domains, combined }
    }

    /// Build the roots from an execution report.
    pub fn from_report(report: &ExecutionReport) -> Self {
        let domains = report.domains.iter().map(domain_root).collect();
        StateRoots::from_domain_roots(domains)
    }

    /// Report whether the combined root matches the domain roots.
    pub fn consistent(&self) -> bool {
        let leaves: Vec<[u8; 32]> = self.domains.iter().map(|root| root.0).collect();
        merkle_root(&leaves) == self.combined
    }

    /// The number of domains the block carried.
    pub fn len(&self) -> usize {
        self.domains.len()
    }

    /// Report whether the block carried zero domains.
    pub fn is_empty(&self) -> bool {
        self.domains.is_empty()
    }

    /// The digest item the block header carries.
    pub fn digest_item(&self) -> DigestItem {
        DigestItem::Consensus(CERULEA_ENGINE_ID, self.encode())
    }

    /// Read the roots out of a block header digest.
    ///
    /// The call reports nothing where the header carries no Cerulea state root
    /// item.
    pub fn from_digest(digest: &Digest) -> Option<StateRoots> {
        digest.logs().iter().find_map(|item| match item {
            DigestItem::Consensus(engine, payload) if *engine == CERULEA_ENGINE_ID => {
                StateRoots::decode(&mut &payload[..]).ok()
            }
            _ => None,
        })
    }
}

/// Partition, deterministically order, and execute pending transactions across
/// conflict domains, returning per-domain and combined state roots (`CHN-001`..`004`).
pub fn execute_pending_domains(
    pending: &[PendingTransaction],
    workers: Option<usize>,
) -> StateRoots {
    if pending.is_empty() {
        return StateRoots::from_domain_roots(Vec::new());
    }
    let mut ordered = DomainPartitioner::new().partition_domains(pending);
    order_domains(pending, &mut ordered);
    let runner = match workers {
        Some(count) => DomainRunner::with_workers(count),
        None => DomainRunner::across_available_cores(),
    };
    let mut state = MemoryStateStore::new();
    let report = runner.run(
        pending,
        &ordered,
        &mut state,
        &|transaction: &PendingTransaction, guard: &mut ManifestGuard<'_, DomainStore<'_>>| {
            for access in transaction.manifest().reads.iter() {
                let key = match &access.keys {
                    KeyRange::Exact(k) | KeyRange::Prefix(k) => k.as_slice(),
                    KeyRange::Full => &[],
                };
                let _ = guard.read(&access.collection, key)?;
            }
            for access in transaction.manifest().writes.iter() {
                let key = match &access.keys {
                    KeyRange::Exact(k) | KeyRange::Prefix(k) => k.as_slice(),
                    KeyRange::Full => &[],
                };
                guard.write(&access.collection, key, transaction.body.clone())?;
            }
            Ok(())
        },
    );
    StateRoots::from_report(&report)
}

#[cfg(test)]
#[path = "roots_tests.rs"]
mod tests;
