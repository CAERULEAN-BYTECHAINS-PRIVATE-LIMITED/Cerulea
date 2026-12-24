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
