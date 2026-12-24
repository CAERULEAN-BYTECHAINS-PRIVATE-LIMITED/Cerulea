pub mod api_gateway;

use crate::types::ChainModuleSpec;

pub const MODULES: &[ChainModuleSpec] = &[
    api_gateway::SPEC,
];
