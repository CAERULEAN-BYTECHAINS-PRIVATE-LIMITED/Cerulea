use super::*;
use crate::engines::authoring::draw::{draw, verify_result};
use crate::engines::authoring::seal::{check_seal_signature, seal_and_apply, SealClaim};
use crate::engines::Rank;
use crate::CERULEA_KEY_TYPE;
use sp_core::{ed25519, sr25519, Pair as PairTrait};
use sp_keystore::testing::MemoryKeystore;
use sp_keystore::{Keystore, KeystorePtr};
use sp_runtime::generic::{Digest, DigestItem, Header};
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

#[test]
fn a_header_without_a_seal_carries_no_author() {
    let head = header(4);
    assert!(extract_seal(&head).is_none());
}

#[test]
fn an_unsigned_author_digest_carries_no_authorship() {
    // Earlier releases named the author in an unsigned digest item. Import
    // reads the seal alone, so an unsigned item names nobody.
    let mut head = header(4);
    let author = AccountId::from([9u8; 32]);
    head.digest_mut().push(DigestItem::PreRuntime(
        crate::CERULEA_ENGINE_ID,
        codec::Encode::encode(&author),
    ));
    head.digest_mut().push(DigestItem::Consensus(
        crate::CERULEA_ENGINE_ID,
        codec::Encode::encode(&author),
    ));
    assert!(extract_seal(&head).is_none());
}

#[test]
fn a_sealed_header_reads_back_its_author_account() {
    let keystore = keystore();
    let seal_key = keystore
        .ed25519_generate_new(CERULEA_KEY_TYPE, Some("//Cerulea//author"))
        .expect("the keystore generates a key");
    let draw_pair = sr25519::Pair::from_seed(&[5u8; 32]);
    let mut head = header(4);
    let seed = derive_slot_seed(head.parent_hash().as_ref(), Slot(4));
    let input = DrawInput::new(Slot(4), seed);
    let claim = SealClaim::new(Slot(4), Rank::FIRST, seal_key, draw(&draw_pair, &input), 0);
    let seal = seal_and_apply(&keystore, &mut head, claim).expect("the keystore seals it");
    assert_eq!(author_account(&seal), AccountId::from(seal_key.0));
    check_seal_signature(&head, &seal).expect("the seal checks out");
    verify_result(&input, &seal.claim.draw).expect("the draw checks out");
}

#[test]
fn a_seal_from_another_key_fails_the_signature_check() {
    let keystore = keystore();
    let seal_key = keystore
        .ed25519_generate_new(CERULEA_KEY_TYPE, Some("//Cerulea//author"))
        .expect("the keystore generates a key");
    let draw_pair = sr25519::Pair::from_seed(&[5u8; 32]);
    let mut head = header(4);
    let seed = derive_slot_seed(head.parent_hash().as_ref(), Slot(4));
    let input = DrawInput::new(Slot(4), seed);
    let claim = SealClaim::new(Slot(4), Rank::FIRST, seal_key, draw(&draw_pair, &input), 0);
    let seal = seal_and_apply(&keystore, &mut head, claim).expect("the keystore seals it");
    let mut forged = seal.clone();
    forged.claim.author = ed25519::Pair::from_seed(&[1u8; 32]).public();
    assert!(check_seal_signature(&head, &forged).is_err());
}

#[test]
fn the_slot_seed_follows_the_parent_hash_and_the_slot() {
    let one = derive_slot_seed(&[1u8; 32], Slot(4));
    let two = derive_slot_seed(&[2u8; 32], Slot(4));
    let three = derive_slot_seed(&[1u8; 32], Slot(5));
    assert_ne!(one, two);
    assert_ne!(one, three);
    assert_eq!(one, derive_slot_seed(&[1u8; 32], Slot(4)));
}

/// A block a little ahead of the local clock waits; a block far ahead
/// does not.
#[test]
fn a_block_slightly_ahead_waits_and_a_block_far_ahead_does_not() {
    let rank = crate::engines::authoring::fallback::DEFAULT_RANK_TIMEOUT_MS;
    // Inside the allowance: no wait.
    assert_eq!(super::early_wait_ms(10_400, 10_000, rank), None);
    assert_eq!(super::early_wait_ms(10_500, 10_000, rank), None);
    assert_eq!(super::early_wait_ms(10_501, 10_000, rank), Some(501));
    assert_eq!(super::early_wait_ms(10_800, 10_000, rank), Some(800));
    // The bound is the rank timeout.
    assert_eq!(super::early_wait_ms(11_500, 10_000, rank), Some(1_500));
    assert_eq!(super::early_wait_ms(11_501, 10_000, rank), None);
    // A clock thirty seconds fast: no wait, the arrival check refuses.
    assert_eq!(super::early_wait_ms(40_000, 10_000, rank), None);
    // A block from the past: no wait.
    assert_eq!(super::early_wait_ms(9_000, 10_000, rank), None);
}

/// A block is checked against the state its parent left behind.
///
/// The best block of the node plays no part, so two nodes on two forks
/// reach the same answer for one block.
#[test]
fn a_block_is_checked_against_the_state_of_its_parent() {
    let parent = sp_core::H256::repeat_byte(7);
    let best = sp_core::H256::repeat_byte(9);
    let child = Header::<u64, BlakeTwo256>::new(
        12,
        Default::default(),
        Default::default(),
        parent,
        Digest::default(),
    );
    let known =
        |held: sp_core::H256| -> Result<bool, String> { Ok(held == parent || held == best) };
    assert_eq!(super::verification_state(&child, known), Ok(parent));

    let unknown = |_: sp_core::H256| -> Result<bool, String> { Ok(false) };
    let error =
        super::verification_state(&child, unknown).expect_err("an unknown parent waits");
    assert!(error.contains("before its parent"), "{error}");
    assert!(error.contains("Fix:"), "{error}");

    let broken = |_: sp_core::H256| -> Result<bool, String> { Err("closed".into()) };
    assert!(super::verification_state(&child, broken).is_err());
}

#[test]
fn keystore_derived_bls_keys_assemble_and_verify_header_digest() {
    use crate::engines::commit::{
        cast_bls_vote, derive_bls_keypair_from_keystore, AggregateSignature,
        BlsSignatureCollector, SCHEME_BLS_V2,
    };
    use crate::engines::{Slot, TrustScore};
    use sp_keystore::testing::MemoryKeystore;
    use sp_keystore::{Keystore, KeystorePtr};
    use std::sync::Arc;

    let mut secrets = Vec::new();
    let mut bls_set = Vec::new();
    for i in 0..4u8 {
        let ks: KeystorePtr = Arc::new(MemoryKeystore::new());
        let seal = ks
            .ed25519_generate_new(crate::CERULEA_KEY_TYPE, Some(&format!("//Cerulea//bls//{i}")))
            .expect("ed25519 keygen");
        let (sk, pk) = derive_bls_keypair_from_keystore(&ks, &seal).expect("BLS derivation");
        // Calling again with the same keystore key produces the exact same BLS keypair.
        let (_, pk2) = derive_bls_keypair_from_keystore(&ks, &seal).expect("deterministic");
        assert_eq!(pk, pk2);
        secrets.push(sk);
        bls_set.push((pk, TrustScore::from_percent(100)));
    }

    let slot = Slot(7);
    let block_hash = [42u8; 32];
    let mut collector =
        BlsSignatureCollector::open(slot, block_hash, &bls_set, 0, 1_000).expect("collector");
    let members = collector.members().to_vec();
    for sk in &secrets {
        collector
            .accept(cast_bls_vote(sk, slot, block_hash), 50)
            .expect("admitted");
    }
    let agg = AggregateSignature::assemble_bls(&collector).expect("assembles");
    assert_eq!(agg.scheme, SCHEME_BLS_V2);

    let digest = Digest {
        logs: vec![agg.digest_item()],
    };
    let header = Header::<u64, BlakeTwo256>::new(
        1,
        Default::default(),
        Default::default(),
        sp_core::H256::repeat_byte(1),
        digest,
    );
    let decoded = AggregateSignature::from_digest(header.digest()).expect("digest present");
    decoded.verify_bls(&members).expect("header BLS digest verifies");
}
