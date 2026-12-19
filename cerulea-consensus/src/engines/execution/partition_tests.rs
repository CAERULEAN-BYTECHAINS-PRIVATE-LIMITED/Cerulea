use super::*;
use crate::engines::manifest::{AccessManifest, CollectionAccess, PendingTransaction};

fn parcel() -> CollectionId {
    CollectionId::from_name("parcel")
}

fn holder() -> CollectionId {
    CollectionId::from_name("holder")
}

fn transaction(
    member: u8,
    class: TransactionClass,
    reads: Vec<CollectionAccess>,
    writes: Vec<CollectionAccess>,
) -> PendingTransaction {
    let manifest = AccessManifest::build(class, reads, writes).expect("the manifest builds");
    PendingTransaction::new([member; 32], member as u64, manifest, vec![member])
}

fn writes_key(member: u8, key: &[u8]) -> PendingTransaction {
    transaction(
        member,
        TransactionClass::Routine,
        vec![],
        vec![CollectionAccess::exact(parcel(), key)],
    )
}

#[test]
fn a_disjoint_set_joins_and_answers() {
    let mut set = DisjointSet::new(5);
    assert_eq!(set.len(), 5);
    assert!(!set.is_empty());
    assert!(set.union(0, 1));
    assert!(!set.union(1, 0));
    assert!(set.union(1, 2));
    assert_eq!(set.find(0), set.find(2));
    assert_ne!(set.find(0), set.find(3));
    assert!(DisjointSet::new(0).is_empty());
}

#[test]
fn two_transactions_writing_one_key_share_a_domain() {
    let pending = vec![writes_key(1, b"parcel-1"), writes_key(2, b"parcel-1")];
    let domains = DomainPartitioner::new().partition_domains(&pending);
    assert_eq!(domains.len(), 1);
    assert_eq!(domains[0].members, vec![0, 1]);
}

#[test]
fn two_transactions_writing_two_keys_take_two_domains() {
    let pending = vec![writes_key(1, b"parcel-1"), writes_key(2, b"parcel-2")];
    let domains = DomainPartitioner::new().partition_domains(&pending);
    assert_eq!(domains.len(), 2);
    assert_eq!(domains[0].members, vec![0]);
    assert_eq!(domains[1].members, vec![1]);
}

#[test]
fn two_collections_holding_the_same_key_stay_apart() {
    let pending = vec![
        writes_key(1, b"row-1"),
        transaction(
            2,
            TransactionClass::Routine,
            vec![],
            vec![CollectionAccess::exact(holder(), b"row-1")],
        ),
    ];
    let domains = DomainPartitioner::new().partition_domains(&pending);
    assert_eq!(domains.len(), 2);
}

#[test]
fn a_chain_of_conflicts_becomes_one_domain() {
    let pending = vec![
        writes_key(1, b"a"),
        transaction(
            2,
            TransactionClass::Routine,
            vec![],
            vec![
                CollectionAccess::exact(parcel(), b"a"),
                CollectionAccess::exact(parcel(), b"b"),
            ],
        ),
        writes_key(3, b"b"),
        writes_key(4, b"z"),
    ];
    let domains = DomainPartitioner::new().partition_domains(&pending);
    assert_eq!(domains.len(), 2);
    assert_eq!(domains[0].members, vec![0, 1, 2]);
    assert_eq!(domains[1].members, vec![3]);
}

#[test]
fn a_write_that_meets_a_read_joins_one_domain() {
    let pending = vec![
        writes_key(1, b"parcel-1"),
        transaction(
            2,
            TransactionClass::Routine,
            vec![CollectionAccess::exact(parcel(), b"parcel-1")],
            vec![CollectionAccess::exact(holder(), b"holder-9")],
        ),
    ];
    let domains = DomainPartitioner::new().partition_domains(&pending);
    assert_eq!(domains.len(), 1);
}

#[test]
fn two_reads_of_one_key_stay_apart() {
    let read_only = |member: u8| {
        transaction(
            member,
            TransactionClass::Routine,
            vec![CollectionAccess::exact(parcel(), b"parcel-1")],
            vec![CollectionAccess::exact(holder(), &[member])],
        )
    };
    let pending = vec![read_only(1), read_only(2)];
    let domains = DomainPartitioner::new().partition_domains(&pending);
    assert_eq!(domains.len(), 2);
}

#[test]
fn a_prefix_write_joins_every_key_beneath_it() {
    let pending = vec![
        transaction(
            1,
            TransactionClass::Routine,
            vec![],
            vec![CollectionAccess::prefix(parcel(), b"north-")],
        ),
        writes_key(2, b"north-1"),
        writes_key(3, b"north-2"),
        writes_key(4, b"south-1"),
    ];
    let domains = DomainPartitioner::new().partition_domains(&pending);
    assert_eq!(domains.len(), 2);
    assert_eq!(domains[0].members, vec![0, 1, 2]);
    assert_eq!(domains[1].members, vec![3]);
}

#[test]
fn two_prefix_writes_that_nest_join_one_domain() {
    let pending = vec![
        transaction(
            1,
            TransactionClass::Routine,
            vec![],
            vec![CollectionAccess::prefix(parcel(), b"north-")],
        ),
        transaction(
            2,
            TransactionClass::Routine,
            vec![],
            vec![CollectionAccess::prefix(parcel(), b"north-east-")],
        ),
        transaction(
            3,
            TransactionClass::Routine,
            vec![],
            vec![CollectionAccess::prefix(parcel(), b"south-")],
        ),
    ];
    let domains = DomainPartitioner::new().partition_domains(&pending);
    assert_eq!(domains.len(), 2);
    assert_eq!(domains[0].members, vec![0, 1]);
    assert_eq!(domains[1].members, vec![2]);
}

#[test]
fn a_whole_collection_write_joins_every_transaction_touching_it() {
    let pending = vec![
        writes_key(1, b"parcel-1"),
        transaction(
            2,
            TransactionClass::Structural,
            vec![],
            vec![CollectionAccess::full(parcel())],
        ),
        writes_key(3, b"parcel-9"),
        transaction(
            4,
            TransactionClass::Routine,
            vec![],
            vec![CollectionAccess::exact(holder(), b"holder-1")],
        ),
    ];
    let domains = DomainPartitioner::new().partition_domains(&pending);
    assert_eq!(domains.len(), 2);
    assert_eq!(domains[0].members, vec![0, 1, 2]);
    assert_eq!(domains[1].members, vec![3]);
    assert_eq!(domains[0].highest_class, TransactionClass::Structural);
}

#[test]
fn a_whole_collection_read_meets_every_write_of_that_collection() {
    let pending = vec![
        writes_key(1, b"parcel-1"),
        transaction(
            2,
            TransactionClass::Routine,
            vec![CollectionAccess::full(parcel())],
            vec![CollectionAccess::exact(holder(), b"holder-2")],
        ),
    ];
    let domains = DomainPartitioner::new().partition_domains(&pending);
    assert_eq!(domains.len(), 1);
}

#[test]
fn whole_collection_reads_without_writes_remain_independent() {
    let pending = vec![
        transaction(
            1,
            TransactionClass::Routine,
            vec![CollectionAccess::full(parcel())],
            vec![],
        ),
        transaction(
            2,
            TransactionClass::Routine,
            vec![CollectionAccess::full(parcel())],
            vec![],
        ),
    ];
    let domains = DomainPartitioner::new().partition_domains(&pending);
    assert_eq!(domains.len(), 2);
    assert_eq!(domains[0].members, vec![0]);
    assert_eq!(domains[1].members, vec![1]);
}

#[test]
fn a_write_connects_whole_collection_readers() {
    let pending = vec![
        transaction(
            1,
            TransactionClass::Routine,
            vec![CollectionAccess::full(parcel())],
            vec![],
        ),
        transaction(
            2,
            TransactionClass::Routine,
            vec![CollectionAccess::full(parcel())],
            vec![],
        ),
        writes_key(3, b"parcel-1"),
    ];
    let domains = DomainPartitioner::new().partition_domains(&pending);
    assert_eq!(domains.len(), 1);
    assert_eq!(domains[0].members, vec![0, 1, 2]);
}

#[test]
fn partition_matches_pairwise_manifest_conflicts() {
    let accesses = vec![
        CollectionAccess::full(parcel()),
        CollectionAccess::prefix(parcel(), b"a"),
        CollectionAccess::prefix(parcel(), b"ab"),
        CollectionAccess::exact(parcel(), b"ab1"),
        CollectionAccess::exact(parcel(), b"b1"),
        CollectionAccess::full(holder()),
    ];
    for left in &accesses {
        for right in &accesses {
            for left_writes in [false, true] {
                for right_writes in [false, true] {
                    let make = |id, access: &CollectionAccess, writes| {
                        transaction(
                            id,
                            TransactionClass::Routine,
                            if writes { vec![] } else { vec![access.clone()] },
                            if writes { vec![access.clone()] } else { vec![] },
                        )
                    };
                    let pending =
                        vec![make(1, left, left_writes), make(2, right, right_writes)];
                    let expected_conflict = pending[0].manifest.touches(&pending[1].manifest);
                    let domains = DomainPartitioner::new().partition_domains(&pending);
                    assert_eq!(domains.len() == 1, expected_conflict);
                }
            }
        }
    }
}

#[test]
fn a_domain_carries_the_highest_class_present() {
    let pending = vec![
        transaction(
            1,
            TransactionClass::Routine,
            vec![],
            vec![CollectionAccess::exact(parcel(), b"k")],
        ),
        transaction(
            2,
            TransactionClass::Constitutional,
            vec![],
            vec![CollectionAccess::exact(parcel(), b"k")],
        ),
    ];
    let domains = DomainPartitioner::new().partition_domains(&pending);
    assert_eq!(domains.len(), 1);
    assert_eq!(domains[0].highest_class, TransactionClass::Constitutional);
}

#[test]
fn an_empty_pending_list_produces_no_domain() {
    let pending: Vec<PendingTransaction> = Vec::new();
    assert!(DomainPartitioner::new()
        .partition_domains(&pending)
        .is_empty());
}

#[test]
fn every_transaction_lands_in_exactly_one_domain() {
    let pending: Vec<PendingTransaction> = (0..64u8)
        .map(|index| writes_key(index, format!("key-{}", index % 16).as_bytes()))
        .collect();
    let domains = DomainPartitioner::new().partition_domains(&pending);
    assert_eq!(domains.len(), 16);
    let mut seen: Vec<usize> = domains
        .iter()
        .flat_map(|domain| domain.members.clone())
        .collect();
    seen.sort_unstable();
    assert_eq!(seen, (0..64).collect::<Vec<_>>());
    for domain in &domains {
        assert_eq!(domain.len(), 4);
        assert!(!domain.is_empty());
    }
}

#[test]
fn the_partition_repeats_for_every_node() {
    let pending = vec![
        writes_key(1, b"a"),
        writes_key(2, b"b"),
        writes_key(3, b"a"),
        transaction(
            4,
            TransactionClass::Financial,
            vec![CollectionAccess::exact(parcel(), b"b")],
            vec![CollectionAccess::prefix(holder(), b"h-")],
        ),
    ];
    let first = DomainPartitioner::new().partition_domains(&pending);
    let second = DomainPartitioner::new().partition_domains(&pending);
    assert_eq!(first, second);
    assert_eq!(first[0].members, vec![0, 2]);
    assert_eq!(first[1].members, vec![1, 3]);
}
