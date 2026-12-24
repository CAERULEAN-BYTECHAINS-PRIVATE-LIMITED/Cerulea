pub mod handlers;
#[cfg(test)]
mod tests;

pub mod aid_disbursement;
pub mod bim_events;
pub mod carbon_mrv;
pub mod p2p_energy_market;
pub mod quality_recalls;
pub mod rec_registry;
pub mod patient_consent_manager;
pub mod health_record_anchor;
pub mod drug_serialization_ledger;
pub mod clinical_trial_registry;
pub mod vaccination_certificate_issuer;
pub mod cbdc_distribution_engine;
pub mod e_procurement_workflow;
pub mod welfare_scheme_disbursement;
pub mod court_filing_case_registry;
pub mod electoral_roll_verifier;
pub mod industrial_iot_sensor_oracle;
pub mod bill_of_materials_ledger;
pub mod hazardous_material_manifest;
pub mod recall_coordination_hub;
pub mod warehouse_receipt_manager;
pub mod insurance_policy_ledger;
pub mod reinsurance_treaty_ledger;
pub mod cap_table_manager;
pub mod regulatory_reporting_engine;
pub mod microfinance_group_ledger;
pub mod smart_legal_contract_engine;
pub mod ip_rights_registry;
pub mod arbitration_evidence_vault;
pub mod academic_credential_registry;
pub mod skill_passport;
pub mod music_rights_registry;
pub mod gaming_asset_marketplace;
pub mod esim_sim_registry;
pub mod iot_device_registry;
pub mod m2m_micropayment_channel;
pub mod mortgage_lien_manager;
pub mod stamp_duty_registration_oracle;
pub mod rental_agreement_engine;
pub mod esg_reporting_ledger;
pub mod biodiversity_credit_registry;

use crate::types::DappModuleSpec;

pub const MODULES: &[DappModuleSpec] = &[
    aid_disbursement::SPEC,
    bim_events::SPEC,
    carbon_mrv::SPEC,
    p2p_energy_market::SPEC,
    quality_recalls::SPEC,
    rec_registry::SPEC,
    patient_consent_manager::SPEC,
    health_record_anchor::SPEC,
    drug_serialization_ledger::SPEC,
    clinical_trial_registry::SPEC,
    vaccination_certificate_issuer::SPEC,
    cbdc_distribution_engine::SPEC,
    e_procurement_workflow::SPEC,
    welfare_scheme_disbursement::SPEC,
    court_filing_case_registry::SPEC,
    electoral_roll_verifier::SPEC,
    industrial_iot_sensor_oracle::SPEC,
    bill_of_materials_ledger::SPEC,
    hazardous_material_manifest::SPEC,
    recall_coordination_hub::SPEC,
    warehouse_receipt_manager::SPEC,
    insurance_policy_ledger::SPEC,
    reinsurance_treaty_ledger::SPEC,
    cap_table_manager::SPEC,
    regulatory_reporting_engine::SPEC,
    microfinance_group_ledger::SPEC,
    smart_legal_contract_engine::SPEC,
    ip_rights_registry::SPEC,
    arbitration_evidence_vault::SPEC,
    academic_credential_registry::SPEC,
    skill_passport::SPEC,
    music_rights_registry::SPEC,
    gaming_asset_marketplace::SPEC,
    esim_sim_registry::SPEC,
    iot_device_registry::SPEC,
    m2m_micropayment_channel::SPEC,
    mortgage_lien_manager::SPEC,
    stamp_duty_registration_oracle::SPEC,
    rental_agreement_engine::SPEC,
    esg_reporting_ledger::SPEC,
    biodiversity_credit_registry::SPEC,
];
