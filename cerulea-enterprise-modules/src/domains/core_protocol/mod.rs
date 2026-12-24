pub mod consensus;
pub mod evm_config;
pub mod stf;
pub mod p2p;
pub mod randomness_beacon;
pub mod upgrade_manager;

use crate::types::ChainModuleSpec;

pub const MODULES: &[ChainModuleSpec] = &[
    consensus::SPEC,
    evm_config::SPEC,
    stf::SPEC,
    p2p::SPEC,
    randomness_beacon::SPEC,
    upgrade_manager::SPEC,
];
