pub mod precompiles_manager;
pub mod tracing_debug_rpc;
pub mod txpool_controls;

use crate::types::ChainModuleSpec;

pub const MODULES: &[ChainModuleSpec] = &[
    precompiles_manager::SPEC,
    tracing_debug_rpc::SPEC,
    txpool_controls::SPEC,
];
