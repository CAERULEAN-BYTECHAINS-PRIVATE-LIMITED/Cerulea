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

use crate::types::DappModuleSpec;

pub const MODULES: &[DappModuleSpec] = &[
    amm::SPEC,
    lending_borrowing::SPEC,
    stablecoin_treasury::SPEC,
    vault_strategies::SPEC,
    liquid_staking::SPEC,
    perps_lite::SPEC,
    price_portfolio::SPEC,
];
