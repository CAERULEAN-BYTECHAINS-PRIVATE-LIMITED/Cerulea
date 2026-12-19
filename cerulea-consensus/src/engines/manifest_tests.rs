use super::*;

fn parcel() -> CollectionId {
    CollectionId::from_name("parcel")
}

fn holder() -> CollectionId {
    CollectionId::from_name("holder")
}

fn transfer_manifest() -> AccessManifest {
    AccessManifest::build(
        TransactionClass::Financial,
        vec![CollectionAccess::exact(holder(), b"holder-1")],
        vec![CollectionAccess::exact(parcel(), b"parcel-1")],
    )
    .expect("the manifest sits inside every limit")
}

#[test]
fn a_manifest_carries_reads_writes_and_a_class() {
    let manifest = transfer_manifest();
    assert_eq!(manifest.class, TransactionClass::Financial);
    assert_eq!(manifest.reads.len(), 1);
    assert_eq!(manifest.writes.len(), 1);
    assert_eq!(manifest.len(), 2);
    assert!(!manifest.is_empty());
    assert!(AccessManifest::new(TransactionClass::Routine).is_empty());
}

#[test]
fn a_manifest_round_trips_through_scale() {
    let manifest = transfer_manifest();
    let bytes = manifest.encode();
    let back = AccessManifest::decode(&mut &bytes[..]).expect("the encoding decodes");
    assert_eq!(manifest, back);
}

#[test]
fn scale_decoding_rejects_a_list_past_the_access_limit() {
    // The encoding carries a length prefix. A length past the bound fails
    // to decode, so an oversized manifest never reaches the pool.
    let oversized: Vec<CollectionAccess> = (0..(MAX_ACCESS as usize + 1))
        .map(|index| CollectionAccess::exact(parcel(), format!("key-{}", index).as_bytes()))
        .collect();
    let mut bytes = Vec::new();
    oversized.encode_to(&mut bytes);
    Vec::<CollectionAccess>::new().encode_to(&mut bytes);
    TransactionClass::Routine.encode_to(&mut bytes);
    assert!(AccessManifest::decode(&mut &bytes[..]).is_err());
}

#[test]
fn a_manifest_past_the_access_limit_names_the_fix() {
    let mut manifest = AccessManifest::new(TransactionClass::Routine);
    for index in 0..MAX_ACCESS {
        manifest
            .declare_write(CollectionAccess::exact(
                parcel(),
                format!("key-{}", index).as_bytes(),
            ))
            .expect("the list holds this many accesses");
    }
    let outcome = manifest.declare_write(CollectionAccess::exact(parcel(), b"one-too-many"));
    let error = outcome.expect_err("the list rejects the extra access");
    assert_eq!(
        error,
        EngineError::ManifestTooLarge {
            count: MAX_ACCESS as usize + 1,
            limit: MAX_ACCESS as usize,
        }
    );
    assert!(error.to_string().contains("Fix:"));
}

#[test]
fn a_key_span_past_the_byte_limit_names_the_fix() {
    let long = vec![7u8; MAX_KEY_BYTES + 1];
    let mut manifest = AccessManifest::new(TransactionClass::Routine);
    let error = manifest
        .declare_read(CollectionAccess::new(parcel(), KeyRange::Exact(long)))
        .expect_err("the byte limit rejects the span");
    assert_eq!(
        error,
        EngineError::KeyRangeTooLong {
            length: MAX_KEY_BYTES + 1,
            limit: MAX_KEY_BYTES,
        }
    );
    assert!(error.to_string().contains("Fix:"));
}

#[test]
fn a_manifest_permits_the_state_it_declares() {
    let manifest = transfer_manifest();
    assert!(manifest.permits_write(&parcel(), b"parcel-1"));
    assert!(!manifest.permits_write(&parcel(), b"parcel-2"));
    assert!(manifest.permits_read(&holder(), b"holder-1"));
    assert!(!manifest.permits_read(&holder(), b"holder-2"));
    assert!(!manifest.permits_write(&holder(), b"holder-1"));
}

#[test]
fn a_declared_write_permits_a_read_of_the_same_key() {
    let manifest = AccessManifest::build(
        TransactionClass::Routine,
        vec![],
        vec![CollectionAccess::exact(parcel(), b"parcel-1")],
    )
    .expect("the manifest builds");
    assert!(manifest.permits_read(&parcel(), b"parcel-1"));
    assert!(!manifest.permits_read(&parcel(), b"parcel-2"));
}

#[test]
fn a_prefix_declaration_permits_every_key_beneath_it() {
    let manifest = AccessManifest::build(
        TransactionClass::Routine,
        vec![],
        vec![CollectionAccess::prefix(parcel(), b"north-")],
    )
    .expect("the manifest builds");
    assert!(manifest.permits_write(&parcel(), b"north-1"));
    assert!(manifest.permits_write(&parcel(), b"north-2"));
    assert!(!manifest.permits_write(&parcel(), b"south-1"));
}

#[test]
fn two_manifests_writing_one_key_intersect() {
    let left = transfer_manifest();
    let right = AccessManifest::build(
        TransactionClass::Routine,
        vec![],
        vec![CollectionAccess::exact(parcel(), b"parcel-1")],
    )
    .expect("the manifest builds");
    let apart = AccessManifest::build(
        TransactionClass::Routine,
        vec![],
        vec![CollectionAccess::exact(parcel(), b"parcel-9")],
    )
    .expect("the manifest builds");
    assert!(left.writes_intersect(&right));
    assert!(right.writes_intersect(&left));
    assert!(!left.writes_intersect(&apart));
}

#[test]
fn a_write_that_meets_a_read_counts_as_a_touch() {
    let writer = AccessManifest::build(
        TransactionClass::Routine,
        vec![],
        vec![CollectionAccess::exact(parcel(), b"parcel-1")],
    )
    .expect("the manifest builds");
    let reader = AccessManifest::build(
        TransactionClass::Routine,
        vec![CollectionAccess::exact(parcel(), b"parcel-1")],
        vec![CollectionAccess::exact(holder(), b"holder-4")],
    )
    .expect("the manifest builds");
    assert!(!writer.writes_intersect(&reader));
    assert!(writer.touches(&reader));
    assert!(reader.touches(&writer));
}

#[test]
fn a_full_declaration_meets_every_key_of_that_collection() {
    let sweep = AccessManifest::build(
        TransactionClass::Structural,
        vec![],
        vec![CollectionAccess::full(parcel())],
    )
    .expect("the manifest builds");
    assert!(sweep.permits_write(&parcel(), b"anything"));
    assert!(!sweep.permits_write(&holder(), b"anything"));
    assert!(sweep.writes_intersect(&transfer_manifest()));
}

#[test]
fn the_written_collections_read_back_once_each() {
    let manifest = AccessManifest::build(
        TransactionClass::Routine,
        vec![],
        vec![
            CollectionAccess::exact(parcel(), b"a"),
            CollectionAccess::exact(parcel(), b"b"),
            CollectionAccess::exact(holder(), b"c"),
        ],
    )
    .expect("the manifest builds");
    assert_eq!(manifest.written_collections().len(), 2);
}

#[test]
fn a_pending_transaction_reads_back_its_declaration() {
    let pending = PendingTransaction::new([3u8; 32], 17, transfer_manifest(), vec![1, 2, 3]);
    assert_eq!(pending.transaction_hash(), [3u8; 32]);
    assert_eq!(pending.arrival_sequence(), 17);
    assert_eq!(pending.class(), TransactionClass::Financial);
    assert!(pending.manifest().permits_write(&parcel(), b"parcel-1"));
}

#[test]
fn a_valid_manifest_passes_the_check() {
    assert!(transfer_manifest().validate().is_ok());
}
