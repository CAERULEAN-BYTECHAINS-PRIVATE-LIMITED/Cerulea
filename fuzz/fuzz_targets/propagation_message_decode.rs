#![no_main]
//! The propagation message decode path.
//!
//! Validators gossip commit votes, round timeouts, and commitments over the
//! propagation layer. This target verifies arbitrary bytes never panic decode.

use cerulea_consensus::commit_gossip::CommitMessage;
use codec::Decode;
use libfuzzer_sys::fuzz_target;
use sp_core::H256;
use sp_runtime::AccountId32;

fuzz_target!(|data: &[u8]| {
    let _ = CommitMessage::<H256, AccountId32>::decode(&mut &data[..]);
});
