pub mod rpc;
pub mod graphql_gateway;
pub mod ws_subscriptions;
pub mod faucet;
pub mod contract_verification;

use crate::types::ChainModuleSpec;

pub const MODULES: &[ChainModuleSpec] = &[
    rpc::SPEC,
    graphql_gateway::SPEC,
    ws_subscriptions::SPEC,
    faucet::SPEC,
    contract_verification::SPEC,
];
