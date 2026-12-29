use std::collections::BTreeMap;
use std::fmt;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ChainModuleSpec {
    pub id: &'static str,
    pub title: &'static str,
    pub raw_category: &'static str,
    pub domain: &'static str,
    pub division: Option<&'static str>,
    pub blurb: &'static str,
    pub depends_on: &'static [&'static str],
    pub entity_preset_count: usize,
    pub has_param_schema: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BlueprintFragment {
    pub module_id: &'static str,
    pub domain: &'static str,
    pub collection_names: Vec<String>,
    pub params: BTreeMap<String, String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ClosureResult {
    pub ordered: Vec<String>,
    pub missing_ids: Vec<String>,
    pub cycles: Vec<Vec<String>>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum GovError {
    InvalidInput(String),
    Unauthorized(String),
    NotFound(String),
    AlreadyExists(String),
    Expired(String),
    QuorumNotMet { approvals: usize, required: usize },
    InsufficientBudget { available: u128, required: u128 },
}

impl fmt::Display for GovError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            GovError::InvalidInput(m) => write!(f, "Invalid input: {m}"),
            GovError::Unauthorized(m) => write!(f, "Unauthorized: {m}"),
            GovError::NotFound(m) => write!(f, "Not found: {m}"),
            GovError::AlreadyExists(m) => write!(f, "Already exists: {m}"),
            GovError::Expired(m) => write!(f, "Expired: {m}"),
            GovError::QuorumNotMet { approvals, required } => {
                write!(f, "Quorum not met: {approvals}/{required} approvals.")
            }
            GovError::InsufficientBudget { available, required } => {
                write!(f, "Insufficient budget: available {available}, required {required}.")
            }
        }
    }
}

impl std::error::Error for GovError {}

/// Marker stored in the local SQL database for fields whose authoritative value lives on-chain.
pub const ON_CHAIN_DB_MARKER: &str = "stored_on_chain";

/// Storage destination declared for a module entity field.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FieldStorage {
    Database,
    OnChain,
}

/// Canonical field metadata shared across all government module schemas.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct FieldSchema {
    pub name: &'static str,
    pub field_type: &'static str,
    pub storage: FieldStorage,
    pub required: bool,
    pub unique: bool,
    pub private: bool,
}

/// Generates a deterministic SQL DDL statement for a module table schema.
pub fn sql_ddl(table: &str, schema: &[FieldSchema]) -> String {
    let cols: Vec<String> = schema
        .iter()
        .map(|f| {
            let ty = match f.field_type {
                "integer" => "INTEGER",
                "boolean" => "BOOLEAN",
                _ => "TEXT",
            };
            let mut line = format!("  {} {}", f.name, ty);
            if f.name == "id" {
                line.push_str(" PRIMARY KEY");
            } else if f.required {
                line.push_str(" NOT NULL");
            }
            if f.storage == FieldStorage::OnChain {
                line.push_str(&format!(" DEFAULT '{}'", ON_CHAIN_DB_MARKER));
            }
            line
        })
        .collect();
    format!("CREATE TABLE IF NOT EXISTS {} (\n{}\n);", table, cols.join(",\n"))
}

/// Splits a record into on-chain values and local SQL DB values (`stored_on_chain` marker only for on-chain fields).
pub fn route_storage(
    schema: &[FieldSchema],
    values: &BTreeMap<String, String>,
) -> (BTreeMap<String, String>, BTreeMap<String, String>) {
    let mut on_chain = BTreeMap::new();
    let mut local_db = BTreeMap::new();
    for f in schema {
        if let Some(v) = values.get(f.name) {
            if f.storage == FieldStorage::OnChain {
                on_chain.insert(f.name.to_string(), v.clone());
                local_db.insert(f.name.to_string(), ON_CHAIN_DB_MARKER.to_string());
            } else {
                local_db.insert(f.name.to_string(), v.clone());
            }
        }
    }
    (on_chain, local_db)
}
