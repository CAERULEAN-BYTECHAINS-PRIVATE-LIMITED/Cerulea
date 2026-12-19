#![no_main]
//! The custody answer decode path.
//!
//! Challenged validators return a SCALE-encoded `ChallengeAnswer` containing a
//! record value and Merkle proof steps. Arbitrary input must fail cleanly.

use codec::Decode;
use libfuzzer_sys::fuzz_target;
use pallet_cerulea_custody::primitives::ChallengeAnswer;

fuzz_target!(|data: &[u8]| {
    let _ = ChallengeAnswer::decode(&mut &data[..]);
});
