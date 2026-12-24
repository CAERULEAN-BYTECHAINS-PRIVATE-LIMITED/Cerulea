pub mod provenance_notary;
pub mod did_vc_ledger;
pub mod civil_registry;
pub mod land_title_registry;
pub mod spectrum_registry;
pub mod number_registry;
pub mod evidence_chain;

use crate::types::ChainModuleSpec;

pub const MODULES: &[ChainModuleSpec] = &[
    provenance_notary::SPEC,
    did_vc_ledger::SPEC,
    civil_registry::SPEC,
    land_title_registry::SPEC,
    spectrum_registry::SPEC,
    number_registry::SPEC,
    evidence_chain::SPEC,
];
