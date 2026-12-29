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
pub enum EnterpriseError {
    InvalidInput(String),
    Unauthorized(String),
    NotFound(String),
    AlreadyExists(String),
    Frozen(String),
    Restricted(String),
    Expired(String),
    WindowClosed(String),
    InsufficientFunds { available: i128, required: i128 },
    ImbalancedJournal { debits: u128, credits: u128 },
    Overflow(String),
}

impl fmt::Display for EnterpriseError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            EnterpriseError::InvalidInput(m) => write!(f, "Invalid input: {m}"),
            EnterpriseError::Unauthorized(m) => write!(f, "Unauthorized: {m}"),
            EnterpriseError::NotFound(m) => write!(f, "Not found: {m}"),
            EnterpriseError::AlreadyExists(m) => write!(f, "Already exists: {m}"),
            EnterpriseError::Frozen(m) => write!(f, "Account or asset is frozen: {m}"),
            EnterpriseError::Restricted(m) => write!(f, "Operation restricted: {m}"),
            EnterpriseError::Expired(m) => write!(f, "Expired: {m}"),
            EnterpriseError::WindowClosed(m) => write!(f, "Settlement window closed: {m}"),
            EnterpriseError::InsufficientFunds { available, required } => {
                write!(f, "Insufficient funds: available {available}, required {required}.")
            }
            EnterpriseError::ImbalancedJournal { debits, credits } => {
                write!(f, "Imbalanced journal: debits {debits} != credits {credits}.")
            }
            EnterpriseError::Overflow(m) => write!(f, "Arithmetic overflow: {m}"),
        }
    }
}

impl std::error::Error for EnterpriseError {}

/// Marker stored in the local SQL database for fields whose authoritative value lives on-chain.
pub const ON_CHAIN_DB_MARKER: &str = "stored_on_chain";

/// Storage destination declared for a module entity field.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FieldStorage {
    Database,
    OnChain,
}

/// Canonical field metadata shared across all enterprise module schemas.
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
