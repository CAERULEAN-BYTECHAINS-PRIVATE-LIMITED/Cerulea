pub mod core_banking_accounts;
pub mod rtgs_settlement;
pub mod escrow_settlement;

use crate::types::ChainModuleSpec;

pub const MODULES: &[ChainModuleSpec] = &[
    core_banking_accounts::SPEC,
    rtgs_settlement::SPEC,
    escrow_settlement::SPEC,
];
