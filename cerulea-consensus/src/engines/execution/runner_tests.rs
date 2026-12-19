use super::*;
use crate::engines::execution::partition::DomainPartitioner;
use crate::engines::manifest::{AccessManifest, CollectionAccess, PendingTransaction};
use crate::engines::ExecutionEngine;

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

/// The body writes its own hash seed into the key it declared.
fn write_body(
    transaction: &PendingTransaction,
    guard: &mut ManifestGuard<'_, DomainStore<'_>>,
) -> Result<(), EngineError> {
    let access = transaction
        .manifest
        .writes
        .first()
        .expect("the transaction declares one write");
    let key = match &access.keys {
        crate::engines::KeyRange::Exact(key) => key.clone(),
        _ => Vec::new(),
    };
    guard.write(&access.collection, &key, vec![transaction.hash[0]])?;
    Ok(())
}

fn run_block(
    workers: usize,
    pending: &[PendingTransaction],
) -> (MemoryStateStore, ExecutionReport) {
    let domains = ExecutionEngine::partition(&DomainPartitioner::new(), pending);
    let mut state = MemoryStateStore::new();
    let report =
        DomainRunner::with_workers(workers).run(pending, &domains, &mut state, &write_body);
    (state, report)
}

#[test]
fn two_disjoint_domains_run_in_parallel_and_produce_one_state() {
    let pending = vec![
        writer(1, parcel(), b"parcel-1"),
        writer(2, holder(), b"holder-1"),
    ];
    let (state, report) = run_block(4, &pending);
    assert_eq!(report.domains.len(), 2);
    assert_eq!(report.applied_count(), 2);
    assert_eq!(report.aborted_count(), 0);
    assert_eq!(state.read(&parcel(), b"parcel-1"), Some(vec![1]));
    assert_eq!(state.read(&holder(), b"holder-1"), Some(vec![2]));
}

#[test]
fn one_worker_and_many_workers_reach_the_same_state() {
    let pending: Vec<PendingTransaction> = (1..=32u8)
        .map(|index| writer(index, parcel(), format!("parcel-{}", index).as_bytes()))
        .collect();
    let (serial, serial_report) = run_block(1, &pending);
    let (parallel, parallel_report) = run_block(8, &pending);
    assert_eq!(serial.records(), parallel.records());
    assert_eq!(serial_report, parallel_report);
    assert_eq!(serial.len(), 32);
}

#[test]
fn two_transactions_on_one_key_run_in_order_inside_one_domain() {
    let pending = vec![
        writer(7, parcel(), b"parcel-1"),
        writer(3, parcel(), b"parcel-1"),
    ];
    let (state, report) = run_block(4, &pending);
    assert_eq!(report.domains.len(), 1);
    // Arrival sequence three runs ahead of arrival sequence seven, so the
    // later arrival leaves the final value.
    assert_eq!(report.domains[0].outcomes[0].member, 1);
    assert_eq!(report.domains[0].outcomes[1].member, 0);
    assert_eq!(state.read(&parcel(), b"parcel-1"), Some(vec![7]));
}

#[test]
fn a_transaction_reaching_outside_its_manifest_aborts_alone() {
    let honest = writer(1, parcel(), b"parcel-1");
    let stray = writer(2, parcel(), b"parcel-2");
    let pending = vec![honest, stray];
    let domains = ExecutionEngine::partition(&DomainPartitioner::new(), &pending);
    let mut state = MemoryStateStore::new();
    let body = |transaction: &PendingTransaction,
                guard: &mut ManifestGuard<'_, DomainStore<'_>>| {
        if transaction.hash[0] == 2 {
            // The stray transaction reaches a key it never declared.
            guard.write(&parcel(), b"parcel-9", vec![9])?;
        } else {
            guard.write(&parcel(), b"parcel-1", vec![1])?;
        }
        Ok(())
    };
    let report = DomainRunner::with_workers(2).run(&pending, &domains, &mut state, &body);
    assert_eq!(report.applied_count(), 1);
    assert_eq!(report.aborted_count(), 1);
    assert_eq!(state.read(&parcel(), b"parcel-1"), Some(vec![1]));
    assert_eq!(state.read(&parcel(), b"parcel-9"), None);
}

#[test]
fn an_abort_rolls_back_the_earlier_writes_of_that_transaction_alone() {
    let first = writer(1, parcel(), b"parcel-1");
    let manifest = AccessManifest::build(
        TransactionClass::Routine,
        vec![],
        vec![
            CollectionAccess::exact(parcel(), b"parcel-1"),
            CollectionAccess::exact(parcel(), b"parcel-2"),
        ],
    )
    .expect("the manifest builds");
    let second = PendingTransaction::new([2u8; 32], 2, manifest, vec![]);
    let pending = vec![first, second];
    let domains = ExecutionEngine::partition(&DomainPartitioner::new(), &pending);
    let mut state = MemoryStateStore::new();
    let body = |transaction: &PendingTransaction,
                guard: &mut ManifestGuard<'_, DomainStore<'_>>| {
        if transaction.hash[0] == 2 {
            guard.write(&parcel(), b"parcel-2", vec![22])?;
            guard.write(&parcel(), b"parcel-1", vec![21])?;
            guard.write(&holder(), b"holder-1", vec![23])?;
        } else {
            guard.write(&parcel(), b"parcel-1", vec![11])?;
        }
        Ok(())
    };
    let report = DomainRunner::with_workers(1).run(&pending, &domains, &mut state, &body);
    assert_eq!(report.applied_count(), 1);
    assert_eq!(report.aborted_count(), 1);
    assert_eq!(
        state.read(&parcel(), b"parcel-1"),
        Some(vec![11]),
        "the first transaction keeps its write"
    );
    assert_eq!(
        state.read(&parcel(), b"parcel-2"),
        None,
        "the aborted transaction leaves nothing behind"
    );
}

#[test]
fn a_domain_reads_the_value_an_earlier_member_wrote() {
    let pending = vec![
        writer(1, parcel(), b"parcel-1"),
        writer(2, parcel(), b"parcel-1"),
    ];
    let domains = ExecutionEngine::partition(&DomainPartitioner::new(), &pending);
    let mut state = MemoryStateStore::new();
    let seen: Mutex<Vec<Option<Vec<u8>>>> = Mutex::new(Vec::new());
    let body = |transaction: &PendingTransaction,
                guard: &mut ManifestGuard<'_, DomainStore<'_>>| {
        let before = guard.read(&parcel(), b"parcel-1")?;
        seen.lock().expect("the list stays available").push(before);
        guard.write(&parcel(), b"parcel-1", vec![transaction.hash[0]])?;
        Ok(())
    };
    DomainRunner::with_workers(1).run(&pending, &domains, &mut state, &body);
    let seen = seen.into_inner().expect("the list stays available");
    assert_eq!(seen, vec![None, Some(vec![1])]);
}

#[test]
fn a_domain_never_sees_the_changes_of_another_domain() {
    let pending = vec![
        writer(1, parcel(), b"parcel-1"),
        writer(2, holder(), b"holder-1"),
    ];
    let domains = ExecutionEngine::partition(&DomainPartitioner::new(), &pending);
    let mut state = MemoryStateStore::new();
    let body = |transaction: &PendingTransaction,
                guard: &mut ManifestGuard<'_, DomainStore<'_>>| {
        let access = transaction
            .manifest
            .writes
            .first()
            .expect("one write declared");
        let key = match &access.keys {
            crate::engines::KeyRange::Exact(key) => key.clone(),
            _ => Vec::new(),
        };
        // A read of the other domain key sits outside this manifest and
        // would abort. The domain reads its own key alone.
        let before = guard.read(&access.collection, &key)?;
        assert_eq!(before, None);
        guard.write(&access.collection, &key, vec![transaction.hash[0]])?;
        Ok(())
    };
    let report = DomainRunner::with_workers(2).run(&pending, &domains, &mut state, &body);
    assert_eq!(report.aborted_count(), 0);
}

#[test]
fn a_domain_reads_the_block_state_it_started_from() {
    let mut state = MemoryStateStore::new();
    state.place(parcel(), b"parcel-1", b"before".to_vec());
    let pending = vec![writer(1, parcel(), b"parcel-1")];
    let domains = ExecutionEngine::partition(&DomainPartitioner::new(), &pending);
    let body = |_: &PendingTransaction, guard: &mut ManifestGuard<'_, DomainStore<'_>>| {
        let before = guard.read(&parcel(), b"parcel-1")?;
        assert_eq!(before, Some(b"before".to_vec()));
        guard.write(&parcel(), b"parcel-1", b"after".to_vec())?;
        Ok(())
    };
    DomainRunner::with_workers(1).run(&pending, &domains, &mut state, &body);
    assert_eq!(state.read(&parcel(), b"parcel-1"), Some(b"after".to_vec()));
}

#[test]
fn a_removal_reaches_the_block_state() {
    let mut state = MemoryStateStore::new();
    state.place(parcel(), b"parcel-1", b"before".to_vec());
    let pending = vec![writer(1, parcel(), b"parcel-1")];
    let domains = ExecutionEngine::partition(&DomainPartitioner::new(), &pending);
    let body = |_: &PendingTransaction, guard: &mut ManifestGuard<'_, DomainStore<'_>>| {
        guard.remove(&parcel(), b"parcel-1")?;
        Ok(())
    };
    DomainRunner::with_workers(1).run(&pending, &domains, &mut state, &body);
    assert_eq!(state.read(&parcel(), b"parcel-1"), None);
    assert!(state.is_empty());
}

#[test]
fn an_empty_block_runs_to_an_empty_report() {
    let pending: Vec<PendingTransaction> = Vec::new();
    let mut state = MemoryStateStore::new();
    let report = DomainRunner::with_workers(4).run(&pending, &[], &mut state, &write_body);
    assert!(report.domains.is_empty());
    assert_eq!(report.applied_count(), 0);
}

#[test]
fn a_runner_holds_at_least_one_worker() {
    assert_eq!(DomainRunner::with_workers(0).workers(), 1);
    assert!(DomainRunner::across_available_cores().workers() >= 1);
    assert!(DomainRunner::default().workers() >= 1);
}
