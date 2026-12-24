pub mod audit_grade_logging;
pub mod chain_audit_export;
pub mod document_asset_registry;
pub mod erp_connector;
pub mod governance_emergency_brake;
pub mod itam_asset_inventory;
pub mod kyc_aml_compliance;
pub mod onchain_kyb_registry;
pub mod rbac_approval_workflows;
pub mod sso_scim_gateway;
pub mod tx_access_policy;
pub mod workflow_engine;

use crate::types::ChainModuleSpec;

pub const MODULES: &[ChainModuleSpec] = &[
    audit_grade_logging::SPEC,
    chain_audit_export::SPEC,
    document_asset_registry::SPEC,
    erp_connector::SPEC,
    governance_emergency_brake::SPEC,
    itam_asset_inventory::SPEC,
    kyc_aml_compliance::SPEC,
    onchain_kyb_registry::SPEC,
    rbac_approval_workflows::SPEC,
    sso_scim_gateway::SPEC,
    tx_access_policy::SPEC,
    workflow_engine::SPEC,
];
