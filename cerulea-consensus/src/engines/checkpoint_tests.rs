use super::*;

fn checkpoint(index: u32, block: u32, byte: u8) -> Checkpoint {
    Checkpoint::new(index, block, [byte; 32], [byte.wrapping_add(1); 32])
}

fn three_anchors() -> Vec<Checkpoint> {
    vec![
        checkpoint(0, 900, 1),
        checkpoint(1, 1_800, 2),
        checkpoint(2, 2_700, 3),
    ]
}

#[test]
fn a_store_holds_the_anchors_in_index_order() {
    let store = CheckpointStore::from_anchors(three_anchors()).expect("the set is in order");
    assert_eq!(store.len(), 3);
    assert_eq!(store.latest(), Some(&checkpoint(2, 2_700, 3)));
    assert_eq!(store.highest_block(), 2_700);
    assert!(!store.is_empty());
}

#[test]
fn a_store_refuses_a_gap_in_the_anchored_set() {
    let error =
        CheckpointStore::from_anchors(vec![checkpoint(0, 900, 1), checkpoint(2, 1_800, 2)])
            .expect_err("the set carries a gap");
    assert!(matches!(error, EngineError::CheckpointRejected { .. }));
    assert!(error.to_string().contains("Fix:"));
}

#[test]
fn a_store_refuses_a_second_checkpoint_at_one_index() {
    let mut store =
        CheckpointStore::from_anchors(three_anchors()).expect("the set is in order");
    assert!(matches!(
        store.anchor(checkpoint(1, 1_800, 9)),
        Err(EngineError::CheckpointRejected { .. })
    ));
}

#[test]
fn anchoring_the_same_checkpoint_twice_leaves_the_store_unchanged() {
    let mut store =
        CheckpointStore::from_anchors(three_anchors()).expect("the set is in order");
    assert_eq!(store.anchor(checkpoint(1, 1_800, 2)), Ok(false));
    assert_eq!(store.len(), 3);
}

#[test]
fn a_block_at_an_anchored_height_carries_the_anchored_hash() {
    let store = CheckpointStore::from_anchors(three_anchors()).expect("the set is in order");
    assert_eq!(store.accepts_block(1_800, &[2u8; 32]), Ok(()));
    assert!(store.accepts_block(1_800, &[9u8; 32]).is_err());
    assert_eq!(store.accepts_block(1_801, &[9u8; 32]), Ok(()));
}

/// The node refuses to reorganise below the latest anchored checkpoint.
#[test]
fn a_reorganisation_below_the_latest_anchor_is_refused() {
    let store = CheckpointStore::from_anchors(three_anchors()).expect("the set is in order");
    assert_eq!(store.accepts_reorganisation(2_700), Ok(()));
    assert_eq!(store.accepts_reorganisation(3_000), Ok(()));
    let error = store
        .accepts_reorganisation(2_699)
        .expect_err("the chain would rewrite settled history");
    assert!(error.to_string().contains("Fix:"));
    assert!(store.accepts_reorganisation(0).is_err());
}

#[test]
fn a_store_round_trips_through_its_file() {
    let directory = tempfile::tempdir().expect("the test makes a directory");
    let mut store =
        CheckpointStore::open(directory.path()).expect("an absent file starts empty");
    assert!(store.is_empty());
    for anchor in three_anchors() {
        assert_eq!(store.anchor_and_save(anchor), Ok(true));
    }
    let read = CheckpointStore::open(directory.path()).expect("the file reads back");
    assert_eq!(read.anchors(), store.anchors());
    assert_eq!(read.highest_block(), 2_700);
    assert_eq!(
        read.path().map(|path| path.file_name().unwrap().to_owned()),
        Some(CHECKPOINT_FILE_NAME.into())
    );
}

#[test]
fn a_file_of_another_version_names_the_fix() {
    let error = decode_file(&[9u8, 0, 0, 0]).expect_err("the version differs");
    assert!(matches!(
        error,
        EngineError::CheckpointStoreUnreadable { .. }
    ));
}

#[test]
fn an_empty_file_fails_to_read() {
    assert!(decode_file(&[]).is_err());
}

/// A fresh node syncing from genesis accepts only a chain through the
/// anchored checkpoints it was given.
#[test]
fn a_fresh_node_accepts_the_chain_through_its_anchors() {
    let mut gate = SyncGate::with_anchors(three_anchors());
    for block in 1..=2_700u32 {
        let hash = match block {
            900 => [1u8; 32],
            1_800 => [2u8; 32],
            2_700 => [3u8; 32],
            _ => [0u8; 32],
        };
        gate.offer(block, &hash).expect("the honest chain passes");
    }
    assert_eq!(gate.met(), 3);
    assert!(gate.complete());
}

#[test]
fn a_fresh_node_refuses_a_chain_that_misses_an_anchor() {
    let mut gate = SyncGate::with_anchors(three_anchors());
    gate.offer(900, &[1u8; 32])
        .expect("the first anchor passes");
    let error = gate
        .offer(1_800, &[9u8; 32])
        .expect_err("the second anchor names another block");
    assert!(matches!(error, EngineError::CheckpointRejected { .. }));
    assert!(error.to_string().contains("Fix:"));
    assert!(!gate.complete());
}

#[test]
fn a_fresh_node_refuses_a_chain_that_stops_below_the_highest_anchor() {
    let mut gate = SyncGate::with_anchors(three_anchors());
    gate.offer(900, &[1u8; 32])
        .expect("the first anchor passes");
    gate.offer(1_800, &[2u8; 32])
        .expect("the second anchor passes");
    assert_eq!(gate.met(), 2);
    assert!(!gate.complete(), "the chain missed the highest anchor");
    assert_eq!(gate.highest_seen(), 1_800);
    assert_eq!(gate.highest_block(), 2_700);
}

#[test]
fn a_node_given_no_anchors_completes_at_once() {
    let gate = SyncGate::with_anchors(Vec::new());
    assert!(gate.complete());
    assert!(gate.anchors().is_empty());
}

#[test]
fn a_checkpoint_falls_due_on_the_stated_interval() {
    assert!(checkpoint_due(
        DEFAULT_CHECKPOINT_INTERVAL,
        DEFAULT_CHECKPOINT_INTERVAL
    ));
    assert_eq!(
        checkpoint_index(DEFAULT_CHECKPOINT_INTERVAL * 3, DEFAULT_CHECKPOINT_INTERVAL),
        3
    );
}

#[test]
fn the_store_holds_its_memory_inside_the_ceiling() {
    let mut store = CheckpointStore::new();
    for index in 0..(MAX_HELD_CHECKPOINTS as u32 + 16) {
        store
            .anchor(checkpoint(index, (index + 1) * 900, (index % 251) as u8))
            .expect("each checkpoint follows the one before it");
    }
    assert_eq!(store.len(), MAX_HELD_CHECKPOINTS);
}
