pub mod handlers;
#[cfg(test)]
mod tests;

pub mod nft_mint;
pub mod nft_metadata_pipeline;
pub mod nft_reveal_randomization;
pub mod nft_rarity_engine;
pub mod nft_rentals_delegation;
pub mod dynamic_nft;
pub mod multichain_nft_sync;
pub mod royalties;
pub mod cms_pages;
pub mod theme_branding;
pub mod i18n;
pub mod media_library;
pub mod media_transcode;
pub mod cms_pages_ext;
pub mod seo_manager;
pub mod notifications_center_ui;
pub mod staking_dashboard_ui;
pub mod explorer_widgets;
pub mod audit_logs_ui;

use crate::types::DappModuleSpec;

pub const MODULES: &[DappModuleSpec] = &[
    nft_mint::SPEC,
    nft_metadata_pipeline::SPEC,
    nft_reveal_randomization::SPEC,
    nft_rarity_engine::SPEC,
    nft_rentals_delegation::SPEC,
    dynamic_nft::SPEC,
    multichain_nft_sync::SPEC,
    royalties::SPEC,
    cms_pages::SPEC,
    theme_branding::SPEC,
    i18n::SPEC,
    media_library::SPEC,
    media_transcode::SPEC,
    cms_pages_ext::SPEC,
    seo_manager::SPEC,
    notifications_center_ui::SPEC,
    staking_dashboard_ui::SPEC,
    explorer_widgets::SPEC,
    audit_logs_ui::SPEC,
];
