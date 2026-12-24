pub mod handlers;
#[cfg(test)]
mod tests;

pub mod sendgrid_adapter;
pub mod ses_adapter;
pub mod twilio_adapter;
pub mod stripe_adapter;
pub mod razorpay_adapter;
pub mod transak_adapter;
pub mod ramp_adapter;
pub mod chainswitch_adapter;
pub mod chainlink_adapter;
pub mod ens_adapter;
pub mod discord_bot_adapter;
pub mod telegram_bot_adapter;
pub mod ipfs_pinning_adapter;
pub mod secrets_local_vault;
pub mod push_adapters;
pub mod webhooks_outbound;
pub mod webhooks_inbound;
pub mod feature_flags_ext;
pub mod i18n_ext;
pub mod scheduler;
pub mod job_queue;
pub mod developer_portal;
pub mod document_signing;
pub mod maps_geo;
pub mod dev_sandbox;
pub mod local_chain_devnet;
pub mod dev_wallet;
pub mod mock_oracle;
pub mod test_data_factory;
pub mod error_tracking;

use crate::types::DappModuleSpec;

pub const MODULES: &[DappModuleSpec] = &[
    sendgrid_adapter::SPEC,
    ses_adapter::SPEC,
    twilio_adapter::SPEC,
    stripe_adapter::SPEC,
    razorpay_adapter::SPEC,
    transak_adapter::SPEC,
    ramp_adapter::SPEC,
    chainswitch_adapter::SPEC,
    chainlink_adapter::SPEC,
    ens_adapter::SPEC,
    discord_bot_adapter::SPEC,
    telegram_bot_adapter::SPEC,
    ipfs_pinning_adapter::SPEC,
    secrets_local_vault::SPEC,
    push_adapters::SPEC,
    webhooks_outbound::SPEC,
    webhooks_inbound::SPEC,
    feature_flags_ext::SPEC,
    i18n_ext::SPEC,
    scheduler::SPEC,
    job_queue::SPEC,
    developer_portal::SPEC,
    document_signing::SPEC,
    maps_geo::SPEC,
    dev_sandbox::SPEC,
    local_chain_devnet::SPEC,
    dev_wallet::SPEC,
    mock_oracle::SPEC,
    test_data_factory::SPEC,
    error_tracking::SPEC,
];
