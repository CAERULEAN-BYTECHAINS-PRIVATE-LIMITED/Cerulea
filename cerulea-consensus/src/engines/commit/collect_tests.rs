use super::*;
use sp_core::Pair as PairTrait;
use sp_keystore::testing::MemoryKeystore;
use sp_keystore::Keystore;
use std::sync::Arc;

const SLOT: Slot = Slot(64);
const BLOCK: [u8; 32] = [11u8; 32];
const OPENS: u64 = 5_000;
const WINDOW: u64 = 800;

struct Validators {
    keystores: Vec<KeystorePtr>,
    keys: Vec<ed25519::Public>,
}

fn build_validators(count: usize) -> Validators {
    let mut keystores = Vec::new();
    let mut keys = Vec::new();
    for index in 0..count {
        let memory = MemoryKeystore::new();
        let key = memory
            .ed25519_generate_new(
                CERULEA_KEY_TYPE,
                Some(&format!("//Cerulea//vote//{}", index)),
            )
            .expect("the keystore generates a key");
        keystores.push(Arc::new(memory) as KeystorePtr);
        keys.push(key);
    }
    Validators { keystores, keys }
}

fn set(validators: &Validators, percent: u8) -> Vec<(ed25519::Public, TrustScore)> {
    validators
        .keys
        .iter()
        .map(|key| (*key, TrustScore::from_percent(percent)))
        .collect()
}

fn collector(validators: &Validators) -> SignatureCollector {
    SignatureCollector::open(SLOT, BLOCK, &set(validators, 50), OPENS, WINDOW)
        .expect("the collector opens")
}

#[test]
fn the_author_gathers_one_signature_from_each_validator() {
    let validators = build_validators(7);
    let mut collector = collector(&validators);
    for index in 0..7 {
        let vote = cast_vote(
            &validators.keystores[index],
            &validators.keys[index],
            SLOT,
            BLOCK,
        )
        .expect("the validator signs");
        assert_eq!(
            collector.accept(vote, OPENS + 10).expect("the vote lands"),
            VoteAdmission::Taken
        );
    }
    assert_eq!(collector.signer_count(), 7);
    assert_eq!(collector.member_count(), 7);
    assert_eq!(collector.signed_weight(), collector.total_weight());
    assert_eq!(collector.votes().len(), 7);
}

#[test]
fn a_second_vote_from_one_validator_leaves_the_tally_unchanged() {
    let validators = build_validators(4);
    let mut collector = collector(&validators);
    let vote = cast_vote(&validators.keystores[0], &validators.keys[0], SLOT, BLOCK)
        .expect("the validator signs");
    assert_eq!(
        collector
            .accept(vote.clone(), OPENS + 1)
            .expect("the vote lands"),
        VoteAdmission::Taken
    );
    assert!(matches!(
        collector.accept(vote, OPENS + 2),
        Err(EngineError::VoteRepeated { slot, .. }) if slot == SLOT.0
    ));
    assert_eq!(collector.signer_count(), 1);
}

#[test]
fn a_vote_with_a_broken_signature_is_rejected() {
    let validators = build_validators(4);
    let mut collector = collector(&validators);
    let mut vote = cast_vote(&validators.keystores[0], &validators.keys[0], SLOT, BLOCK)
        .expect("the validator signs");
    vote.signature = ed25519::Signature::from_raw([2u8; 64]);
    let error = collector
        .accept(vote, OPENS + 1)
        .expect_err("a broken signature fails");
    assert_eq!(error, EngineError::VoteSignatureRejected);
    assert!(error.to_string().contains("Fix:"));
    assert_eq!(collector.signer_count(), 0);
}

#[test]
fn a_vote_from_a_validator_outside_the_set_is_rejected() {
    let validators = build_validators(5);
    // The collector holds the first four. The fifth stays outside the set.
    let held = Validators {
        keystores: validators.keystores[..4].to_vec(),
        keys: validators.keys[..4].to_vec(),
    };
    let mut collector = collector(&held);
    let vote = cast_vote(&validators.keystores[4], &validators.keys[4], SLOT, BLOCK)
        .expect("the validator signs");
    let error = collector
        .accept(vote, OPENS + 1)
        .expect_err("an outsider fails");
    assert_eq!(error, EngineError::VoterOutsideSet);
}

#[test]
fn a_vote_naming_another_block_is_rejected() {
    let validators = build_validators(4);
    let mut collector = collector(&validators);
    let vote = cast_vote(
        &validators.keystores[0],
        &validators.keys[0],
        SLOT,
        [99u8; 32],
    )
    .expect("the validator signs");
    let error = collector
        .accept(vote, OPENS + 1)
        .expect_err("another block fails");
    assert!(matches!(error, EngineError::VoteBlockMismatch { .. }));
}

#[test]
fn a_vote_naming_another_slot_is_rejected() {
    let validators = build_validators(4);
    let mut collector = collector(&validators);
    let vote = cast_vote(
        &validators.keystores[0],
        &validators.keys[0],
        Slot(SLOT.0 + 1),
        BLOCK,
    )
    .expect("the validator signs");
    let error = collector
        .accept(vote, OPENS + 1)
        .expect_err("another slot fails");
    assert!(matches!(error, EngineError::VoteSlotMismatch { .. }));
}

#[test]
fn a_vote_after_the_window_closes_is_rejected() {
    let validators = build_validators(4);
    let mut collector = collector(&validators);
    assert!(collector.open_at(OPENS));
    assert!(!collector.open_at(collector.closes_ms()));
    let vote = cast_vote(&validators.keystores[0], &validators.keys[0], SLOT, BLOCK)
        .expect("the validator signs");
    let error = collector
        .accept(vote, collector.closes_ms())
        .expect_err("a late vote fails");
    assert!(matches!(error, EngineError::CollectionWindowClosed { .. }));
    assert!(error.to_string().contains("Fix:"));
}

#[test]
fn the_signer_weight_follows_the_standing_of_each_signer() {
    let validators = build_validators(3);
    let set: Vec<(ed25519::Public, TrustScore)> = vec![
        (validators.keys[0], TrustScore::from_percent(10)),
        (validators.keys[1], TrustScore::from_percent(30)),
        (validators.keys[2], TrustScore::from_percent(60)),
    ];
    let mut collector = SignatureCollector::open(SLOT, BLOCK, &set, OPENS, WINDOW)
        .expect("the collector opens");
    assert_eq!(collector.total_weight(), TrustScore::FULL as u128);
    assert_eq!(collector.signed_weight(), 0);
    let vote = cast_vote(&validators.keystores[2], &validators.keys[2], SLOT, BLOCK)
        .expect("the validator signs");
    collector.accept(vote, OPENS + 1).expect("the vote lands");
    assert_eq!(collector.signed_weight(), 600_000);
}

#[test]
fn the_member_order_settles_on_the_validator_key() {
    let validators = build_validators(6);
    let collector = collector(&validators);
    let members = collector.members().to_vec();
    let mut sorted = members.clone();
    sorted.sort_by(|left, right| left.0.cmp(&right.0));
    assert_eq!(members, sorted);
    for (position, member) in members.iter().enumerate() {
        assert_eq!(collector.position_of(member), Some(position));
        assert!(collector.weight_at(position).is_some());
    }
    assert!(collector.weight_at(members.len()).is_none());
}

#[test]
fn one_validator_takes_one_position() {
    let validators = build_validators(2);
    let mut repeated = set(&validators, 50);
    repeated.push((validators.keys[0], TrustScore::from_percent(50)));
    let collector = SignatureCollector::open(SLOT, BLOCK, &repeated, OPENS, WINDOW)
        .expect("the collector opens");
    assert_eq!(collector.member_count(), 2);
}

#[test]
fn an_empty_validator_set_names_the_fix() {
    let error = SignatureCollector::open(SLOT, BLOCK, &[], OPENS, WINDOW)
        .expect_err("an empty set reports a problem");
    assert_eq!(error, EngineError::EmptyValidatorSet);
}

#[test]
fn a_vote_verifies_on_its_own() {
    let validators = build_validators(1);
    let vote = cast_vote(&validators.keystores[0], &validators.keys[0], SLOT, BLOCK)
        .expect("the validator signs");
    check_vote(&vote).expect("the vote checks out");
    let bytes = vote.encode();
    assert_eq!(
        CommitVote::decode(&mut &bytes[..]).expect("the encoding decodes"),
        vote
    );
}

#[test]
fn a_keystore_without_the_vote_key_names_the_fix() {
    let keystore: KeystorePtr = Arc::new(MemoryKeystore::new());
    let absent = ed25519::Pair::from_seed(&[7u8; 32]).public();
    let error =
        cast_vote(&keystore, &absent, SLOT, BLOCK).expect_err("the keystore holds no key");
    assert_eq!(error, EngineError::SealKeyAbsent);
}

#[test]
fn the_payload_binds_the_slot_and_the_block() {
    assert_ne!(vote_payload(SLOT, &BLOCK), vote_payload(Slot(1), &BLOCK));
    assert_ne!(vote_payload(SLOT, &BLOCK), vote_payload(SLOT, &[1u8; 32]));
    assert!(vote_payload(SLOT, &BLOCK).starts_with(VOTE_DOMAIN));
}
