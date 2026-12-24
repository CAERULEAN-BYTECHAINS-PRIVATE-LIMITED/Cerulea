pub mod rollup_sequencer;
pub mod rollup_prover;
pub mod rollup_batcher;
pub mod rollup_fault_proofs;
pub mod da_adapter_eth;
pub mod da_adapter_celestia;
pub mod bridge_contracts_l1l2;
pub mod shared_sequencer_adapter;
pub mod xchain_messaging;

use crate::types::ChainModuleSpec;

pub const MODULES: &[ChainModuleSpec] = &[
    rollup_sequencer::SPEC,
    rollup_prover::SPEC,
    rollup_batcher::SPEC,
    rollup_fault_proofs::SPEC,
    da_adapter_eth::SPEC,
    da_adapter_celestia::SPEC,
    bridge_contracts_l1l2::SPEC,
    shared_sequencer_adapter::SPEC,
    xchain_messaging::SPEC,
];
