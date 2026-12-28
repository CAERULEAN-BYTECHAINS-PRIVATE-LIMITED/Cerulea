use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "audit-logs-ui",
    title: "Audit Logs UI",
    raw_category: "UI Kits",
    domain: DappDomain::NftMedia,
    division: None,
    blurb: "Filterable audit trail viewer for admins.",
    depends_on: &["audit-logs"],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &[];

pub const ACTIONS: &[&str] = &[
    "record_entry",
    "query_page",
    "save_filter",
    "get_saved_filter",
    "count_by_action",
];

/// Builds the Blueprint fragment contributed by audit-logs-ui.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: ACTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

/// Query filter contract backing the admin Audit Logs UI viewer.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct AuditLogFilter {
    pub actor: Option<String>,
    pub action: Option<String>,
    pub limit: usize,
}

pub fn filter_audit_rows<'a>(
    rows: &'a [(u64, String, String)],
    filter: &AuditLogFilter,
) -> Vec<&'a (u64, String, String)> {
    rows.iter()
        .filter(|(_, actor, action)| {
            filter.actor.as_deref().map(|a| a == actor).unwrap_or(true)
                && filter.action.as_deref().map(|act| act == action).unwrap_or(true)
        })
        .take(if filter.limit == 0 { rows.len() } else { filter.limit })
        .collect()
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AuditViewRow {
    pub seq: u64,
    pub actor: String,
    pub action: String,
    pub resource: String,
    pub recorded_at: u64,
}

/// Stateful admin audit log viewer model supporting pagination, filtering, and saved views.
#[derive(Debug, Default)]
pub struct AuditLogsUiEngine {
    entries: Vec<AuditViewRow>,
    saved_filters: BTreeMap<String, AuditLogFilter>,
    next_seq: u64,
}

impl AuditLogsUiEngine {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn record_entry(
        &mut self,
        actor: &str,
        action: &str,
        resource: &str,
        now: u64,
    ) -> Result<AuditViewRow, ModuleError> {
        let actor = actor.trim();
        let action = action.trim();
        if actor.is_empty() || action.is_empty() {
            return Err(ModuleError::InvalidInput("Actor and action are required.".into()));
        }
        self.next_seq += 1;
        let row = AuditViewRow {
            seq: self.next_seq,
            actor: actor.to_string(),
            action: action.to_string(),
            resource: resource.trim().to_string(),
            recorded_at: now,
        };
        self.entries.push(row.clone());
        Ok(row)
    }

    pub fn query_page(&self, filter: &AuditLogFilter, offset: usize) -> Vec<&AuditViewRow> {
        let matched = self.entries.iter().filter(|row| {
            filter.actor.as_deref().map(|a| a == row.actor).unwrap_or(true)
                && filter.action.as_deref().map(|act| act == row.action).unwrap_or(true)
        });
        let skipped = matched.skip(offset);
        if filter.limit == 0 {
            skipped.collect()
        } else {
            skipped.take(filter.limit).collect()
        }
    }

    pub fn save_filter(&mut self, name: &str, filter: AuditLogFilter) -> Result<(), ModuleError> {
        let name = name.trim();
        if name.is_empty() {
            return Err(ModuleError::InvalidInput("Filter name is required.".into()));
        }
        self.saved_filters.insert(name.to_string(), filter);
        Ok(())
    }

    pub fn get_saved_filter(&self, name: &str) -> Option<&AuditLogFilter> {
        self.saved_filters.get(name)
    }

    pub fn count_by_action(&self) -> BTreeMap<String, usize> {
        let mut counts = BTreeMap::new();
        for row in &self.entries {
            *counts.entry(row.action.clone()).or_insert(0) += 1;
        }
        counts
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::NftMedia);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
        assert!(!frag.action_names.is_empty());
    }

    #[test]
    fn filters_audit_rows_for_ui_table() {
        let rows = vec![(1, "alice".into(), "deploy".into()), (2, "bob".into(), "verify".into())];
        let filter = AuditLogFilter { actor: Some("alice".into()), action: None, limit: 10 };
        assert_eq!(filter_audit_rows(&rows, &filter).len(), 1);
    }

    #[test]
    fn engine_paginates_filters_and_counts_actions() {
        let mut engine = AuditLogsUiEngine::new();
        engine.record_entry("alice", "deploy", "app-1", 10).unwrap();
        engine.record_entry("alice", "verify", "app-1", 11).unwrap();
        engine.record_entry("bob", "deploy", "app-2", 12).unwrap();
        let filter = AuditLogFilter { actor: Some("alice".into()), action: None, limit: 1 };
        engine.save_filter("alice_view", filter.clone()).unwrap();
        let page = engine.query_page(engine.get_saved_filter("alice_view").unwrap(), 1);
        assert_eq!(page.len(), 1);
        assert_eq!(page[0].action, "verify");
        assert_eq!(engine.count_by_action().get("deploy").copied(), Some(2));
    }
}
