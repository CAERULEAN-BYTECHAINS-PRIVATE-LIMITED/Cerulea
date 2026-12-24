pub mod handlers;
#[cfg(test)]
mod tests;

pub mod voting;
pub mod proposals;
pub mod treasury;
pub mod dao_multisig_safe;
pub mod timelock_governor;
pub mod token_vesting_ext;
pub mod quadratic_funding;
pub mod grants_manager;
pub mod bounty_board;
pub mod rpgf_allocator;
pub mod governance_forum;

use crate::types::DappModuleSpec;

pub const MODULES: &[DappModuleSpec] = &[
    voting::SPEC,
    proposals::SPEC,
    treasury::SPEC,
    dao_multisig_safe::SPEC,
    timelock_governor::SPEC,
    token_vesting_ext::SPEC,
    quadratic_funding::SPEC,
    grants_manager::SPEC,
    bounty_board::SPEC,
    rpgf_allocator::SPEC,
    governance_forum::SPEC,
];
