pub mod api_gateway;
pub mod faucet_ext;

use crate::types::ChainModuleSpec;

pub const MODULES: &[ChainModuleSpec] = &[
    api_gateway::SPEC,
    faucet_ext::SPEC,
];
