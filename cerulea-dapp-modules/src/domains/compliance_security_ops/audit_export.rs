use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "audit-export",
    title: "Audit Evidence Export",
    raw_category: "analytics-obs",
    domain: DappDomain::ComplianceSecurityOps,
    division: None,
    blurb: "Export logs and reports for audits.",
    depends_on: &["audit-logs"],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by audit-export.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec![],
        params,
    }
}

use crate::types::ModuleError;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ExportBundle {
    pub record_count: usize,
    pub format: String,
    pub payload: String,
}

/// Formats audit rows into deterministic CSV or JSONL evidence bundles.
pub fn export_evidence(rows: &[(u64, &str, &str)], format: &str) -> Result<ExportBundle, ModuleError> {
    let fmt = format.trim().to_lowercase();
    let payload = match fmt.as_str() {
        "csv" => {
            let mut out = String::from("seq,actor,action\n");
            for (seq, actor, action) in rows {
                out.push_str(&format!("{seq},{actor},{action}\n"));
            }
            out
        }
        "jsonl" => {
            let mut out = String::new();
            for (seq, actor, action) in rows {
                out.push_str(&format!("{{\"seq\":{seq},\"actor\":\"{actor}\",\"action\":\"{action}\"}}\n"));
            }
            out
        }
        _ => return Err(ModuleError::InvalidInput("Format must be 'csv' or 'jsonl'.".into())),
    };
    Ok(ExportBundle { record_count: rows.len(), format: fmt, payload })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::ComplianceSecurityOps);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn exports_csv_and_jsonl_evidence_bundles() {
        let rows = [(1, "alice", "deploy"), (2, "bob", "verify")];
        let csv = export_evidence(&rows, "csv").unwrap();
        assert_eq!(csv.record_count, 2);
        assert!(csv.payload.starts_with("seq,actor,action\n"));
        let jsonl = export_evidence(&rows, "jsonl").unwrap();
        assert!(jsonl.payload.contains("\"action\":\"verify\""));
        assert!(export_evidence(&rows, "xml").is_err());
    }
}
