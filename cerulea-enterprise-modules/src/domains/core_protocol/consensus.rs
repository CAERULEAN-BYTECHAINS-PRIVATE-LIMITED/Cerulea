use std::collections::{BTreeMap, BTreeSet};

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "consensus",
    title: "Consensus Engine",
    raw_category: "core-protocol",
    domain: "core_protocol",
    division: None,
    blurb: "Select and tune the network consensus.",
    depends_on: &[],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["ConsensusParam"];
pub const ACTIONS: &[&str] = &["required_quorum", "cast_vote", "finalized_block", "equivocations", "mode", "block_time_ms"];

pub const FINALIZED_BLOCK_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "height", field_type: "integer", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "block_hash", field_type: "hash", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
];

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ConsensusMode {
    BftFinality,
    RaftLeader,
    AuthorityRound,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FinalizedBlock {
    pub height: u64,
    pub block_hash: String,
    pub voters: BTreeSet<String>,
}

/// Manages consensus parameters, active validator quorum tallying, block finality,
/// and double-vote (equivocation) detection per height.
pub struct ConsensusEngine {
    mode: ConsensusMode,
    block_time_ms: u64,
    quorum_bps: u16,
    validators: BTreeSet<String>,
    votes_by_height: BTreeMap<u64, BTreeMap<String, String>>,
    finalized: BTreeMap<u64, FinalizedBlock>,
    equivocations: Vec<(u64, String)>,
}

impl ConsensusEngine {
    pub fn new(
        mode: ConsensusMode,
        block_time_ms: u64,
        quorum_bps: u16,
        validators: &[&str],
    ) -> Result<Self, EnterpriseError> {
        if block_time_ms == 0 {
            return Err(EnterpriseError::InvalidInput("block_time_ms must be positive".into()));
        }
        if quorum_bps == 0 || quorum_bps > 10_000 {
            return Err(EnterpriseError::InvalidInput("quorum_bps must be in 1..=10000".into()));
        }
        if validators.is_empty() {
            return Err(EnterpriseError::InvalidInput("at least one validator required".into()));
        }
        Ok(Self {
            mode,
            block_time_ms,
            quorum_bps,
            validators: validators.iter().map(|v| (*v).to_string()).collect(),
            votes_by_height: BTreeMap::new(),
            finalized: BTreeMap::new(),
            equivocations: Vec::new(),
        })
    }

    pub fn required_quorum(&self) -> usize {
        let total = self.validators.len() as u128;
        let q = (total * self.quorum_bps as u128).div_ceil(10_000);
        (q as usize).max(1)
    }

    pub fn cast_vote(
        &mut self,
        validator: &str,
        height: u64,
        block_hash: &str,
    ) -> Result<bool, EnterpriseError> {
        if !self.validators.contains(validator) {
            return Err(EnterpriseError::Unauthorized("caller is not in validator set".into()));
        }
        if block_hash.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("block_hash is required".into()));
        }
        let height_votes = self.votes_by_height.entry(height).or_default();
        if let Some(prev_hash) = height_votes.get(validator) {
            if prev_hash != block_hash {
                self.equivocations.push((height, validator.to_string()));
                return Err(EnterpriseError::Restricted(format!(
                    "equivocation detected for {validator} at height {height}"
                )));
            }
            return Ok(self.finalized.contains_key(&height));
        }
        height_votes.insert(validator.to_string(), block_hash.to_string());

        let voters: BTreeSet<String> = height_votes
            .iter()
            .filter(|(_, h)| h.as_str() == block_hash)
            .map(|(v, _)| v.clone())
            .collect();
        if !self.finalized.contains_key(&height) && voters.len() >= self.required_quorum() {
            self.finalized.insert(
                height,
                FinalizedBlock {
                    height,
                    block_hash: block_hash.to_string(),
                    voters,
                },
            );
            return Ok(true);
        }
        Ok(self.finalized.contains_key(&height))
    }

    pub fn finalized_block(&self, height: u64) -> Option<&FinalizedBlock> {
        self.finalized.get(&height)
    }

    pub fn equivocations(&self) -> &[(u64, String)] {
        &self.equivocations
    }

    pub fn mode(&self) -> ConsensusMode {
        self.mode
    }

    pub fn block_time_ms(&self) -> u64 {
        self.block_time_ms
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn finalizes_at_quorum_and_flags_equivocation() {
        let mut eng = ConsensusEngine::new(
            ConsensusMode::BftFinality,
            2_000,
            6_667,
            &["v1", "v2", "v3", "v4"],
        )
        .unwrap();
        assert_eq!(eng.required_quorum(), 3);

        assert!(!eng.cast_vote("v1", 1, "0xaaa").unwrap());
        assert!(!eng.cast_vote("v2", 1, "0xaaa").unwrap());
        assert!(eng.cast_vote("v3", 1, "0xaaa").unwrap());
        assert_eq!(eng.finalized_block(1).unwrap().block_hash, "0xaaa");

        // Double vote on different hash is rejected and recorded
        assert!(matches!(
            eng.cast_vote("v1", 1, "0xbbb"),
            Err(EnterpriseError::Restricted(_))
        ));
        assert_eq!(eng.equivocations(), &[(1, "v1".to_string())]);
    }
}
