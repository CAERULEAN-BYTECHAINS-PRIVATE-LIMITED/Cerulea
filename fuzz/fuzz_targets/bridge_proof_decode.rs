#![no_main]
//! The bridge proof and envelope decode path.
//!
//! Cross-chain verifiers accept untrusted proof payloads and message envelopes
//! from external networks. Arbitrary bytes must never panic decoding.

use codec::Decode;
use libfuzzer_sys::fuzz_target;
use pallet_cerulea_bridge::envelope::MessageEnvelope;
use pallet_cerulea_bridge::verify::Proof;

fuzz_target!(|data: &[u8]| {
    let _ = Proof::decode(&mut &data[..]);
    let _ = MessageEnvelope::decode(&mut &data[..]);
});
