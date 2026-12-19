use super::*;
use crate::engines::manifest::{AccessManifest, CollectionAccess, PendingTransaction};
use crate::engines::{CollectionId, TransactionClass};

fn parcel() -> CollectionId {
    CollectionId::from_name("parcel")
}

fn pending_transaction(
    hash_seed: u8,
    arrival: u64,
    class: TransactionClass,
    key: &[u8],
) -> PendingTransaction {
    let manifest =
        AccessManifest::build(class, vec![], vec![CollectionAccess::exact(parcel(), key)])
            .expect("the manifest builds");
    PendingTransaction::new([hash_seed; 32], arrival, manifest, vec![hash_seed])
}

#[test]
fn the_heaviest_class_runs_first() {
    let pending = vec![
        pending_transaction(1, 1, TransactionClass::Routine, b"k"),
        pending_transaction(2, 2, TransactionClass::Constitutional, b"k"),
        pending_transaction(3, 3, TransactionClass::Financial, b"k"),
        pending_transaction(4, 4, TransactionClass::Structural, b"k"),
    ];
    let order = order_members(&pending, &[0, 1, 2, 3]);
    assert_eq!(order, vec![1, 3, 2, 0]);
}

#[test]
fn one_class_runs_in_arrival_order() {
    let pending = vec![
        pending_transaction(9, 30, TransactionClass::Routine, b"k"),
        pending_transaction(8, 10, TransactionClass::Routine, b"k"),
        pending_transaction(7, 20, TransactionClass::Routine, b"k"),
    ];
    let order = order_members(&pending, &[0, 1, 2]);
    assert_eq!(order, vec![1, 2, 0]);
}

#[test]
fn one_arrival_position_runs_in_hash_order() {
    let pending = vec![
        pending_transaction(9, 5, TransactionClass::Routine, b"k"),
        pending_transaction(2, 5, TransactionClass::Routine, b"k"),
        pending_transaction(5, 5, TransactionClass::Routine, b"k"),
    ];
    let order = order_members(&pending, &[0, 1, 2]);
    assert_eq!(order, vec![1, 2, 0]);
}

#[test]
fn the_class_rule_outranks_the_arrival_rule() {
    let pending = vec![
        pending_transaction(1, 1, TransactionClass::Routine, b"k"),
        pending_transaction(2, 99, TransactionClass::Financial, b"k"),
    ];
    assert_eq!(order_members(&pending, &[0, 1]), vec![1, 0]);
}

#[test]
fn the_arrival_rule_outranks_the_hash_rule() {
    let pending = vec![
        pending_transaction(1, 9, TransactionClass::Routine, b"k"),
        pending_transaction(9, 1, TransactionClass::Routine, b"k"),
    ];
    assert_eq!(order_members(&pending, &[0, 1]), vec![1, 0]);
}

#[test]
fn the_order_repeats_for_every_node() {
    let pending: Vec<PendingTransaction> = (0..40u8)
        .map(|index| {
            let class = match index % 4 {
                0 => TransactionClass::Routine,
                1 => TransactionClass::Financial,
                2 => TransactionClass::Structural,
                _ => TransactionClass::Constitutional,
            };
            pending_transaction(index, (index as u64 * 7) % 13, class, b"k")
        })
        .collect();
    let members: Vec<usize> = (0..pending.len()).collect();
    let first = order_members(&pending, &members);
    let mut shuffled = members.clone();
    shuffled.reverse();
    let second = order_members(&pending, &shuffled);
    assert_eq!(first, second);
    assert_eq!(first.len(), pending.len());
}

#[test]
fn the_engine_partitions_and_orders_in_one_pass() {
    let pending = vec![
        pending_transaction(1, 5, TransactionClass::Routine, b"a"),
        pending_transaction(2, 1, TransactionClass::Constitutional, b"a"),
        pending_transaction(3, 1, TransactionClass::Routine, b"b"),
    ];
    let engine = DomainPartitioner::new();
    let domains = ExecutionEngine::partition(&engine, &pending);
    assert_eq!(domains.len(), 2);
    assert_eq!(domains[0].members, vec![1, 0]);
    assert_eq!(domains[0].highest_class, TransactionClass::Constitutional);
    assert_eq!(domains[1].members, vec![2]);
    assert_eq!(
        ExecutionEngine::order(&engine, &pending, &[0, 1]),
        vec![1, 0]
    );
}

#[test]
fn the_engine_names_itself() {
    assert_eq!(DomainPartitioner::KIND, EngineKind::Execution);
    assert_eq!(DomainPartitioner::engine_name(), "Execution Engine");
}

#[test]
fn an_empty_domain_orders_to_an_empty_list() {
    let pending: Vec<PendingTransaction> = Vec::new();
    assert!(order_members(&pending, &[]).is_empty());
    let mut domains: Vec<ConflictDomain> = Vec::new();
    order_domains(&pending, &mut domains);
    assert!(domains.is_empty());
}

#[test]
fn a_sort_key_reads_the_three_rules() {
    let heavy = OrderKey::of(&pending_transaction(
        1,
        1,
        TransactionClass::Constitutional,
        b"k",
    ));
    let light = OrderKey::of(&pending_transaction(1, 1, TransactionClass::Routine, b"k"));
    assert!(heavy < light);
    let early = OrderKey::of(&pending_transaction(1, 1, TransactionClass::Routine, b"k"));
    let late = OrderKey::of(&pending_transaction(1, 2, TransactionClass::Routine, b"k"));
    assert!(early < late);
}
