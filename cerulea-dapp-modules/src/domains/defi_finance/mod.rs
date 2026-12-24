pub mod handlers;
#[cfg(test)]
mod tests;

pub mod amm;
pub mod lending_borrowing;
pub mod stablecoin_treasury;
pub mod vault_strategies;
pub mod liquid_staking;
pub mod perps_lite;
pub mod price_portfolio;
pub mod collateral_repo;
pub mod insurance_parametric;
pub mod lending_pool;
pub mod liquidation_bot_hooks;
pub mod options_engine;
pub mod peg_controller;
pub mod perps_engine;
pub mod prediction_market;
pub mod router_aggregator;
pub mod rwa_tokenization;
pub mod stablecoin_minter;
pub mod token_sale_launchpad;

use crate::types::DappModuleSpec;

pub const MODULES: &[DappModuleSpec] = &[
    amm::SPEC,
    lending_borrowing::SPEC,
    stablecoin_treasury::SPEC,
    vault_strategies::SPEC,
    liquid_staking::SPEC,
    perps_lite::SPEC,
    price_portfolio::SPEC,
    collateral_repo::SPEC,
    insurance_parametric::SPEC,
    lending_pool::SPEC,
    liquidation_bot_hooks::SPEC,
    options_engine::SPEC,
    peg_controller::SPEC,
    perps_engine::SPEC,
    prediction_market::SPEC,
    router_aggregator::SPEC,
    rwa_tokenization::SPEC,
    stablecoin_minter::SPEC,
    token_sale_launchpad::SPEC,
];
