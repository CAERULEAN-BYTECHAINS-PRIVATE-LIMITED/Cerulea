use super::*;
use crate::engines::authoring::draw::{draw, DrawInput};
use crate::engines::authoring::equivocation::sealed_head;
use crate::engines::authoring::seal::{seal_and_apply, SealClaim};
use crate::engines::{Rank, Slot, SlotSeed};
use crate::CERULEA_KEY_TYPE;
use codec::Encode;
use sp_core::{ed25519, sr25519, Pair as PairTrait};
use sp_keystore::testing::MemoryKeystore;
use sp_keystore::{Keystore, KeystorePtr};
use sp_runtime::generic::{Digest, Header};
use sp_runtime::traits::{BlakeTwo256, Header as HeaderT};
use sp_runtime::OpaqueExtrinsic;

type TestHeader = Header<u32, BlakeTwo256>;
type TestBlock = sp_runtime::generic::Block<TestHeader, OpaqueExtrinsic>;

fn keystore() -> KeystorePtr {
    Arc::new(MemoryKeystore::new())
}

fn author_key(keystore: &KeystorePtr, seed: &str) -> ed25519::Public {
    keystore
        .ed25519_generate_new(CERULEA_KEY_TYPE, Some(seed))
        .expect("the keystore generates a key")
}

fn head(
    keystore: &KeystorePtr,
    author: ed25519::Public,
    number: u32,
    slot: u64,
) -> crate::engines::authoring::equivocation::SealedHead {
    let pair = sr25519::Pair::from_seed(&[3u8; 32]);
    let input = DrawInput::new(Slot(slot), SlotSeed([1u8; 32]));
    let claim = SealClaim::new(
        Slot(slot),
        Rank::FIRST,
        author,
        draw(&pair, &input),
        slot * 1_000,
    );
    let mut header = TestHeader::new(
        number,
        Default::default(),
        Default::default(),
        Default::default(),
        Digest::default(),
    );
    let seal = seal_and_apply(keystore, &mut header, claim).expect("the keystore seals it");
    sealed_head(&header, &seal).expect("the claim encodes to the stated length")
}

fn validator() -> EquivocationGossipValidator<TestBlock> {
    EquivocationGossipValidator::new(Arc::new(RwLock::new(ReportQueue::new())))
}

#[test]
fn a_checked_report_reaches_the_queue() {
    let keystore = keystore();
    let author = author_key(&keystore, "//Cerulea//author");
    let proof =
        EquivocationProof::new(head(&keystore, author, 1, 9), head(&keystore, author, 2, 9));
    let validator = validator();
    let facts = validator
        .accept(
            &crate::engines::authoring::equivocation::EquivocationReport::new(proof).encode(),
        )
        .expect("the report checks out");
    assert_eq!(facts.slot, 9);
    assert_eq!(validator.waiting().len(), 1);
}

#[test]
fn an_oversized_report_never_reaches_the_queue() {
    let validator = validator();
    let message = vec![0u8; MAX_EQUIVOCATION_REPORT_BYTES + 1];
    assert!(validator.accept(&message).is_err());
    assert!(validator.waiting().is_empty());
}

#[test]
fn a_report_carrying_one_header_twice_never_reaches_the_queue() {
    let keystore = keystore();
    let author = author_key(&keystore, "//Cerulea//author");
    let sealed = head(&keystore, author, 1, 9);
    let validator = validator();
    let message = crate::engines::authoring::equivocation::EquivocationReport::new(
        EquivocationProof::new(sealed, sealed),
    )
    .encode();
    assert!(validator.accept(&message).is_err());
    assert!(validator.waiting().is_empty());
}

#[test]
fn a_repeat_report_leaves_the_queue_unchanged() {
    let keystore = keystore();
    let author = author_key(&keystore, "//Cerulea//author");
    let proof =
        EquivocationProof::new(head(&keystore, author, 1, 9), head(&keystore, author, 2, 9));
    let message =
        crate::engines::authoring::equivocation::EquivocationReport::new(proof).encode();
    let validator = validator();
    assert!(validator.accept(&message).is_ok());
    assert!(validator.accept(&message).is_ok());
    assert_eq!(validator.waiting().len(), 1);
}

#[test]
fn the_protocol_name_holds_its_stated_value() {
    assert_eq!(EQUIVOCATION_PROTOCOL_NAME, "/cerulea/equivocation/1");
}
