pub mod itam_asset_inventory;

use crate::types::ChainModuleSpec;

pub const MODULES: &[ChainModuleSpec] = &[
    itam_asset_inventory::SPEC,
];
