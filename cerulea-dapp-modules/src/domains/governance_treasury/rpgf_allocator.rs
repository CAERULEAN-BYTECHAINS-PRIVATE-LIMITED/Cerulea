use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "rpgf-allocator",
    title: "Retroactive Public Goods Funding",
    raw_category: "Funding & Grants",
    domain: DappDomain::GovernanceTreasury,
    division: None,
    blurb: "Score-driven allocations for past impact.",
    depends_on: &["treasury"],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &[];

pub const ACTIONS: &[&str] = &[
    "create_round",
    "submit_project",
    "record_evaluation",
    "finalize_round",
    "get_round",
];

/// Builds the Blueprint fragment contributed by rpgf-allocator.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: ACTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

/// Retroactive Public Goods Funding allocator distributing pool proportionally by impact score.
pub fn allocate_rpgf(scores: &BTreeMap<String, u128>, pool: u128) -> BTreeMap<String, u128> {
    let total: u128 = scores.values().copied().sum();
    if total == 0 || pool == 0 {
        return BTreeMap::new();
    }
    scores
        .iter()
        .map(|(proj, &score)| (proj.clone(), pool.saturating_mul(score) / total))
        .collect()
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RpgfRoundStatus {
    Open,
    Finalized,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RpgfRound {
    pub id: String,
    pub pool_amount: u128,
    pub min_evaluators: usize,
    pub status: RpgfRoundStatus,
    pub evaluations: BTreeMap<String, BTreeMap<String, u128>>,
    pub allocations: BTreeMap<String, u128>,
    pub created_at: u64,
    pub finalized_at: Option<u64>,
}

/// Stateful Retroactive Public Goods Funding engine with evaluator quorum and deterministic payouts.
#[derive(Debug, Default)]
pub struct RpgfAllocatorEngine {
    rounds: BTreeMap<String, RpgfRound>,
}

impl RpgfAllocatorEngine {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn create_round(
        &mut self,
        id: &str,
        pool_amount: u128,
        min_evaluators: usize,
        now: u64,
    ) -> Result<RpgfRound, ModuleError> {
        let id = id.trim();
        if id.is_empty() || pool_amount == 0 {
            return Err(ModuleError::InvalidInput("Round id and positive pool_amount are required.".into()));
        }
        if self.rounds.contains_key(id) {
            return Err(ModuleError::AlreadyExists(format!("RPGF round '{id}' already exists.")));
        }
        let round = RpgfRound {
            id: id.to_string(),
            pool_amount,
            min_evaluators: min_evaluators.max(1),
            status: RpgfRoundStatus::Open,
            evaluations: BTreeMap::new(),
            allocations: BTreeMap::new(),
            created_at: now,
            finalized_at: None,
        };
        self.rounds.insert(round.id.clone(), round.clone());
        Ok(round)
    }

    pub fn submit_project(&mut self, round_id: &str, project_id: &str) -> Result<(), ModuleError> {
        let project_id = project_id.trim();
        if project_id.is_empty() {
            return Err(ModuleError::InvalidInput("Project id is required.".into()));
        }
        let round = self
            .rounds
            .get_mut(round_id)
            .ok_or_else(|| ModuleError::NotFound(format!("RPGF round '{round_id}' not found.")))?;
        if round.status != RpgfRoundStatus::Open {
            return Err(ModuleError::InvalidInput("RPGF round is already finalized.".into()));
        }
        if round.evaluations.contains_key(project_id) {
            return Err(ModuleError::AlreadyExists(format!("Project '{project_id}' already submitted.")));
        }
        round.evaluations.insert(project_id.to_string(), BTreeMap::new());
        Ok(())
    }

    pub fn record_evaluation(
        &mut self,
        round_id: &str,
        project_id: &str,
        evaluator_id: &str,
        score: u128,
    ) -> Result<(), ModuleError> {
        if evaluator_id.trim().is_empty() {
            return Err(ModuleError::InvalidInput("Evaluator id is required.".into()));
        }
        let round = self
            .rounds
            .get_mut(round_id)
            .ok_or_else(|| ModuleError::NotFound(format!("RPGF round '{round_id}' not found.")))?;
        if round.status != RpgfRoundStatus::Open {
            return Err(ModuleError::InvalidInput("RPGF round is already finalized.".into()));
        }
        let scores = round
            .evaluations
            .get_mut(project_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Project '{project_id}' not found in round.")))?;
        scores.insert(evaluator_id.trim().to_string(), score);
        Ok(())
    }

    pub fn finalize_round(&mut self, round_id: &str, now: u64) -> Result<BTreeMap<String, u128>, ModuleError> {
        let round = self
            .rounds
            .get_mut(round_id)
            .ok_or_else(|| ModuleError::NotFound(format!("RPGF round '{round_id}' not found.")))?;
        if round.status == RpgfRoundStatus::Finalized {
            return Err(ModuleError::InvalidInput("RPGF round is already finalized.".into()));
        }
        let mut eligible_scores: BTreeMap<String, u128> = BTreeMap::new();
        for (project_id, evals) in &round.evaluations {
            if evals.len() >= round.min_evaluators {
                let sum: u128 = evals.values().copied().fold(0u128, u128::saturating_add);
                let avg = sum / (evals.len() as u128);
                eligible_scores.insert(project_id.clone(), avg);
            }
        }
        let alloc = allocate_rpgf(&eligible_scores, round.pool_amount);
        round.allocations = alloc.clone();
        round.status = RpgfRoundStatus::Finalized;
        round.finalized_at = Some(now);
        Ok(alloc)
    }

    pub fn get_round(&self, round_id: &str) -> Option<&RpgfRound> {
        self.rounds.get(round_id)
    }
}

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
    fn distributes_pool_proportionally_by_impact_score() {
        let scores = BTreeMap::from([("p1".into(), 75), ("p2".into(), 25)]);
        let alloc = allocate_rpgf(&scores, 1_000);
        assert_eq!((alloc["p1"], alloc["p2"]), (750, 250));
    }

    #[test]
    fn engine_enforces_evaluator_quorum_and_allocates_pool() {
        let mut engine = RpgfAllocatorEngine::new();
        engine.create_round("rpgf-1", 1_000, 2, 10).unwrap();
        engine.submit_project("rpgf-1", "p1").unwrap();
        engine.submit_project("rpgf-1", "p2").unwrap();
        engine.submit_project("rpgf-1", "p_insufficient").unwrap();
        engine.record_evaluation("rpgf-1", "p1", "ev1", 80).unwrap();
        engine.record_evaluation("rpgf-1", "p1", "ev2", 70).unwrap();
        engine.record_evaluation("rpgf-1", "p2", "ev1", 20).unwrap();
        engine.record_evaluation("rpgf-1", "p2", "ev2", 30).unwrap();
        engine.record_evaluation("rpgf-1", "p_insufficient", "ev1", 100).unwrap();
        let alloc = engine.finalize_round("rpgf-1", 20).unwrap();
        assert_eq!(alloc["p1"], 750);
        assert_eq!(alloc["p2"], 250);
        assert!(!alloc.contains_key("p_insufficient"));
        assert!(engine.record_evaluation("rpgf-1", "p1", "ev3", 50).is_err());
    }
}
