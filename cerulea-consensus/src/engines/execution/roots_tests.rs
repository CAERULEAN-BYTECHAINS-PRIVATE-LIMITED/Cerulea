use super::*;
use crate::engines::execution::partition::DomainPartitioner;
use crate::engines::execution::runner::{DomainRunner, DomainStore};
use crate::engines::manifest::{AccessManifest, CollectionAccess, PendingTransaction};
use crate::engines::manifest_guard::{ManifestGuard, MemoryStateStore};
use crate::engines::{EngineError, ExecutionEngine, KeyRange, TransactionClass};

fn parcel() -> CollectionId {
    CollectionId::from_name("parcel")
}

fn holder() -> CollectionId {
    CollectionId::from_name("holder")
}

fn writer(seed: u8, collection: CollectionId, key: &[u8]) -> PendingTransaction {
    let manifest = AccessManifest::build(
        TransactionClass::Routine,
        vec![],
        vec![CollectionAccess::exact(collection, key)],
    )
    .expect("the manifest builds");
    PendingTransaction::new([seed; 32], seed as u64, manifest, key.to_vec())
}

fn write_body(
    transaction: &PendingTransaction,
    guard: &mut ManifestGuard<'_, DomainStore<'_>>,
) -> Result<(), EngineError> {
    let access = transaction
        .manifest
        .writes
        .first()
        .expect("one write declared");
    let key = match &access.keys {
        KeyRange::Exact(key) => key.clone(),
        _ => Vec::new(),
    };
    guard.write(&access.collection, &key, vec![transaction.hash[0]])?;
    Ok(())
}

fn run(workers: usize, pending: &[PendingTransaction]) -> StateRoots {
    let domains = ExecutionEngine::partition(&DomainPartitioner::new(), pending);
    let mut state = MemoryStateStore::new();
    let report =
        DomainRunner::with_workers(workers).run(pending, &domains, &mut state, &write_body);
    StateRoots::from_report(&report)
}

#[test]
fn two_disjoint_domains_produce_identical_roots_on_every_node() {
    let pending = vec![
        writer(1, parcel(), b"parcel-1"),
        writer(2, holder(), b"holder-1"),
        writer(3, parcel(), b"parcel-2"),
    ];
    let serial = run(1, &pending);
    let parallel = run(8, &pending);
    assert_eq!(serial, parallel);
    assert_eq!(serial.len(), 3);
    assert!(serial.consistent());
}

#[test]
fn a_block_carries_one_root_per_domain_plus_a_combined_root() {
    let pending = vec![
        writer(1, parcel(), b"parcel-1"),
        writer(2, holder(), b"holder-1"),
    ];
    let roots = run(4, &pending);
    assert_eq!(roots.domains.len(), 2);
    assert_ne!(roots.domains[0], roots.domains[1]);
    assert_ne!(roots.combined, empty_root());
    assert!(roots.consistent());
}

#[test]
fn a_changed_record_changes_the_domain_root() {
    let first = run(1, &[writer(1, parcel(), b"parcel-1")]);
    let second = run(1, &[writer(2, parcel(), b"parcel-1")]);
    assert_ne!(first.domains[0], second.domains[0]);
    assert_ne!(first.combined, second.combined);
}

#[test]
fn the_domain_order_reaches_the_combined_root() {
    let one = StateRoot([1u8; 32]);
    let two = StateRoot([2u8; 32]);
    let forward = StateRoots::from_domain_roots(vec![one, two]);
    let backward = StateRoots::from_domain_roots(vec![two, one]);
    assert_ne!(forward.combined, backward.combined);
}

#[test]
fn an_empty_block_takes_the_empty_root() {
    let roots = StateRoots::from_domain_roots(Vec::new());
    assert_eq!(roots.combined, empty_root());
    assert!(roots.is_empty());
    assert!(roots.consistent());
}

#[test]
fn a_removal_and_an_empty_write_take_two_leaf_hashes() {
    let removed = leaf_hash(&parcel(), b"k", None);
    let emptied = leaf_hash(&parcel(), b"k", Some(&[]));
    assert_ne!(removed, emptied);
}

#[test]
fn two_keys_of_one_collection_take_two_leaf_hashes() {
    assert_ne!(
        leaf_hash(&parcel(), b"a", Some(b"v")),
        leaf_hash(&parcel(), b"b", Some(b"v"))
    );
    assert_ne!(
        leaf_hash(&parcel(), b"a", Some(b"v")),
        leaf_hash(&holder(), b"a", Some(b"v"))
    );
}

#[test]
fn a_key_boundary_never_shifts_into_the_value() {
    // The length prefix keeps two splits of the same bytes apart.
    assert_ne!(
        leaf_hash(&parcel(), b"ab", Some(b"c")),
        leaf_hash(&parcel(), b"a", Some(b"bc"))
    );
}

#[test]
fn the_merkle_root_handles_an_odd_level() {
    let leaves = [[1u8; 32], [2u8; 32], [3u8; 32]];
    let root = merkle_root(&leaves);
    let expected = node_hash(&node_hash(&leaves[0], &leaves[1]), &leaves[2]);
    assert_eq!(root, StateRoot(expected));
}

#[test]
fn one_leaf_is_its_own_root() {
    assert_eq!(merkle_root(&[[7u8; 32]]), StateRoot([7u8; 32]));
}

#[test]
fn the_roots_round_trip_through_the_block_header_digest() {
    let pending = vec![
        writer(1, parcel(), b"parcel-1"),
        writer(2, holder(), b"holder-1"),
    ];
    let roots = run(2, &pending);
    let mut digest = Digest::default();
    digest.push(roots.digest_item());
    let read = StateRoots::from_digest(&digest).expect("the header carries the roots");
    assert_eq!(read, roots);
    assert!(read.consistent());
}

#[test]
fn a_header_without_the_item_reports_nothing() {
    let digest = Digest::default();
    assert!(StateRoots::from_digest(&digest).is_none());
}

#[test]
fn a_tampered_combined_root_fails_the_check() {
    let mut roots = StateRoots::from_domain_roots(vec![StateRoot([1u8; 32])]);
    assert!(roots.consistent());
    roots.combined = StateRoot([9u8; 32]);
    assert!(!roots.consistent());
}

#[test]
fn a_state_root_reads_back_its_bytes() {
    let root = StateRoot([4u8; 32]);
    assert_eq!(root.as_bytes(), &[4u8; 32]);
}
