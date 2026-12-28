use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "quadratic-funding",
    title: "Quadratic Funding",
    raw_category: "Funding & Grants",
    domain: DappDomain::GovernanceTreasury,
    division: None,
    blurb: "Crowd-matching rounds with sybil resistance hooks.",
    depends_on: &["treasury"],
    entity_preset_count: 1,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &["Quadratic Funding"];

pub const ACTIONS: &[&str] = &[
    "create_round",
    "register_project",
    "contribute",
    "finalize_round",
    "get_round",
];

/// Builds the Blueprint fragment contributed by quadratic-funding.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: ACTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

/// Deterministic integer square root (`floor(sqrt(n))`).
fn isqrt(n: u128) -> u128 {
    if n < 2 {
        return n;
    }
    let mut x = n;
    let mut y = (x + 1) / 2;
    while y < x {
        x = y;
        y = (x + n / x) / 2;
    }
    x
}

/// Computes deterministic integer quadratic funding matching shares proportional to `(sum(floor(sqrt(c_i * 10^6))))^2`.
pub fn allocate_matching_pool(contributions: &BTreeMap<String, Vec<u128>>, matching_pool: u128) -> BTreeMap<String, u128> {
    const SCALE: u128 = 1_000_000;
    let mut scores: BTreeMap<String, u128> = BTreeMap::new();
    let mut total_score: u128 = 0;
    for (proj, list) in contributions {
        let sqrt_sum: u128 = list
            .iter()
            .map(|&c| isqrt(c.saturating_mul(SCALE)))
            .fold(0u128, u128::saturating_add);
        let score = sqrt_sum.saturating_mul(sqrt_sum);
        scores.insert(proj.clone(), score);
        total_score = total_score.saturating_add(score);
    }
    if total_score == 0 || matching_pool == 0 {
        return BTreeMap::new();
    }
    scores
        .into_iter()
        .map(|(proj, score)| (proj, matching_pool.saturating_mul(score) / total_score))
        .collect()
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RoundStatus {
    Open,
    Finalized,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct QfRound {
    pub id: String,
    pub matching_pool: u128,
    pub status: RoundStatus,
    pub projects: Vec<String>,
    pub contributions: BTreeMap<String, Vec<u128>>,
    pub allocations: BTreeMap<String, u128>,
    pub created_at: u64,
    pub finalized_at: Option<u64>,
}

/// Stateful quadratic funding round manager with deterministic integer matching math.
#[derive(Debug, Default)]
pub struct QuadraticFundingEngine {
    rounds: BTreeMap<String, QfRound>,
}

impl QuadraticFundingEngine {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn create_round(&mut self, id: &str, matching_pool: u128, now: u64) -> Result<QfRound, ModuleError> {
        let id = id.trim();
        if id.is_empty() || matching_pool == 0 {
            return Err(ModuleError::InvalidInput("Round id and positive matching pool are required.".into()));
        }
        if self.rounds.contains_key(id) {
            return Err(ModuleError::AlreadyExists(format!("Round '{id}' already exists.")));
        }
        let round = QfRound {
            id: id.to_string(),
            matching_pool,
            status: RoundStatus::Open,
            projects: Vec::new(),
            contributions: BTreeMap::new(),
            allocations: BTreeMap::new(),
            created_at: now,
            finalized_at: None,
        };
        self.rounds.insert(round.id.clone(), round.clone());
        Ok(round)
    }

    pub fn register_project(&mut self, round_id: &str, project_id: &str) -> Result<(), ModuleError> {
        let project_id = project_id.trim();
        if project_id.is_empty() {
            return Err(ModuleError::InvalidInput("Project id is required.".into()));
        }
        let round = self
            .rounds
            .get_mut(round_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Round '{round_id}' not found.")))?;
        if round.status != RoundStatus::Open {
            return Err(ModuleError::InvalidInput("Round is closed for registration.".into()));
        }
        if round.contributions.contains_key(project_id) {
            return Err(ModuleError::AlreadyExists(format!("Project '{project_id}' already registered.")));
        }
        round.projects.push(project_id.to_string());
        round.contributions.insert(project_id.to_string(), Vec::new());
        Ok(())
    }

    pub fn contribute(
        &mut self,
        round_id: &str,
        project_id: &str,
        amount: u128,
    ) -> Result<(), ModuleError> {
        if amount == 0 {
            return Err(ModuleError::InvalidInput("Contribution amount must be positive.".into()));
        }
        let round = self
            .rounds
            .get_mut(round_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Round '{round_id}' not found.")))?;
        if round.status != RoundStatus::Open {
            return Err(ModuleError::InvalidInput("Round is closed for contributions.".into()));
        }
        let list = round
            .contributions
            .get_mut(project_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Project '{project_id}' not registered in round.")))?;
        list.push(amount);
        Ok(())
    }

    pub fn finalize_round(&mut self, round_id: &str, now: u64) -> Result<BTreeMap<String, u128>, ModuleError> {
        let round = self
            .rounds
            .get_mut(round_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Round '{round_id}' not found.")))?;
        if round.status == RoundStatus::Finalized {
            return Err(ModuleError::InvalidInput("Round is already finalized.".into()));
        }
        let alloc = allocate_matching_pool(&round.contributions, round.matching_pool);
        round.allocations = alloc.clone();
        round.status = RoundStatus::Finalized;
        round.finalized_at = Some(now);
        Ok(alloc)
    }

    pub fn get_round(&self, round_id: &str) -> Option<&QfRound> {
        self.rounds.get(round_id)
    }
}

pub use crate::types::{FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER, route_storage, sql_ddl};

pub const QUADRATIC_FUNDING_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: true, private: false },
    FieldSchema { name: "data", field_type: "json", storage: FieldStorage::Database, required: true, unique: false, private: false },
];

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::GovernanceTreasury);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
        assert!(!frag.action_names.is_empty());
    }

    #[test]
    fn rewards_broad_community_support_over_single_whale() {
        let contrib = BTreeMap::from([
            ("broad".into(), vec![25, 25, 25, 25]),
            ("whale".into(), vec![100]),
        ]);
        let alloc = allocate_matching_pool(&contrib, 1_000);
        assert!(alloc["broad"] > alloc["whale"]);
    }

    #[test]
    fn engine_runs_full_quadratic_funding_round() {
        let mut engine = QuadraticFundingEngine::new();
        engine.create_round("qf-1", 1_000, 10).unwrap();
        engine.register_project("qf-1", "broad").unwrap();
        engine.register_project("qf-1", "whale").unwrap();
        for _ in 0..4 {
            engine.contribute("qf-1", "broad", 25).unwrap();
        }
        engine.contribute("qf-1", "whale", 100).unwrap();
        let alloc = engine.finalize_round("qf-1", 20).unwrap();
        assert!(alloc["broad"] > alloc["whale"]);
        assert!(engine.contribute("qf-1", "broad", 10).is_err());
    }

    #[test]
    fn routes_storage_and_generates_sql_ddl() {
        let mut row = BTreeMap::new();
        row.insert("id".into(), "rec-1".into());
        row.insert("data".into(), "db-val".into());
        let (on_chain, local_db) = route_storage(QUADRATIC_FUNDING_SCHEMA, &row);
        assert!(on_chain.is_empty());
        assert!(sql_ddl("quadratic_funding", QUADRATIC_FUNDING_SCHEMA).contains("quadratic_funding"));
        assert!(!on_chain.contains_key("data"));
        assert_eq!(local_db.get("data").map(String::as_str), Some("db-val"));
    }
}
