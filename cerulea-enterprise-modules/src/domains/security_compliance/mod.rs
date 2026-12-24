pub mod kms_signing;
pub mod secrets_manager_adapter;
pub mod private_tx;
pub mod privacy_compliance;

use crate::types::ChainModuleSpec;

pub const MODULES: &[ChainModuleSpec] = &[
    kms_signing::SPEC,
    secrets_manager_adapter::SPEC,
    private_tx::SPEC,
    privacy_compliance::SPEC,
];
