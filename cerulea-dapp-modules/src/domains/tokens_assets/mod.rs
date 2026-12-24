pub mod handlers;
#[cfg(test)]
mod tests;

pub mod erc20;
pub mod erc721;
pub mod erc1155;
pub mod erc4626;
pub mod soulbound_token;
pub mod badges_achievements;
pub mod airdrop_merkle;
pub mod token_vesting;
pub mod buyback_burn;
pub mod token_bridge;

use crate::types::DappModuleSpec;

pub const MODULES: &[DappModuleSpec] = &[
    erc20::SPEC,
    erc721::SPEC,
    erc1155::SPEC,
    erc4626::SPEC,
    soulbound_token::SPEC,
    badges_achievements::SPEC,
    airdrop_merkle::SPEC,
    token_vesting::SPEC,
    buyback_burn::SPEC,
    token_bridge::SPEC,
];
