pub mod gov_citizen_identity;
pub mod gov_grievance_redressal;
pub mod gov_cbc_pramaan;
pub mod gov_land_cadastre;
pub mod gov_welfare_dbt;
pub mod gov_health_consent;
pub mod gov_permits_licensing;
pub mod gov_grant_utilisation;
pub mod gov_inter_dept_bridge;
pub mod gov_transparency_portal;

use crate::types::ChainModuleSpec;

pub const MODULES: &[ChainModuleSpec] = &[
    gov_citizen_identity::SPEC,
    gov_grievance_redressal::SPEC,
    gov_cbc_pramaan::SPEC,
    gov_land_cadastre::SPEC,
    gov_welfare_dbt::SPEC,
    gov_health_consent::SPEC,
    gov_permits_licensing::SPEC,
    gov_grant_utilisation::SPEC,
    gov_inter_dept_bridge::SPEC,
    gov_transparency_portal::SPEC,
];
