pub mod device_attestation;

use crate::types::ChainModuleSpec;

pub const MODULES: &[ChainModuleSpec] = &[
    device_attestation::SPEC,
];
