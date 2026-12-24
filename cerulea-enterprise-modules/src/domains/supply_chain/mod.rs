pub mod traceability_ledger;
pub mod cold_chain_monitoring;
pub mod port_customs_events;
pub mod quality_recall_ledger;

use crate::types::ChainModuleSpec;

pub const MODULES: &[ChainModuleSpec] = &[
    traceability_ledger::SPEC,
    cold_chain_monitoring::SPEC,
    port_customs_events::SPEC,
    quality_recall_ledger::SPEC,
];
