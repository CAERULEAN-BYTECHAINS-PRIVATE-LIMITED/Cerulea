pub mod compliance_attestations;

use crate::types::ChainModuleSpec;

pub const MODULES: &[ChainModuleSpec] = &[
    compliance_attestations::SPEC,
];
