use super::*;
use crate::engines::authoring::draw::{draw, DrawInput};
use crate::engines::SlotSeed;
use sp_core::Pair as PairTrait;
use sp_keystore::testing::MemoryKeystore;
use sp_keystore::Keystore;
use sp_runtime::generic::{Digest, Header};
use sp_runtime::traits::BlakeTwo256;
use std::sync::Arc;

type TestHeader = Header<u32, BlakeTwo256>;

fn header(number: u32) -> TestHeader {
    TestHeader::new(
        number,
        Default::default(),
        Default::default(),
        Default::default(),
        Digest::default(),
    )
}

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
    SealClaim::new(Slot(slot), Rank(rank), author, draw(&pair, &input), 0)
}

#[test]
fn a_sealed_header_verifies_against_the_author_key() {
    let keystore = keystore();
    let author = author_key(&keystore, "//Cerulea//author");
    let mut head = header(7);
    let seal = seal_and_apply(&keystore, &mut head, claim(author, 7, 1))
        .expect("the keystore seals the header");
    assert_eq!(head.digest().logs().len(), 1);
    check_seal_signature(&head, &seal).expect("the seal checks out");
    let read = extract_seal(&head).expect("the header carries the seal");
    assert_eq!(read, seal);
}

#[test]
fn a_forged_seal_is_rejected() {
    let keystore = keystore();
    let author = author_key(&keystore, "//Cerulea//author");
    let other = author_key(&keystore, "//Cerulea//other");
    let mut head = header(7);
    let honest = seal_and_apply(&keystore, &mut head, claim(author, 7, 1))
        .expect("the keystore seals the header");
    // The forger names itself as the author and reuses the signature of the
    // honest author.
    let mut forged = honest.clone();
    forged.claim.author = other;
    let error =
        check_seal_signature(&head, &forged).expect_err("the forged seal fails the check");
    assert!(matches!(error, EngineError::SealSignatureRejected { .. }));
    assert!(error.to_string().contains("Fix:"));
}

#[test]
fn a_seal_moved_to_another_header_is_rejected() {
    let keystore = keystore();
    let author = author_key(&keystore, "//Cerulea//author");
    let mut head = header(7);
    let seal = seal_and_apply(&keystore, &mut head, claim(author, 7, 1))
        .expect("the keystore seals the header");
    let other = header(8);
    assert!(check_seal_signature(&other, &seal).is_err());
}

#[test]
fn a_seal_moved_to_another_slot_is_rejected() {
    let keystore = keystore();
    let author = author_key(&keystore, "//Cerulea//author");
    let mut head = header(7);
    let seal = seal_and_apply(&keystore, &mut head, claim(author, 7, 1))
        .expect("the keystore seals the header");
    let mut moved = seal.clone();
    moved.claim.slot = Slot(8);
    assert!(check_seal_signature(&head, &moved).is_err());
}

#[test]
fn a_seal_moved_to_another_rank_is_rejected() {
    let keystore = keystore();
    let author = author_key(&keystore, "//Cerulea//author");
    let mut head = header(7);
    let seal = seal_and_apply(&keystore, &mut head, claim(author, 7, 1))
        .expect("the keystore seals the header");
    let mut moved = seal.clone();
    moved.claim.rank = Rank(2);
    assert!(check_seal_signature(&head, &moved).is_err());
}

#[test]
fn a_changed_header_field_breaks_the_seal() {
    let keystore = keystore();
    let author = author_key(&keystore, "//Cerulea//author");
    let mut head = header(7);
    let seal = seal_and_apply(&keystore, &mut head, claim(author, 7, 1))
        .expect("the keystore seals the header");
    head.set_number(9);
    assert!(check_seal_signature(&head, &seal).is_err());
}

#[test]
fn a_keystore_without_the_author_key_names_the_fix() {
    let keystore = keystore();
    let absent = ed25519::Pair::from_seed(&[9u8; 32]).public();
    let head = header(7);
    let error = seal_header(&keystore, &head, claim(absent, 7, 1))
        .expect_err("the keystore holds no key for this author");
    assert_eq!(error, EngineError::SealKeyAbsent);
    assert!(error.to_string().contains("Fix:"));
}

#[test]
fn the_pre_seal_hash_leaves_the_seal_item_out() {
    let keystore = keystore();
    let author = author_key(&keystore, "//Cerulea//author");
    let mut head = header(7);
    let before = pre_seal_hash(&head);
    seal_and_apply(&keystore, &mut head, claim(author, 7, 1))
        .expect("the keystore seals the header");
    assert_eq!(pre_seal_hash(&head), before);
    assert_ne!(header_hash(&head), before);
}

#[test]
fn stripping_the_seal_leaves_every_other_item() {
    let keystore = keystore();
    let author = author_key(&keystore, "//Cerulea//author");
    let mut head = header(7);
    head.digest_mut()
        .push(DigestItem::Other(b"another item".to_vec()));
    seal_and_apply(&keystore, &mut head, claim(author, 7, 1))
        .expect("the keystore seals the header");
    assert_eq!(head.digest().logs().len(), 2);
    let stripped = strip_seal(&head);
    assert_eq!(stripped.digest().logs().len(), 1);
    assert!(extract_seal(&stripped).is_none());
}

#[test]
fn a_header_without_a_seal_carries_no_claim() {
    assert!(extract_seal(&header(7)).is_none());
}

#[test]
fn a_seal_round_trips_through_scale() {
    let keystore = keystore();
    let author = author_key(&keystore, "//Cerulea//author");
    let head = header(7);
    let seal =
        seal_header(&keystore, &head, claim(author, 7, 1)).expect("the keystore seals it");
    let bytes = seal.encode();
    assert_eq!(
        BlockSeal::decode(&mut &bytes[..]).expect("the encoding decodes"),
        seal
    );
}

#[test]
fn the_claim_reads_back_the_two_validator_keys() {
    let keystore = keystore();
    let author = author_key(&keystore, "//Cerulea//author");
    let claim = claim(author, 7, 1);
    let keys = claim.keys();
    assert_eq!(keys.seal, author);
    assert_eq!(keys.draw, sr25519::Pair::from_seed(&[3u8; 32]).public());
    assert_eq!(keys, ValidatorKeys::new(keys.draw, keys.seal));
}

#[test]
fn the_engine_identifier_and_the_key_type_hold_their_stated_values() {
    assert_eq!(CERULEA_ENGINE_ID, *b"ceru");
    assert_eq!(CERULEA_KEY_TYPE.0, *b"cerk");
}
