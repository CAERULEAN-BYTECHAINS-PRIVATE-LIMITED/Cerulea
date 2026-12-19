use super::*;
use crate::engines::authoring::draw::{draw, DrawInput};
use crate::engines::authoring::seal::{seal_and_apply, SealClaim};
use crate::engines::{Rank, Slot, SlotSeed};
use crate::CERULEA_KEY_TYPE;
use sp_core::{ed25519, sr25519, Pair as PairTrait};
use sp_keystore::testing::MemoryKeystore;
use sp_keystore::{Keystore, KeystorePtr};
use sp_runtime::generic::{Digest, Header};
use sp_runtime::traits::BlakeTwo256;
use std::sync::Arc;

type TestHeader = Header<u32, BlakeTwo256>;

fn keystore() -> KeystorePtr {
    Arc::new(MemoryKeystore::new())
}

fn author_key(keystore: &KeystorePtr, seed: &str) -> ed25519::Public {
    keystore
        .ed25519_generate_new(CERULEA_KEY_TYPE, Some(seed))
        .expect("the keystore generates a key")
}

fn claim(author: ed25519::Public, slot: u64, rank: u8) -> SealClaim {
    let pair = sr25519::Pair::from_seed(&[3u8; 32]);
    let input = DrawInput::new(Slot(slot), SlotSeed([1u8; 32]));
    SealClaim::new(
        Slot(slot),
        Rank(rank),
        author,
        draw(&pair, &input),
        slot * 1_000,
    )
}

/// Seal one header of the stated number and read back the sealed head.
fn head(
    keystore: &KeystorePtr,
    author: ed25519::Public,
    number: u32,
    slot: u64,
    rank: u8,
) -> SealedHead {
    let mut header = TestHeader::new(
        number,
        Default::default(),
        Default::default(),
        Default::default(),
        Digest::default(),
    );
    let seal = seal_and_apply(keystore, &mut header, claim(author, slot, rank))
        .expect("the keystore seals the header");
    sealed_head(&header, &seal).expect("the claim encodes to the stated length")
}

#[test]
fn a_seal_claim_encodes_to_the_stated_length() {
    let keystore = keystore();
    let author = author_key(&keystore, "//Cerulea//author");
    assert_eq!(claim(author, 5, 1).encode().len(), SEAL_CLAIM_BYTES);
}

#[test]
fn a_sealed_head_reads_back_its_slot_rank_and_keys() {
    let keystore = keystore();
    let author = author_key(&keystore, "//Cerulea//author");
    let head = head(&keystore, author, 4, 9, 2);
    assert_eq!(head.slot(), 9);
    assert_eq!(head.rank(), 2);
    assert_eq!(head.seal_key(), author.0);
    assert_eq!(
        head.draw_key(),
        sr25519::Pair::from_seed(&[3u8; 32]).public().0
    );
}

#[test]
fn two_headers_at_one_slot_raise_a_checked_proof() {
    let keystore = keystore();
    let author = author_key(&keystore, "//Cerulea//author");
    let mut tracker = EquivocationTracker::new();
    assert!(tracker.observe(head(&keystore, author, 4, 9, 1)).is_none());
    let proof = tracker
        .observe(head(&keystore, author, 5, 9, 1))
        .expect("the second header at one slot raises the proof");
    let facts = check_proof(&proof).expect("the proof stands");
    assert_eq!(facts.slot, 9);
    assert_eq!(facts.rank, 1);
    assert_eq!(facts.seal_key, author.0);
    assert_eq!(tracker.detections(), 1);
}

#[test]
fn one_header_arriving_twice_raises_nothing() {
    let keystore = keystore();
    let author = author_key(&keystore, "//Cerulea//author");
    let sealed = head(&keystore, author, 4, 9, 1);
    let mut tracker = EquivocationTracker::new();
    assert!(tracker.observe(sealed).is_none());
    assert!(tracker.observe(sealed).is_none());
    assert_eq!(tracker.detections(), 0);
    assert_eq!(tracker.len(), 1);
}

#[test]
fn two_headers_at_two_slots_raise_nothing() {
    let keystore = keystore();
    let author = author_key(&keystore, "//Cerulea//author");
    let mut tracker = EquivocationTracker::new();
    assert!(tracker.observe(head(&keystore, author, 4, 9, 1)).is_none());
    assert!(tracker.observe(head(&keystore, author, 5, 10, 1)).is_none());
    assert_eq!(tracker.detections(), 0);
}

#[test]
fn two_authors_at_one_slot_raise_nothing() {
    let keystore = keystore();
    let one = author_key(&keystore, "//Cerulea//one");
    let two = author_key(&keystore, "//Cerulea//two");
    let mut tracker = EquivocationTracker::new();
    assert!(tracker.observe(head(&keystore, one, 4, 9, 1)).is_none());
    assert!(tracker.observe(head(&keystore, two, 5, 9, 1)).is_none());
    assert_eq!(tracker.detections(), 0);
}

#[test]
fn a_third_header_raises_the_proof_again() {
    let keystore = keystore();
    let author = author_key(&keystore, "//Cerulea//author");
    let mut tracker = EquivocationTracker::new();
    tracker.observe(head(&keystore, author, 4, 9, 1));
    assert!(tracker.observe(head(&keystore, author, 5, 9, 1)).is_some());
    assert!(tracker.observe(head(&keystore, author, 6, 9, 1)).is_some());
    assert_eq!(tracker.detections(), 2);
}

#[test]
fn the_tracker_holds_its_memory_inside_the_capacity() {
    let keystore = keystore();
    let author = author_key(&keystore, "//Cerulea//author");
    let mut tracker = EquivocationTracker::with_limits(1_000_000, 8);
    for slot in 0..64u64 {
        tracker.observe(head(&keystore, author, slot as u32 + 1, slot, 1));
    }
    assert!(tracker.len() <= 8, "the tracker holds inside its capacity");
}

#[test]
fn the_tracker_drops_heads_below_the_slot_window() {
    let keystore = keystore();
    let author = author_key(&keystore, "//Cerulea//author");
    let mut tracker = EquivocationTracker::with_limits(4, 1_000);
    tracker.observe(head(&keystore, author, 1, 1, 1));
    tracker.observe(head(&keystore, author, 2, 100, 1));
    assert_eq!(tracker.len(), 1, "the head far below the window is gone");
    assert!(tracker.held(&(1, author.0)).is_none());
    assert!(tracker.held(&(100, author.0)).is_some());
}

#[test]
fn a_detection_inside_the_window_survives_a_full_epoch_of_slots() {
    let keystore = keystore();
    let author = author_key(&keystore, "//Cerulea//author");
    let mut tracker = EquivocationTracker::new();
    tracker.observe(head(&keystore, author, 1, 10, 1));
    for slot in 11..(10 + DEFAULT_TRACKED_SLOTS) {
        let other = author_key(&keystore, &format!("//Cerulea//filler//{}", slot));
        tracker.observe(head(&keystore, other, slot as u32, slot, 1));
    }
    assert!(
        tracker.observe(head(&keystore, author, 2, 10, 1)).is_some(),
        "the proof stays reachable across the epoch"
    );
}

#[test]
fn a_report_round_trips_through_the_wire() {
    let keystore = keystore();
    let author = author_key(&keystore, "//Cerulea//author");
    let proof = EquivocationProof::new(
        head(&keystore, author, 4, 9, 1),
        head(&keystore, author, 5, 9, 1),
    );
    let report = EquivocationReport::new(proof);
    let bytes = report.encode();
    assert!(bytes.len() <= MAX_EQUIVOCATION_REPORT_BYTES);
    let (read, facts) = accept_report(&bytes).expect("the report checks out");
    assert_eq!(read, report);
    assert_eq!(facts.slot, 9);
}

#[test]
fn an_oversized_report_is_refused_before_decoding() {
    let bytes = vec![0u8; MAX_EQUIVOCATION_REPORT_BYTES + 1];
    let error = read_report(&bytes).expect_err("the oversized report is refused");
    assert!(matches!(
        error,
        EngineError::EquivocationReportTooLarge { .. }
    ));
    assert!(error.to_string().contains("Fix:"));
}

#[test]
fn a_report_carrying_one_header_twice_fails_the_check() {
    let keystore = keystore();
    let author = author_key(&keystore, "//Cerulea//author");
    let sealed = head(&keystore, author, 4, 9, 1);
    let report = EquivocationReport::new(EquivocationProof::new(sealed, sealed));
    let error = accept_report(&report.encode()).expect_err("one header proves nothing");
    assert!(matches!(
        error,
        EngineError::EquivocationProofRejected { .. }
    ));
    assert!(error.to_string().contains("Fix:"));
}

#[test]
fn a_short_message_fails_to_read() {
    let error = read_report(&[1u8, 2, 3]).expect_err("three bytes carry no report");
    assert!(matches!(
        error,
        EngineError::EquivocationReportUnreadable { .. }
    ));
}

#[test]
fn the_queue_holds_one_proof_for_each_author_and_slot() {
    let keystore = keystore();
    let author = author_key(&keystore, "//Cerulea//author");
    let proof = EquivocationProof::new(
        head(&keystore, author, 4, 9, 1),
        head(&keystore, author, 5, 9, 1),
    );
    let mut queue = ReportQueue::new();
    assert!(queue.place(proof));
    assert!(!queue.place(proof), "the repeat leaves the queue unchanged");
    assert_eq!(queue.len(), 1);
    assert_eq!(queue.held().len(), 1);
    assert_eq!(queue.drain().len(), 1);
    assert!(queue.is_empty());
}

#[test]
fn the_queue_refuses_a_proof_at_capacity() {
    let keystore = keystore();
    let mut queue = ReportQueue::with_capacity(1);
    let one = author_key(&keystore, "//Cerulea//one");
    let two = author_key(&keystore, "//Cerulea//two");
    assert!(queue.place(EquivocationProof::new(
        head(&keystore, one, 4, 9, 1),
        head(&keystore, one, 5, 9, 1),
    )));
    assert!(!queue.place(EquivocationProof::new(
        head(&keystore, two, 4, 9, 1),
        head(&keystore, two, 5, 9, 1),
    )));
    assert_eq!(queue.refused(), 1);
}

#[test]
fn a_header_without_a_seal_carries_no_head() {
    let header = TestHeader::new(
        1,
        Default::default(),
        Default::default(),
        Default::default(),
        Digest::default(),
    );
    assert_eq!(sealed_head_of(&header), Err(EngineError::SealAbsent));
}

#[test]
fn the_report_bound_sits_above_one_whole_proof() {
    let keystore = keystore();
    let author = author_key(&keystore, "//Cerulea//author");
    let proof = EquivocationProof::new(
        head(&keystore, author, 4, 9, 1),
        head(&keystore, author, 5, 9, 1),
    );
    assert!(EquivocationReport::new(proof).encoded_len() < MAX_EQUIVOCATION_REPORT_BYTES);
}
