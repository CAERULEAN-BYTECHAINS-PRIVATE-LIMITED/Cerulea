pub mod state_pruning_snapshots;
pub mod state_sync;

use crate::types::ChainModuleSpec;

pub const MODULES: &[ChainModuleSpec] = &[
    state_pruning_snapshots::SPEC,
    state_sync::SPEC,
];
