pub mod native_bridge;
pub mod ibc_relayer;
pub mod oracle_bridge_adapter;

use crate::types::ChainModuleSpec;

pub const MODULES: &[ChainModuleSpec] = &[
    native_bridge::SPEC,
    ibc_relayer::SPEC,
    oracle_bridge_adapter::SPEC,
];
