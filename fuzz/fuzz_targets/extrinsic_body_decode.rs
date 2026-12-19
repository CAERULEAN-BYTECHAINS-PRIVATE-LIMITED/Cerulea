#![no_main]
//! The runtime extrinsic body decode path.
//!
//! Public RPC nodes accept arbitrary encoded extrinsics. This target verifies
//! `UncheckedExtrinsic` decoding never panics on malformed bytes.

use cerulea_runtime::UncheckedExtrinsic;
use codec::Decode;
use libfuzzer_sys::fuzz_target;

fuzz_target!(|data: &[u8]| {
    let _ = UncheckedExtrinsic::decode(&mut &data[..]);
});
