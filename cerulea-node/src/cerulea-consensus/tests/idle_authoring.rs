//! The decision whether a block is worth authoring (`cerulea_consensus::idle`).

use cerulea_consensus::idle::{body_carries_records, classify, pool_wants_block, ExtrinsicKind, Wanted};
use cerulea_runtime::{RuntimeCall, UncheckedExtrinsic};
use codec::Encode;
use sp_core::H256;

fn timestamp() -> Vec<u8> {
    UncheckedExtrinsic::new_bare(RuntimeCall::Timestamp(pallet_timestamp::Call::set { now: 1_700_000_000_000 }))
        .encode()
}

fn justification(target: H256) -> Vec<u8> {
    let vote = pallet_cerulea_dvf::DvfVote {
        epoch_id: 0,
        validator_set_id: 0,
        round_id: 7,
        block_number: 42,
        block_hash: target,
        validator_account: cerulea_runtime::AccountId::from([1u8; 32]),
        signature: sp_runtime::MultiSignature::Ed25519(sp_core::ed25519::Signature::from_raw([0u8; 64])),
    };
    let call = RuntimeCall::Dvf(pallet_cerulea_dvf::Call::submit_justification {
        justification: pallet_cerulea_dvf::DvfJustification { round_number: 7, block_hash: target, votes: vec![vote] },
    });
    UncheckedExtrinsic::new_bare(call).encode()
}

fn remark() -> Vec<u8> {
    // Bare, so it would not pass validation, but it decodes as a call that is neither an
    // inherent nor a justification, which is all `classify` looks at.
    UncheckedExtrinsic::new_bare(RuntimeCall::System(frame_system::Call::remark_with_event { remark: b"record".to_vec() }))
        .encode()
}

#[test]
fn classifies_the_three_kinds() {
    let target = H256::repeat_byte(9);
    assert_eq!(classify(&timestamp()), ExtrinsicKind::Inherent);
    assert_eq!(classify(&justification(target)), ExtrinsicKind::Justification(target));
    assert_eq!(classify(&remark()), ExtrinsicKind::Record);
}

#[test]
fn undecodable_bytes_count_as_a_record() {
    assert_eq!(classify(&[0xff, 0x01, 0x02]), ExtrinsicKind::Record);
    assert_eq!(classify(&[]), ExtrinsicKind::Record);
}

#[test]
fn empty_pool_wants_nothing() {
    let none: Vec<Vec<u8>> = Vec::new();
    assert_eq!(pool_wants_block(none, |_| panic!("no justification to ask about")), None);
}

#[test]
fn a_record_always_wants_a_block() {
    let target = H256::repeat_byte(1);
    let ready = vec![justification(target), remark()];
    assert_eq!(pool_wants_block(ready, |_| false), Some(Wanted::Records));
}

#[test]
fn justification_of_a_block_with_records_wants_a_block() {
    let target = H256::repeat_byte(2);
    let mut asked = Vec::new();
    let wanted = pool_wants_block(vec![justification(target)], |h| {
        asked.push(*h);
        true
    });
    assert_eq!(wanted, Some(Wanted::Finality));
    assert_eq!(asked, vec![target]);
}

#[test]
fn justification_of_a_block_without_records_wants_nothing() {
    let target = H256::repeat_byte(3);
    assert_eq!(pool_wants_block(vec![justification(target)], |_| false), None);
}

#[test]
fn one_justification_of_a_block_with_records_is_enough() {
    let quiet = H256::repeat_byte(5);
    let recorded = H256::repeat_byte(6);
    let ready = vec![justification(quiet), justification(recorded), justification(quiet)];
    assert_eq!(pool_wants_block(ready, |h| *h == recorded), Some(Wanted::Finality));
}

#[test]
fn the_chain_comes_to_rest_two_blocks_after_a_record() {
    // Block N: timestamp + record. Its justification wants block N+1.
    let n = vec![timestamp(), remark()];
    assert!(body_carries_records(&n));
    // Block N+1: timestamp + justification of N. Its own justification wants nothing.
    let n_plus_1 = vec![timestamp(), justification(H256::repeat_byte(4))];
    assert!(!body_carries_records(&n_plus_1));
    // A block with only the timestamp (the idle heartbeat) wants nothing either.
    assert!(!body_carries_records(&vec![timestamp()]));
}
