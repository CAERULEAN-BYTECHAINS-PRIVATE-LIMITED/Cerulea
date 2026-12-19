use super::*;
use sp_keystore::testing::MemoryKeystore;
use sp_keystore::Keystore;
use std::sync::Arc;

fn validator(seed: u8) -> Pair {
    Pair::from_seed(&[seed; 32])
}

fn input(slot: u64) -> DrawInput {
    DrawInput::new(Slot(slot), SlotSeed([7u8; 32]))
}

#[test]
fn a_draw_verifies_against_the_public_key_alone() {
    let pair = validator(1);
    let input = input(9);
    let result = draw(&pair, &input);
    let output = verify_draw(&pair.public(), &input, &result.proof)
        .expect("the proof checks against the public key");
    assert_eq!(output, result.output);
    assert!(verify_result(&input, &result).is_ok());
}

#[test]
fn a_draw_repeats_for_the_same_slot_and_the_same_key() {
    let pair = validator(1);
    let first = draw(&pair, &input(9));
    let second = draw(&pair, &input(9));
    assert_eq!(first.output, second.output);
    assert_eq!(first.value(), second.value());
}

#[test]
fn two_slots_produce_two_outputs() {
    let pair = validator(1);
    assert_ne!(
        draw(&pair, &input(9)).output,
        draw(&pair, &input(10)).output
    );
}

#[test]
fn two_seeds_produce_two_outputs() {
    let pair = validator(1);
    let one = draw(&pair, &DrawInput::new(Slot(9), SlotSeed([1u8; 32])));
    let two = draw(&pair, &DrawInput::new(Slot(9), SlotSeed([2u8; 32])));
    assert_ne!(one.output, two.output);
}

#[test]
fn two_validators_produce_two_outputs() {
    let input = input(9);
    assert_ne!(
        draw(&validator(1), &input).output,
        draw(&validator(2), &input).output
    );
}

#[test]
fn a_proof_from_another_validator_fails_the_check() {
    let input = input(9);
    let honest = draw(&validator(1), &input);
    let other = validator(2).public();
    assert!(matches!(
        verify_draw(&other, &input, &honest.proof),
        Err(EngineError::DrawProofRejected { .. })
    ));
}

#[test]
fn a_proof_for_another_slot_fails_the_check() {
    let pair = validator(1);
    let result = draw(&pair, &input(9));
    assert!(matches!(
        verify_draw(&pair.public(), &input(10), &result.proof),
        Err(EngineError::DrawProofRejected { .. })
    ));
}

#[test]
fn a_claimed_output_that_differs_from_the_proof_fails_the_check() {
    let pair = validator(1);
    let input = input(9);
    let mut result = draw(&pair, &input);
    result.output[0] ^= 0xff;
    let error = verify_result(&input, &result).expect_err("the claim fails the check");
    assert!(matches!(error, EngineError::DrawOutputMismatch { .. }));
    assert!(error.to_string().contains("Fix:"));
}

#[test]
fn a_draw_from_the_keystore_matches_a_draw_from_the_pair() {
    let keystore = MemoryKeystore::new();
    let public = keystore
        .sr25519_generate_new(CERULEA_DRAW_KEY_TYPE, Some("//Cerulea//one"))
        .expect("the keystore generates a key");
    let keystore: KeystorePtr = Arc::new(keystore);
    let input = input(12);
    let result =
        draw_from_keystore(&keystore, &public, &input).expect("the keystore holds the key");
    assert_eq!(result.validator, public);
    verify_result(&input, &result).expect("the keystore draw checks out");
}

#[test]
fn a_keystore_without_the_key_names_the_fix() {
    let keystore: KeystorePtr = Arc::new(MemoryKeystore::new());
    let absent = validator(3).public();
    let error = draw_from_keystore(&keystore, &absent, &input(1))
        .expect_err("the keystore holds no key for this validator");
    assert_eq!(error, EngineError::DrawKeyAbsent);
    assert!(error.to_string().contains("Fix:"));
}

#[test]
fn the_draw_value_reads_the_leading_bytes() {
    let mut output = [0u8; 32];
    output[0] = 1;
    assert_eq!(draw_value(&output), 1u128 << 120);
    assert_eq!(draw_value(&[0u8; 32]), 0);
    assert_eq!(draw_value(&[0xff; 32]), u128::MAX);
}

#[test]
fn the_draw_spreads_across_the_number_range() {
    let input = input(5);
    let values: Vec<u128> = (0..24u8)
        .map(|seed| draw(&validator(seed + 1), &input).value())
        .collect();
    let mut sorted = values.clone();
    sorted.sort_unstable();
    sorted.dedup();
    assert_eq!(sorted.len(), values.len(), "every draw takes its own value");
    let low = values
        .iter()
        .filter(|value| **value < u128::MAX / 2)
        .count();
    assert!(low > 4, "the draw reaches the lower half");
    assert!(low < 20, "the draw reaches the upper half");
}

#[test]
fn a_draw_result_round_trips_through_scale() {
    let result = draw(&validator(1), &input(9));
    let bytes = result.encode();
    let back = DrawResult::decode(&mut &bytes[..]).expect("the encoding decodes");
    assert_eq!(back, result);
}

#[test]
fn a_draw_input_round_trips_through_scale() {
    let value = input(9);
    let bytes = value.encode();
    assert_eq!(DrawInput::decode(&mut &bytes[..]).expect("decodes"), value);
}
