use super::*;
use crate::engines::commit::aggregate::SignerBitmap;
use crate::engines::commit::collect::{cast_vote, SignatureCollector};
use crate::engines::TrustScore;
use crate::CERULEA_KEY_TYPE;
use sp_core::ed25519;
use sp_keystore::testing::MemoryKeystore;
use sp_keystore::{Keystore, KeystorePtr};
use std::sync::Arc;

const SLOT: Slot = Slot(200);
const BLOCK: [u8; 32] = [41u8; 32];

fn submission_of(signers: usize, members: usize) -> CommitSubmission {
    let mut keystores: Vec<KeystorePtr> = Vec::new();
    let mut keys: Vec<ed25519::Public> = Vec::new();
    for index in 0..members {
        let memory = MemoryKeystore::new();
        let key = memory
            .ed25519_generate_new(
                CERULEA_KEY_TYPE,
                Some(&format!("//Cerulea//submit//{}", index)),
            )
            .expect("the keystore generates a key");
        keystores.push(Arc::new(memory) as KeystorePtr);
        keys.push(key);
    }
    let set: Vec<(ed25519::Public, TrustScore)> = keys
        .iter()
        .map(|key| (*key, TrustScore::from_percent(100)))
        .collect();
    let mut collector =
        SignatureCollector::open(SLOT, BLOCK, &set, 0, 10_000).expect("the collector opens");
    let ordered = collector.members().to_vec();
    for member in ordered.iter().take(signers) {
        let position = keys
            .iter()
            .position(|key| key == member)
            .expect("the member sits in the set");
        let vote =
            cast_vote(&keystores[position], member, SLOT, BLOCK).expect("the validator signs");
        collector.accept(vote, 1).expect("the vote lands");
    }
    CommitSubmission::new(
        AggregateSignature::assemble(&collector).expect("the envelope assembles"),
    )
}

#[test]
fn the_standard_policy_holds_its_stated_values() {
    let policy = SubmissionPolicy::standard();
    assert_eq!(policy.max_votes, MAX_VOTES_PER_SUBMISSION);
    assert_eq!(policy.max_bytes, MAX_SUBMISSION_BYTES);
    assert_eq!(policy.base_weight, BASE_WEIGHT_UNITS);
    assert_eq!(policy.weight_per_vote, WEIGHT_UNITS_PER_VOTE);
    assert_eq!(SubmissionPolicy::default(), policy);
}

#[test]
fn a_submission_inside_the_limit_is_admitted() {
    let submission = submission_of(5, 8);
    let admission = SubmissionGate::new()
        .admit(&submission)
        .expect("the submission passes");
    assert_eq!(admission.votes, 5);
    assert_eq!(admission.bytes, submission.encoded_len());
    assert_eq!(
        admission.weight,
        DeclaredWeight(BASE_WEIGHT_UNITS + 5 * WEIGHT_UNITS_PER_VOTE)
    );
}

#[test]
fn the_declared_weight_scales_with_the_signature_count() {
    let policy = SubmissionPolicy::standard();
    let one = policy.declared_weight(1);
    let ten = policy.declared_weight(10);
    let hundred = policy.declared_weight(100);
    assert!(one < ten && ten < hundred);
    assert_eq!(
        ten.0 - one.0,
        9 * WEIGHT_UNITS_PER_VOTE,
        "each signature adds the same weight"
    );
    assert_eq!(
        policy.ceiling_weight(),
        policy.declared_weight(MAX_VOTES_PER_SUBMISSION)
    );
}

#[test]
fn a_submission_above_the_maximum_count_is_refused_before_pool_admission() {
    let gate = SubmissionGate::with_policy(SubmissionPolicy::new(4, 64 * 1024, 10, 10));
    let submission = submission_of(6, 6);
    let error = gate
        .admit(&submission)
        .expect_err("the count above the limit fails");
    assert_eq!(
        error,
        EngineError::SubmissionCountAboveLimit { count: 6, limit: 4 }
    );
    assert!(error.to_string().contains("Fix:"));
}

#[test]
fn a_bitmap_sized_above_the_maximum_count_is_refused() {
    let gate = SubmissionGate::with_policy(SubmissionPolicy::new(4, 64 * 1024, 10, 10));
    let mut submission = submission_of(2, 4);
    submission.aggregate.signers = SignerBitmap::new(9);
    for position in [0usize, 1] {
        submission
            .aggregate
            .signers
            .set(position)
            .expect("the position sits inside");
    }
    let error = gate
        .admit(&submission)
        .expect_err("a bitmap above the limit fails");
    assert_eq!(
        error,
        EngineError::SubmissionCountAboveLimit { count: 9, limit: 4 }
    );
}

#[test]
fn a_submission_above_the_byte_limit_is_refused() {
    let gate = SubmissionGate::with_policy(SubmissionPolicy::new(256, 32, 10, 10));
    let submission = submission_of(3, 4);
    let error = gate
        .admit(&submission)
        .expect_err("the size above the limit fails");
    assert!(matches!(error, EngineError::SubmissionTooLarge { .. }));
    assert!(error.to_string().contains("Fix:"));
}

#[test]
fn a_submission_naming_more_signers_than_it_carries_is_refused() {
    let mut submission = submission_of(3, 8);
    submission
        .aggregate
        .signers
        .set(7)
        .expect("the position sits inside");
    let error = SubmissionGate::new()
        .admit(&submission)
        .expect_err("a count mismatch fails");
    assert_eq!(
        error,
        EngineError::AggregateCountMismatch {
            named: 4,
            carried: 3
        }
    );
}

#[test]
fn a_submission_with_a_broken_bitmap_is_refused() {
    let mut submission = submission_of(1, 5);
    submission.aggregate.signers = SignerBitmap::new(5);
    submission
        .aggregate
        .signers
        .set(0)
        .expect("the position sits inside");
    // A spare bit past the five member set breaks the shape check.
    let mut bytes = submission.aggregate.signers.encode();
    let last = bytes.len() - 1;
    bytes[last] |= 1u8 << 6;
    submission.aggregate.signers =
        SignerBitmap::decode(&mut &bytes[..]).expect("the encoding decodes");
    let error = SubmissionGate::new()
        .admit(&submission)
        .expect_err("a broken bitmap fails");
    assert_eq!(error, EngineError::AggregateBitmapMalformed);
}

#[test]
fn a_submission_naming_another_slot_is_refused() {
    let mut submission = submission_of(2, 4);
    submission.slot = Slot(SLOT.0 + 1);
    let error = SubmissionGate::new()
        .admit(&submission)
        .expect_err("another slot fails");
    assert!(matches!(error, EngineError::VoteSlotMismatch { .. }));
}

#[test]
fn a_submission_naming_another_block_is_refused() {
    let mut submission = submission_of(2, 4);
    submission.block_hash = [99u8; 32];
    let error = SubmissionGate::new()
        .admit(&submission)
        .expect_err("another block fails");
    assert!(matches!(error, EngineError::VoteBlockMismatch { .. }));
}

#[test]
fn the_weight_of_the_largest_admitted_submission_stays_bounded() {
    let gate = SubmissionGate::new();
    let ceiling = gate.policy().ceiling_weight();
    assert_eq!(
        ceiling.0,
        BASE_WEIGHT_UNITS + WEIGHT_UNITS_PER_VOTE * MAX_VOTES_PER_SUBMISSION as u64
    );
    // Every admitted submission declares at most the ceiling.
    for count in [0u32, 1, 10, MAX_VOTES_PER_SUBMISSION] {
        assert!(gate.policy().declared_weight(count) <= ceiling);
    }
}

#[test]
fn a_submission_round_trips_through_scale() {
    let submission = submission_of(3, 5);
    let bytes = submission.encode();
    assert_eq!(
        CommitSubmission::decode(&mut &bytes[..]).expect("the encoding decodes"),
        submission
    );
}
