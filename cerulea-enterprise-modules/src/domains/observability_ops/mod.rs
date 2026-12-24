pub mod metrics_dashboards;
pub mod alerts_paging;
pub mod log_shipping;
pub mod backups_restore;
pub mod health_probes;
pub mod metrics_monitoring;
pub mod indexer_sink;

use crate::types::ChainModuleSpec;

pub const MODULES: &[ChainModuleSpec] = &[
    metrics_dashboards::SPEC,
    alerts_paging::SPEC,
    log_shipping::SPEC,
    backups_restore::SPEC,
    health_probes::SPEC,
    metrics_monitoring::SPEC,
    indexer_sink::SPEC,
];
