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
