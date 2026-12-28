use std::collections::BTreeMap;
use std::fmt;

/// Logical domain grouping for the 191 dApp Studio catalogue modules.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum DappDomain {
    IdentityAccess,
    WalletsPayments,
    TokensAssets,
    NftMedia,
    DefiFinance,
    GovernanceTreasury,
    DataLogicStorage,
    CommsEngagement,
    ComplianceSecurityOps,
    AdaptersDevex,
    SectorDapps,
}

impl DappDomain {
    pub const ALL: [DappDomain; 11] = [
        DappDomain::IdentityAccess,
        DappDomain::WalletsPayments,
        DappDomain::TokensAssets,
        DappDomain::NftMedia,
        DappDomain::DefiFinance,
        DappDomain::GovernanceTreasury,
        DappDomain::DataLogicStorage,
        DappDomain::CommsEngagement,
        DappDomain::ComplianceSecurityOps,
        DappDomain::AdaptersDevex,
        DappDomain::SectorDapps,
    ];

    pub fn as_str(&self) -> &'static str {
        match self {
            DappDomain::IdentityAccess => "identity-access",
            DappDomain::WalletsPayments => "wallets-payments",
            DappDomain::TokensAssets => "tokens-assets",
            DappDomain::NftMedia => "nft-media",
            DappDomain::DefiFinance => "defi-finance",
            DappDomain::GovernanceTreasury => "governance-treasury",
            DappDomain::DataLogicStorage => "data-logic-storage",
            DappDomain::CommsEngagement => "comms-engagement",
            DappDomain::ComplianceSecurityOps => "compliance-security-ops",
            DappDomain::AdaptersDevex => "adapters-devex",
            DappDomain::SectorDapps => "sector-dapps",
        }
    }
}

impl fmt::Display for DappDomain {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.as_str())
    }
}

/// Static specification of one dApp module from the Cerulea catalogue.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DappModuleSpec {
    pub id: &'static str,
    pub title: &'static str,
    pub raw_category: &'static str,
    pub domain: DappDomain,
    pub division: Option<&'static str>,
    pub blurb: &'static str,
    pub depends_on: &'static [&'static str],
    pub entity_preset_count: usize,
    pub has_param_schema: bool,
    pub has_rust_handler: bool,
}

/// Blueprint fragment emitted by a dApp module for compilation.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BlueprintFragment {
    pub module_id: &'static str,
    pub domain: DappDomain,
    pub collection_names: Vec<String>,
    pub action_names: Vec<String>,
    pub params: BTreeMap<String, String>,
}

/// Errors returned by the registry, dependency resolver, and domain engines.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ModuleError {
    UnknownModule(String),
    MissingDependency { module_id: String, dependency: String },
    DependencyCycle(Vec<String>),
    InvalidInput(String),
    InsufficientBalance { available: u128, required: u128 },
    AlreadyExists(String),
    NotFound(String),
    Unauthorized(String),
    Expired(String),
    LimitExceeded { current: u128, limit: u128 },
    DuplicateVote,
}

impl fmt::Display for ModuleError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            ModuleError::UnknownModule(id) => write!(f, "Unknown module '{id}'."),
            ModuleError::MissingDependency { module_id, dependency } => {
                write!(f, "Module '{module_id}' requires missing dependency '{dependency}'.")
            }
            ModuleError::DependencyCycle(cycle) => {
                write!(f, "Dependency cycle detected: {}.", cycle.join(" -> "))
            }
            ModuleError::InvalidInput(msg) => write!(f, "Invalid input: {msg}"),
            ModuleError::InsufficientBalance { available, required } => {
                write!(f, "Insufficient balance: available {available}, required {required}.")
            }
            ModuleError::AlreadyExists(msg) => write!(f, "Already exists: {msg}"),
            ModuleError::NotFound(msg) => write!(f, "Not found: {msg}"),
            ModuleError::Unauthorized(msg) => write!(f, "Unauthorized: {msg}"),
            ModuleError::Expired(msg) => write!(f, "Expired: {msg}"),
            ModuleError::LimitExceeded { current, limit } => {
                write!(f, "Limit exceeded: {current} > {limit}.")
            }
            ModuleError::DuplicateVote => write!(f, "Duplicate vote rejected."),
        }
    }
}

impl std::error::Error for ModuleError {}

/// Result of resolving dependencies for one or more requested dApp modules.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ClosureResult {
    pub requested: Vec<String>,
    pub ordered: Vec<String>,
    pub added_dependencies: Vec<String>,
    pub missing_ids: Vec<String>,
    pub cycles: Vec<Vec<String>>,
}

/// Real per-domain count summary derived directly from the module specs.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DomainSummary {
    pub domain: DappDomain,
    pub total: usize,
    pub with_rust_handler: usize,
    pub with_entity_presets: usize,
    pub with_param_schema: usize,
}

/// Real crate-wide summary across all 11 domains.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CrateSummary {
    pub total_modules: usize,
    pub total_with_rust_handler: usize,
    pub total_with_entity_presets: usize,
    pub total_with_param_schema: usize,
    pub domains: Vec<DomainSummary>,
}

/// Marker stored in the local SQL database for fields whose authoritative value lives on-chain.
pub const ON_CHAIN_DB_MARKER: &str = "stored_on_chain";

/// Storage destination declared for a module entity field.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FieldStorage {
    Database,
    OnChain,
}

/// Canonical field metadata shared across all dApp module schemas.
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
