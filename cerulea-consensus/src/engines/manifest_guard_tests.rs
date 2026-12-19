use super::*;
use crate::engines::manifest::CollectionAccess;
use crate::engines::TransactionClass;

fn parcel() -> CollectionId {
    CollectionId::from_name("parcel")
}

fn holder() -> CollectionId {
    CollectionId::from_name("holder")
}

fn manifest() -> AccessManifest {
    AccessManifest::build(
        TransactionClass::Financial,
        vec![CollectionAccess::exact(holder(), b"holder-1")],
        vec![CollectionAccess::exact(parcel(), b"parcel-1")],
    )
    .expect("the manifest builds")
}

fn loaded_store() -> MemoryStateStore {
    let mut store = MemoryStateStore::new();
    store.place(holder(), b"holder-1", b"Kollam".to_vec());
    store.place(parcel(), b"parcel-1", b"north field".to_vec());
    store.place(parcel(), b"parcel-2", b"south field".to_vec());
    store
}

#[test]
fn a_declared_read_passes_the_guard() {
    let manifest = manifest();
    let mut store = loaded_store();
    let mut guard = ManifestGuard::new(&manifest, &mut store);
    let value = guard.read(&holder(), b"holder-1").expect("the read passes");
    assert_eq!(value, Some(b"Kollam".to_vec()));
    assert_eq!(guard.tally().reads, 1);
    assert!(guard.running());
}

#[test]
fn a_read_outside_the_manifest_aborts_the_transaction() {
    let manifest = manifest();
    let mut store = loaded_store();
    let mut guard = ManifestGuard::new(&manifest, &mut store);
    let error = guard
        .read(&parcel(), b"parcel-2")
        .expect_err("the guard rejects the read");
    match &error {
        EngineError::ReadOutsideManifest { key, .. } => assert_eq!(key, "parcel-2"),
        other => panic!("the guard names the read: {:?}", other),
    }
    assert!(error.to_string().contains("Fix:"));
    assert!(!guard.running());
}

#[test]
fn a_declared_write_passes_the_guard() {
    let manifest = manifest();
    let mut store = loaded_store();
    {
        let mut guard = ManifestGuard::new(&manifest, &mut store);
        guard
            .write(&parcel(), b"parcel-1", b"east field".to_vec())
            .expect("the write passes");
        assert_eq!(guard.tally().writes, 1);
    }
    assert_eq!(
        store.read(&parcel(), b"parcel-1"),
        Some(b"east field".to_vec())
    );
}

#[test]
fn a_write_outside_the_manifest_aborts_and_writes_nothing() {
    let manifest = manifest();
    let mut store = loaded_store();
    {
        let mut guard = ManifestGuard::new(&manifest, &mut store);
        let error = guard
            .write(&parcel(), b"parcel-2", b"seized".to_vec())
            .expect_err("the guard rejects the write");
        match &error {
            EngineError::WriteOutsideManifest { key, .. } => assert_eq!(key, "parcel-2"),
            other => panic!("the guard names the write: {:?}", other),
        }
    }
    assert_eq!(
        store.read(&parcel(), b"parcel-2"),
        Some(b"south field".to_vec()),
        "the record the guard rejected keeps its value"
    );
}

#[test]
fn a_read_of_a_collection_outside_the_manifest_aborts() {
    let manifest = manifest();
    let mut store = loaded_store();
    let mut guard = ManifestGuard::new(&manifest, &mut store);
    let other = CollectionId::from_name("ledger");
    assert!(guard.read(&other, b"holder-1").is_err());
}

#[test]
fn an_abort_holds_for_every_later_access() {
    let manifest = manifest();
    let mut store = loaded_store();
    let mut guard = ManifestGuard::new(&manifest, &mut store);
    assert!(guard.read(&parcel(), b"parcel-2").is_err());
    let second = guard
        .write(&parcel(), b"parcel-1", b"east field".to_vec())
        .expect_err("the guard holds the abort");
    assert!(matches!(second, EngineError::ReadOutsideManifest { .. }));
    assert!(guard.abort_reason().is_some());
    assert!(guard.finish().is_err());
}

#[test]
fn a_declared_write_permits_a_read_of_the_same_key() {
    let manifest = manifest();
    let mut store = loaded_store();
    let mut guard = ManifestGuard::new(&manifest, &mut store);
    let value = guard.read(&parcel(), b"parcel-1").expect("the read passes");
    assert_eq!(value, Some(b"north field".to_vec()));
}

#[test]
fn a_removal_needs_a_write_declaration() {
    let manifest = manifest();
    let mut store = loaded_store();
    {
        let mut guard = ManifestGuard::new(&manifest, &mut store);
        guard
            .remove(&parcel(), b"parcel-1")
            .expect("the removal passes");
        assert_eq!(guard.tally().removals, 1);
        assert!(guard.remove(&holder(), b"holder-1").is_err());
    }
    assert_eq!(store.read(&parcel(), b"parcel-1"), None);
}

#[test]
fn a_body_that_stays_inside_the_manifest_reports_its_tally() {
    let manifest = manifest();
    let mut store = loaded_store();
    let (value, tally) = run_under_manifest(&manifest, &mut store, |guard| {
        let held = guard.read(&holder(), b"holder-1")?;
        guard.write(&parcel(), b"parcel-1", b"transferred".to_vec())?;
        Ok(held)
    })
    .expect("the body stays inside the manifest");
    assert_eq!(value, Some(b"Kollam".to_vec()));
    assert_eq!(tally.reads, 1);
    assert_eq!(tally.writes, 1);
    assert_eq!(tally.total(), 2);
}

#[test]
fn a_body_that_reaches_outside_the_manifest_reports_the_abort() {
    let manifest = manifest();
    let mut store = loaded_store();
    let outcome = run_under_manifest(&manifest, &mut store, |guard| {
        guard.write(&parcel(), b"parcel-2", b"seized".to_vec())?;
        Ok(())
    });
    assert!(matches!(
        outcome,
        Err(EngineError::WriteOutsideManifest { .. })
    ));
}

#[test]
fn a_prefix_declaration_passes_every_key_beneath_it() {
    let sweep = AccessManifest::build(
        TransactionClass::Structural,
        vec![],
        vec![CollectionAccess::prefix(parcel(), b"parcel-")],
    )
    .expect("the manifest builds");
    let mut store = loaded_store();
    let mut guard = ManifestGuard::new(&sweep, &mut store);
    assert!(guard.write(&parcel(), b"parcel-1", vec![1]).is_ok());
    assert!(guard.write(&parcel(), b"parcel-2", vec![2]).is_ok());
    assert!(guard.write(&parcel(), b"other-3", vec![3]).is_err());
}

#[test]
fn the_store_reads_back_its_records_in_a_settled_order() {
    let store = loaded_store();
    let first = store.records();
    let mut rebuilt = MemoryStateStore::new();
    rebuilt.place(parcel(), b"parcel-2", b"south field".to_vec());
    rebuilt.place(parcel(), b"parcel-1", b"north field".to_vec());
    rebuilt.place(holder(), b"holder-1", b"Kollam".to_vec());
    assert_eq!(first, rebuilt.records());
    assert_eq!(store.len(), 3);
    assert!(!store.is_empty());
    assert!(MemoryStateStore::new().is_empty());
}

#[test]
fn an_error_message_renders_a_binary_key_as_hex() {
    let manifest = manifest();
    let mut store = MemoryStateStore::new();
    let mut guard = ManifestGuard::new(&manifest, &mut store);
    let error = guard
        .read(&parcel(), &[0u8, 255u8])
        .expect_err("the guard rejects the read");
    match &error {
        EngineError::ReadOutsideManifest { key, .. } => assert_eq!(key, "00ff"),
        other => panic!("the guard renders the key: {:?}", other),
    }
}
