use super::*;
use crate::engines::execution::partition::DomainPartitioner;
use crate::engines::execution::runner::{DomainRunner, DomainStore};
use crate::engines::manifest::{AccessManifest, CollectionAccess, PendingTransaction};
use crate::engines::manifest_guard::{ManifestGuard, MemoryStateStore};
use crate::engines::{CollectionId, ExecutionEngine, StateAccess, TransactionClass};

fn parcel() -> CollectionId {
    CollectionId::from_name("parcel")
}

fn writer(seed: u8, key: &[u8]) -> PendingTransaction {
    let manifest = AccessManifest::build(
        TransactionClass::Routine,
        vec![],
        vec![CollectionAccess::exact(parcel(), key)],
    )
    .expect("the manifest builds");
    PendingTransaction::new([seed; 32], seed as u64, manifest, key.to_vec())
}

#[test]
fn the_standard_limits_hold_their_stated_values() {
    let limits = ResourceLimits::standard();
    assert_eq!(limits.computation, 100_000_000);
    assert_eq!(limits.memory, 64 * 1024 * 1024);
    assert_eq!(limits.storage, 1024 * 1024);
    assert_eq!(ResourceLimits::default(), limits);
    assert_eq!(ResourceMeter::default().limits(), limits);
}

#[test]
fn computation_past_the_limit_names_the_fix() {
    let mut meter = ResourceMeter::new(ResourceLimits::new(100, 1_000, 1_000));
    assert!(meter.charge_work(60).is_ok());
    let error = meter
        .charge_work(60)
        .expect_err("the meter reports the crossing");
    assert_eq!(
        error,
        EngineError::ComputationLimitCrossed {
            used: 120,
            limit: 100
        }
    );
    assert!(error.to_string().contains("Fix:"));
}

#[test]
fn memory_past_the_limit_names_the_fix() {
    let mut meter = ResourceMeter::new(ResourceLimits::new(1_000_000, 100, 1_000));
    assert!(meter.take_memory(80).is_ok());
    meter.give_memory(80);
    assert!(meter.take_memory(90).is_ok());
    let error = meter
        .take_memory(20)
        .expect_err("the meter reports the crossing");
    assert_eq!(
        error,
        EngineError::MemoryLimitCrossed {
            used: 110,
            limit: 100
        }
    );
    assert!(error.to_string().contains("Fix:"));
}

#[test]
fn storage_past_the_limit_names_the_fix() {
    let mut meter = ResourceMeter::new(ResourceLimits::new(1_000_000, 1_000, 50));
    assert!(meter.charge_storage(30).is_ok());
    let error = meter
        .charge_storage(30)
        .expect_err("the meter reports the crossing");
    assert_eq!(
        error,
        EngineError::StorageLimitCrossed {
            used: 60,
            limit: 50
        }
    );
    assert!(error.to_string().contains("Fix:"));
}

#[test]
fn memory_records_the_highest_moment() {
    let mut meter = ResourceMeter::new(ResourceLimits::new(1_000_000, 1_000, 1_000));
    meter.take_memory(400).expect("the take lands");
    meter.take_memory(300).expect("the take lands");
    meter.give_memory(500);
    meter.take_memory(100).expect("the take lands");
    assert_eq!(meter.used().peak_memory, 700);
    assert_eq!(meter.used().held_memory, 300);
}

#[test]
fn overflowing_resource_counters_are_rejected_at_the_maximum_limit() {
    let limits = ResourceLimits::new(u64::MAX, u64::MAX, u64::MAX);
    let mut computation = ResourceMeter::new(limits);
    assert!(computation.charge_work(u64::MAX).is_ok());
    assert!(computation.charge_work(1).is_err());
    let mut memory = ResourceMeter::new(limits);
    assert!(memory.take_memory(u64::MAX).is_ok());
    assert!(memory.take_memory(1).is_err());
    let mut storage = ResourceMeter::new(limits);
    assert!(storage.charge_storage(u64::MAX).is_ok());
    assert!(storage.charge_storage(1).is_err());
    assert!(ResourceMeter::new(limits).charge_read(u64::MAX).is_err());
    assert!(ResourceMeter::new(limits)
        .charge_write(u64::MAX, 1)
        .is_err());
    assert!(ResourceMeter::new(limits).charge_removal(u64::MAX).is_err());
}

#[test]
fn an_access_charges_a_unit_cost_and_a_byte_cost() {
    let mut meter = ResourceMeter::default();
    meter.charge_read(10).expect("the read lands");
    assert_eq!(meter.used().computation, READ_UNIT_COST + 10);
    assert_eq!(meter.used().peak_memory, 10);
    meter.charge_write(4, 6).expect("the write lands");
    assert_eq!(
        meter.used().computation,
        READ_UNIT_COST + 10 + WRITE_UNIT_COST + 20
    );
    assert_eq!(meter.used().storage, 10);
    meter.charge_removal(4).expect("the removal lands");
    assert_eq!(meter.used().storage, 14);
}

#[test]
fn the_guard_charges_every_access_it_passes() {
    let manifest = AccessManifest::build(
        TransactionClass::Routine,
        vec![],
        vec![CollectionAccess::exact(parcel(), b"parcel-1")],
    )
    .expect("the manifest builds");
    let mut store = MemoryStateStore::new();
    let mut guard = ManifestGuard::new(&manifest, &mut store);
    guard
        .write(&parcel(), b"parcel-1", vec![7; 100])
        .expect("the write passes");
    let used = guard.meter().used();
    assert_eq!(used.storage, 108);
    assert!(used.computation >= WRITE_UNIT_COST);
}

#[test]
fn a_transaction_crossing_a_storage_limit_aborts_alone() {
    let pending = vec![writer(1, b"parcel-1"), writer(2, b"parcel-2")];
    let domains = ExecutionEngine::partition(&DomainPartitioner::new(), &pending);
    let mut state = MemoryStateStore::new();
    let body = |transaction: &PendingTransaction,
                guard: &mut ManifestGuard<'_, DomainStore<'_>>| {
        let key: Vec<u8> = transaction.body.clone();
        let size = if transaction.hash[0] == 2 { 400 } else { 10 };
        guard.write(&parcel(), &key, vec![1u8; size])?;
        Ok(())
    };
    let report = DomainRunner::with_workers(2).run_with_limits(
        &pending,
        &domains,
        &mut state,
        &body,
        ResourceLimits::new(100_000_000, 64 * 1024 * 1024, 100),
    );
    assert_eq!(report.applied_count(), 1);
    assert_eq!(report.aborted_count(), 1);
    assert!(state.read(&parcel(), b"parcel-1").is_some());
    assert!(state.read(&parcel(), b"parcel-2").is_none());
    let aborted = report
        .domains
        .iter()
        .flat_map(|domain| domain.outcomes.iter())
        .find(|outcome| !outcome.applied())
        .expect("one transaction aborted");
    assert!(matches!(
        aborted.abort,
        Some(EngineError::StorageLimitCrossed { .. })
    ));
}

#[test]
fn a_transaction_crossing_a_computation_limit_aborts_alone() {
    let pending = vec![writer(1, b"parcel-1"), writer(2, b"parcel-2")];
    let domains = ExecutionEngine::partition(&DomainPartitioner::new(), &pending);
    let mut state = MemoryStateStore::new();
    let body = |transaction: &PendingTransaction,
                guard: &mut ManifestGuard<'_, DomainStore<'_>>| {
        if transaction.hash[0] == 2 {
            for _ in 0..100 {
                guard.charge_work(1_000)?;
            }
        }
        guard.write(&parcel(), &transaction.body, vec![1u8])?;
        Ok(())
    };
    let report = DomainRunner::with_workers(2).run_with_limits(
        &pending,
        &domains,
        &mut state,
        &body,
        ResourceLimits::new(20_000, 64 * 1024 * 1024, 1024),
    );
    assert_eq!(report.applied_count(), 1);
    assert_eq!(report.aborted_count(), 1);
    assert!(state.read(&parcel(), b"parcel-2").is_none());
}

#[test]
fn the_meter_starts_fresh_for_each_transaction() {
    let pending = vec![writer(1, b"parcel-1"), writer(2, b"parcel-1")];
    let domains = ExecutionEngine::partition(&DomainPartitioner::new(), &pending);
    let mut state = MemoryStateStore::new();
    let body = |transaction: &PendingTransaction,
                guard: &mut ManifestGuard<'_, DomainStore<'_>>| {
        guard.write(&parcel(), b"parcel-1", vec![transaction.hash[0]; 40])?;
        Ok(())
    };
    let report = DomainRunner::with_workers(1).run_with_limits(
        &pending,
        &domains,
        &mut state,
        &body,
        ResourceLimits::new(100_000_000, 64 * 1024 * 1024, 60),
    );
    assert_eq!(
        report.applied_count(),
        2,
        "each transaction carries its own allowance"
    );
}
