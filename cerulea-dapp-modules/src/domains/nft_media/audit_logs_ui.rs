use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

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
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by audit-logs-ui.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec![],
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

pub fn filter_audit_rows<'a>(rows: &'a [(u64, String, String)], filter: &AuditLogFilter) -> Vec<&'a (u64, String, String)> {
    rows.iter()
        .filter(|(_, actor, action)| {
            filter.actor.as_deref().map(|a| a == actor).unwrap_or(true)
                && filter.action.as_deref().map(|act| act == action).unwrap_or(true)
        })
        .take(if filter.limit == 0 { rows.len() } else { filter.limit })
        .collect()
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
    }

    #[test]
    fn filters_audit_rows_for_ui_table() {
        let rows = vec![(1, "alice".into(), "deploy".into()), (2, "bob".into(), "verify".into())];
        let filter = AuditLogFilter { actor: Some("alice".into()), action: None, limit: 10 };
        assert_eq!(filter_audit_rows(&rows, &filter).len(), 1);
    }
}
