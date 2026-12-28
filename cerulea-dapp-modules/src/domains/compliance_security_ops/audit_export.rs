use std::collections::BTreeMap;

use crate::crypto::sha256_hex;
use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};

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
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &[];

pub const ACTIONS: &[&str] = &[
    "create_export",
    "append_row",
    "finalize_export",
    "verify_export",
    "get_export",
    "list_exports",
];

/// Builds the Blueprint fragment contributed by audit-export.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: ACTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ExportFormat {
    Csv,
    Jsonl,
}

impl ExportFormat {
    pub fn parse(raw: &str) -> Result<Self, ModuleError> {
        match raw.trim().to_ascii_lowercase().as_str() {
            "csv" => Ok(Self::Csv),
            "jsonl" => Ok(Self::Jsonl),
            other => Err(ModuleError::InvalidInput(format!(
                "Unsupported export format '{other}'; expected 'csv' or 'jsonl'."
            ))),
        }
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Csv => "csv",
            Self::Jsonl => "jsonl",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ExportStatus {
    Open,
    Finalized,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AuditRow {
    pub seq: u64,
    pub actor: String,
    pub action: String,
    pub resource: String,
    pub timestamp: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ExportBundle {
    pub record_count: usize,
    pub format: String,
    pub payload: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ExportJob {
    pub id: String,
    pub owner_id: String,
    pub format: ExportFormat,
    pub status: ExportStatus,
    pub rows: Vec<AuditRow>,
    pub payload: String,
    pub evidence_hash: Option<String>,
    pub created_at: u64,
    pub updated_at: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ExportEvent {
    pub id: u64,
    pub record_id: String,
    pub actor_id: String,
    pub action: String,
    pub details: String,
    pub recorded_at: u64,
}

fn escape_csv(value: &str) -> String {
    if value.contains([',', '"', '\n', '\r']) {
        format!("\"{}\"", value.replace('"', "\"\""))
    } else {
        value.to_string()
    }
}

fn escape_json(value: &str) -> String {
    let mut out = String::with_capacity(value.len());
    for ch in value.chars() {
        match ch {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c => out.push(c),
        }
    }
    out
}

/// Formats audit rows into deterministic CSV or JSONL evidence bundles.
pub fn export_evidence(rows: &[(u64, &str, &str)], format: &str) -> Result<ExportBundle, ModuleError> {
    let fmt = ExportFormat::parse(format)?;
    let payload = match fmt {
        ExportFormat::Csv => {
            let mut out = String::from("seq,actor,action\n");
            for (seq, actor, action) in rows {
                out.push_str(&format!("{seq},{},{}\n", escape_csv(actor), escape_csv(action)));
            }
            out
        }
        ExportFormat::Jsonl => {
            let mut out = String::new();
            for (seq, actor, action) in rows {
                out.push_str(&format!(
                    "{{\"seq\":{seq},\"actor\":\"{}\",\"action\":\"{}\"}}\n",
                    escape_json(actor),
                    escape_json(action)
                ));
            }
            out
        }
    };
    Ok(ExportBundle {
        record_count: rows.len(),
        format: fmt.as_str().to_string(),
        payload,
    })
}

/// Stateful audit evidence export engine with SHA-256 sealing and tamper verification.
#[derive(Debug, Default)]
pub struct AuditExportEngine {
    exports: BTreeMap<String, ExportJob>,
    events: Vec<ExportEvent>,
    next_event_id: u64,
}

impl AuditExportEngine {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn create_export(
        &mut self,
        id: &str,
        owner_id: &str,
        format: &str,
        now: u64,
    ) -> Result<ExportJob, ModuleError> {
        let id = id.trim();
        let owner_id = owner_id.trim();
        if id.is_empty() || owner_id.is_empty() {
            return Err(ModuleError::InvalidInput("Export id and owner_id are required.".into()));
        }
        if self.exports.contains_key(id) {
            return Err(ModuleError::AlreadyExists(format!("Export '{id}' already exists.")));
        }
        let fmt = ExportFormat::parse(format)?;
        let job = ExportJob {
            id: id.to_string(),
            owner_id: owner_id.to_string(),
            format: fmt,
            status: ExportStatus::Open,
            rows: Vec::new(),
            payload: String::new(),
            evidence_hash: None,
            created_at: now,
            updated_at: now,
        };
        self.exports.insert(job.id.clone(), job.clone());
        self.record_event(id, owner_id, "created", fmt.as_str(), now);
        Ok(job)
    }

    pub fn append_row(
        &mut self,
        export_id: &str,
        actor: &str,
        action: &str,
        resource: &str,
        now: u64,
    ) -> Result<AuditRow, ModuleError> {
        let actor = actor.trim();
        let action = action.trim();
        if actor.is_empty() || action.is_empty() {
            return Err(ModuleError::InvalidInput("Audit row actor and action are required.".into()));
        }
        let job = self
            .exports
            .get_mut(export_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Export '{export_id}' not found.")))?;
        if job.status == ExportStatus::Finalized {
            return Err(ModuleError::InvalidInput("Cannot append rows to a finalized export.".into()));
        }
        let seq = (job.rows.len() as u64) + 1;
        let row = AuditRow {
            seq,
            actor: actor.to_string(),
            action: action.to_string(),
            resource: resource.trim().to_string(),
            timestamp: now,
        };
        job.rows.push(row.clone());
        job.updated_at = now;
        self.record_event(export_id, actor, "row_appended", &format!("seq={seq}"), now);
        Ok(row)
    }

    pub fn finalize_export(
        &mut self,
        export_id: &str,
        actor_id: &str,
        now: u64,
    ) -> Result<ExportJob, ModuleError> {
        let job = self
            .exports
            .get_mut(export_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Export '{export_id}' not found.")))?;
        if job.status == ExportStatus::Finalized {
            return Err(ModuleError::InvalidInput("Export is already finalized.".into()));
        }
        let payload = match job.format {
            ExportFormat::Csv => {
                let mut out = String::from("seq,actor,action,resource,timestamp\n");
                for r in &job.rows {
                    out.push_str(&format!(
                        "{},{},{},{},{}\n",
                        r.seq,
                        escape_csv(&r.actor),
                        escape_csv(&r.action),
                        escape_csv(&r.resource),
                        r.timestamp
                    ));
                }
                out
            }
            ExportFormat::Jsonl => {
                let mut out = String::new();
                for r in &job.rows {
                    out.push_str(&format!(
                        "{{\"seq\":{},\"actor\":\"{}\",\"action\":\"{}\",\"resource\":\"{}\",\"timestamp\":{}}}\n",
                        r.seq,
                        escape_json(&r.actor),
                        escape_json(&r.action),
                        escape_json(&r.resource),
                        r.timestamp
                    ));
                }
                out
            }
        };
        let digest = sha256_hex(payload.as_bytes());
        job.payload = payload;
        job.evidence_hash = Some(digest.clone());
        job.status = ExportStatus::Finalized;
        job.updated_at = now;
        let snapshot = job.clone();
        self.record_event(export_id, actor_id, "finalized", &digest, now);
        Ok(snapshot)
    }

    pub fn verify_export(&self, export_id: &str, expected_hash: &str) -> Result<bool, ModuleError> {
        let job = self
            .exports
            .get(export_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Export '{export_id}' not found.")))?;
        if job.status != ExportStatus::Finalized {
            return Err(ModuleError::InvalidInput("Export must be finalized before verification.".into()));
        }
        let computed = sha256_hex(job.payload.as_bytes());
        Ok(job.evidence_hash.as_deref() == Some(computed.as_str())
            && computed.eq_ignore_ascii_case(expected_hash.trim()))
    }

    pub fn get_export(&self, export_id: &str) -> Option<&ExportJob> {
        self.exports.get(export_id)
    }

    pub fn list_exports(&self) -> Vec<&ExportJob> {
        self.exports.values().collect()
    }

    pub fn events_for(&self, export_id: &str) -> Vec<&ExportEvent> {
        self.events.iter().filter(|e| e.record_id == export_id).collect()
    }

    fn record_event(&mut self, record_id: &str, actor_id: &str, action: &str, details: &str, now: u64) {
        self.next_event_id += 1;
        self.events.push(ExportEvent {
            id: self.next_event_id,
            record_id: record_id.to_string(),
            actor_id: actor_id.to_string(),
            action: action.to_string(),
            details: details.to_string(),
            recorded_at: now,
        });
    }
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
        assert!(!frag.action_names.is_empty());
    }

    #[test]
    fn exports_csv_and_jsonl_evidence_bundles() {
        let rows = [(1, "alice", "deploy"), (2, "bob,jr", "verify")];
        let csv = export_evidence(&rows, "csv").unwrap();
        assert_eq!(csv.record_count, 2);
        assert!(csv.payload.starts_with("seq,actor,action\n"));
        assert!(csv.payload.contains("\"bob,jr\""));
        let jsonl = export_evidence(&rows, "jsonl").unwrap();
        assert!(jsonl.payload.contains("\"action\":\"verify\""));
        assert!(export_evidence(&rows, "xml").is_err());
    }

    #[test]
    fn engine_seals_verifies_and_blocks_post_finalize_writes() {
        let mut engine = AuditExportEngine::new();
        engine.create_export("exp-1", "auditor-1", "jsonl", 100).unwrap();
        assert!(engine.create_export("exp-1", "auditor-1", "csv", 101).is_err());
        engine.append_row("exp-1", "alice", "transfer", "erc20:1", 102).unwrap();
        engine.append_row("exp-1", "bob", "approve", "erc20:1", 103).unwrap();
        let sealed = engine.finalize_export("exp-1", "auditor-1", 104).unwrap();
        let hash = sealed.evidence_hash.unwrap();
        assert!(engine.verify_export("exp-1", &hash).unwrap());
        assert!(!engine.verify_export("exp-1", "deadbeef").unwrap());
        assert!(engine.append_row("exp-1", "eve", "tamper", "x", 105).is_err());
        assert_eq!(engine.events_for("exp-1").len(), 4);
    }
}
