pub mod kyc_utility_registry;

use crate::types::ChainModuleSpec;

pub const MODULES: &[ChainModuleSpec] = &[
    kyc_utility_registry::SPEC,
];
