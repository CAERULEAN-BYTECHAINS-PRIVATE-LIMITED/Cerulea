pub mod handlers;
#[cfg(test)]
mod tests;

pub mod aml_screening;
pub mod fraud_rules;
pub mod rate_limit;
pub mod audit_logs;
pub mod terms_consent;
pub mod analytics;
pub mod audit_export;
pub mod kyc_providers;
pub mod fraud_risk;
pub mod content_moderation;
pub mod credential_issuer;
pub mod e_voting_core;
pub mod onchain_alerts;
pub mod pki_ct_ledger;

use crate::types::DappModuleSpec;

pub const MODULES: &[DappModuleSpec] = &[
    aml_screening::SPEC,
    fraud_rules::SPEC,
    rate_limit::SPEC,
    audit_logs::SPEC,
    terms_consent::SPEC,
    analytics::SPEC,
    audit_export::SPEC,
    kyc_providers::SPEC,
    fraud_risk::SPEC,
    content_moderation::SPEC,
    credential_issuer::SPEC,
    e_voting_core::SPEC,
    onchain_alerts::SPEC,
    pki_ct_ledger::SPEC,
];
