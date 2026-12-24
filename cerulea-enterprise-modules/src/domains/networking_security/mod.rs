pub mod node_permissioning;
pub mod p2p_tls;
pub mod sentry_nodes;
pub mod nat_traversal;

use crate::types::ChainModuleSpec;

pub const MODULES: &[ChainModuleSpec] = &[
    node_permissioning::SPEC,
    p2p_tls::SPEC,
    sentry_nodes::SPEC,
    nat_traversal::SPEC,
];
