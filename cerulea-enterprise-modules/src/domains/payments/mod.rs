pub mod payments_rails;
pub mod state_channels;

use crate::types::ChainModuleSpec;

pub const MODULES: &[ChainModuleSpec] = &[
    payments_rails::SPEC,
    state_channels::SPEC,
];
