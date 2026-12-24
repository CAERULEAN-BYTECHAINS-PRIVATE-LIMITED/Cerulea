pub mod mpc_wallet_kit;
pub mod aa_policy_wallet;

use crate::types::ChainModuleSpec;

pub const MODULES: &[ChainModuleSpec] = &[
    mpc_wallet_kit::SPEC,
    aa_policy_wallet::SPEC,
];
