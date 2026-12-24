pub mod handlers;
#[cfg(test)]
mod tests;

pub mod logic_editor;
pub mod onchain_data;
pub mod oracles;
pub mod event_bus;
pub mod subgraph_indexer;
pub mod search_fulltext;
pub mod cache;
pub mod search_index;
pub mod asset_storage;
pub mod ipfs;
pub mod vrf_randomness;

use crate::types::DappModuleSpec;

pub const MODULES: &[DappModuleSpec] = &[
    logic_editor::SPEC,
    onchain_data::SPEC,
    oracles::SPEC,
    event_bus::SPEC,
    subgraph_indexer::SPEC,
    search_fulltext::SPEC,
    cache::SPEC,
    search_index::SPEC,
    asset_storage::SPEC,
    ipfs::SPEC,
    vrf_randomness::SPEC,
];
