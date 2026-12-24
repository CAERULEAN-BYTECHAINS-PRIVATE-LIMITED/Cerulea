pub mod handlers;
#[cfg(test)]
mod tests;

pub mod wallet_auth;
pub mod session_keys;
pub mod social_login;
pub mod profiles;
pub mod rbac;
pub mod org_accounts;
pub mod device_trust;
pub mod kyc;
pub mod zk_credentials_kit;
pub mod private_payments_shielded;
pub mod zk_proof_verifier;
pub mod paymaster;

use crate::types::DappModuleSpec;

pub const MODULES: &[DappModuleSpec] = &[
    wallet_auth::SPEC,
    session_keys::SPEC,
    social_login::SPEC,
    profiles::SPEC,
    rbac::SPEC,
    org_accounts::SPEC,
    device_trust::SPEC,
    kyc::SPEC,
    zk_credentials_kit::SPEC,
    private_payments_shielded::SPEC,
    zk_proof_verifier::SPEC,
    paymaster::SPEC,
];
