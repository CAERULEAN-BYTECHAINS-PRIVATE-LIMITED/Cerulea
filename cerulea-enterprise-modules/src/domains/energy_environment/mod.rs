pub mod recs_registry;
pub mod carbon_credits_registry;
pub mod energy_meter_oracle;
pub mod microgrid_settlement;

use crate::types::ChainModuleSpec;

pub const MODULES: &[ChainModuleSpec] = &[
    recs_registry::SPEC,
    carbon_credits_registry::SPEC,
    energy_meter_oracle::SPEC,
    microgrid_settlement::SPEC,
];
