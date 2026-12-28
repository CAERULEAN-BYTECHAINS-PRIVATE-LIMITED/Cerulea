use std::collections::{BTreeMap, BTreeSet};

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::require_non_empty;

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "emails",
    title: "Transactional Emails",
    raw_category: "comms-engagement",
    domain: DappDomain::CommsEngagement,
    division: None,
    blurb: "Receipts, alerts, and passwordless codes.",
    depends_on: &[],
    entity_preset_count: 1,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &["Email"];

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum EmailStatus {
    Queued,
    Sent,
    Bounced,
    Suppressed,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct EmailMessage {
    pub id: u64,
    pub idempotency_key: String,
    pub to: String,
    pub template: String,
    pub variables: BTreeMap<String, String>,
    pub status: EmailStatus,
    pub attempts: u8,
}

fn validate_email(addr: &str) -> Result<(), ModuleError> {
    let trimmed = addr.trim();
    let Some((local, domain)) = trimmed.split_once('@') else {
        return Err(ModuleError::InvalidInput("Email must contain '@'.".into()));
    };
    if local.is_empty() || domain.is_empty() || !domain.contains('.') {
        return Err(ModuleError::InvalidInput("Invalid email address format.".into()));
    }
    Ok(())
}

/// Production-grade Transactional Email queue with template registry,
/// email validation, idempotency deduplication, suppression list,
/// retry cap, and delivery/bounce tracking.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TransactionalEmailEngine {
    next_id: u64,
    max_attempts: u8,
    templates: BTreeSet<String>,
    suppressions: BTreeSet<String>,
    by_idempotency: BTreeMap<String, u64>,
    messages: BTreeMap<u64, EmailMessage>,
}

impl TransactionalEmailEngine {
    pub fn new(max_attempts: u8) -> Result<Self, ModuleError> {
        if max_attempts == 0 { return Err(ModuleError::InvalidInput("max_attempts must be > 0.".into())); }
        Ok(Self {
            next_id: 1,
            max_attempts,
            templates: BTreeSet::new(),
            suppressions: BTreeSet::new(),
            by_idempotency: BTreeMap::new(),
            messages: BTreeMap::new(),
        })
    }

    pub fn register_template(&mut self, template: &str) -> Result<(), ModuleError> {
        require_non_empty(template, "template")?;
        self.templates.insert(template.to_string());
        Ok(())
    }

    pub fn suppress(&mut self, address: &str) -> Result<(), ModuleError> {
        validate_email(address)?;
        self.suppressions.insert(address.trim().to_lowercase());
        Ok(())
    }

    pub fn enqueue(
        &mut self,
        idempotency_key: &str,
        to: &str,
        template: &str,
        variables: BTreeMap<String, String>,
    ) -> Result<u64, ModuleError> {
        require_non_empty(idempotency_key, "idempotency_key")?;
        validate_email(to)?;
        if !self.templates.contains(template) {
            return Err(ModuleError::NotFound(format!("Template '{template}' not registered.")));
        }
        if let Some(&existing) = self.by_idempotency.get(idempotency_key) {
            return Ok(existing);
        }
        let norm_to = to.trim().to_lowercase();
        let status = if self.suppressions.contains(&norm_to) {
            EmailStatus::Suppressed
        } else {
            EmailStatus::Queued
        };
        let id = self.next_id;
        self.next_id += 1;
        self.by_idempotency.insert(idempotency_key.to_string(), id);
        self.messages.insert(id, EmailMessage {
            id,
            idempotency_key: idempotency_key.to_string(),
            to: norm_to,
            template: template.to_string(),
            variables,
            status,
            attempts: 0,
        });
        Ok(id)
    }

    pub fn mark_sent(&mut self, id: u64) -> Result<(), ModuleError> {
        let msg = self.messages.get_mut(&id).ok_or_else(|| ModuleError::NotFound("Email not found.".into()))?;
        if msg.status != EmailStatus::Queued {
            return Err(ModuleError::InvalidInput("Only queued emails can be marked sent.".into()));
        }
        msg.attempts += 1;
        msg.status = EmailStatus::Sent;
        Ok(())
    }

    pub fn record_bounce(&mut self, id: u64, permanent: bool) -> Result<(), ModuleError> {
        let addr = {
            let msg = self.messages.get_mut(&id).ok_or_else(|| ModuleError::NotFound("Email not found.".into()))?;
            msg.attempts += 1;
            if permanent || msg.attempts >= self.max_attempts {
                msg.status = EmailStatus::Bounced;
            }
            msg.to.clone()
        };
        if permanent {
            self.suppressions.insert(addr);
        }
        Ok(())
    }

    pub fn get(&self, id: u64) -> Option<&EmailMessage> { self.messages.get(&id) }
}

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec!["register_template".into(), "enqueue".into(), "mark_sent".into(), "record_bounce".into(), "suppress".into()],
        params,
    }
}

pub use crate::types::{FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER, route_storage, sql_ddl};

pub const EMAILS_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: true, private: false },
    FieldSchema { name: "to", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "subject", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "html", field_type: "text", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "status", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "provider", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "providerMsgId", field_type: "string", storage: FieldStorage::Database, required: false, unique: false, private: false },
    FieldSchema { name: "createdAt", field_type: "datetime", storage: FieldStorage::Database, required: true, unique: false, private: false },
];

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.action_names.len(), 5);
    }

    #[test]
    fn deduplicates_validates_suppresses_and_handles_bounces() {
        let mut engine = TransactionalEmailEngine::new(2).unwrap();
        engine.register_template("receipt").unwrap();
        assert!(engine.enqueue("k1", "bad-email", "receipt", BTreeMap::new()).is_err());

        let id1 = engine.enqueue("k1", "alice@example.com", "receipt", BTreeMap::new()).unwrap();
        let id1_dup = engine.enqueue("k1", "alice@example.com", "receipt", BTreeMap::new()).unwrap();
        assert_eq!(id1, id1_dup);
        engine.mark_sent(id1).unwrap();
        assert_eq!(engine.get(id1).unwrap().status, EmailStatus::Sent);

        let id2 = engine.enqueue("k2", "bounce@example.com", "receipt", BTreeMap::new()).unwrap();
        engine.record_bounce(id2, true).unwrap();
        assert_eq!(engine.get(id2).unwrap().status, EmailStatus::Bounced);

        let id3 = engine.enqueue("k3", "bounce@example.com", "receipt", BTreeMap::new()).unwrap();
        assert_eq!(engine.get(id3).unwrap().status, EmailStatus::Suppressed);
    }

    #[test]
    fn routes_storage_and_generates_sql_ddl() {
        let mut row = BTreeMap::new();
        row.insert("id".into(), "rec-1".into());
        row.insert("to".into(), "onchain-val".into());
        row.insert("subject".into(), "db-val".into());
        let (on_chain, local_db) = route_storage(EMAILS_SCHEMA, &row);
        assert_eq!(on_chain.get("to").map(String::as_str), Some("onchain-val"));
        assert_eq!(local_db.get("to").map(String::as_str), Some(ON_CHAIN_DB_MARKER));
        assert!(sql_ddl("emails", EMAILS_SCHEMA).contains("DEFAULT 'stored_on_chain'"));
        assert!(!on_chain.contains_key("subject"));
        assert_eq!(local_db.get("subject").map(String::as_str), Some("db-val"));
    }
}
