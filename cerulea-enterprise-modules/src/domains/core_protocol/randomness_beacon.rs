use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "randomness-beacon",
    title: "Randomness Beacon",
    raw_category: "core-protocol",
    domain: "core_protocol",
    division: None,
    blurb: "Network randomness for draws and assignments.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &[];

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

fn commitment_of(secret: &[u8]) -> u64 {
    let mut hash: u64 = 0xcbf29ce484222325;
    for &b in secret {
        hash ^= b as u64;
        hash = hash.wrapping_mul(0x100000001b3);
    }
    hash
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BeaconRound {
    pub round: u64,
    pub min_contributors: usize,
    pub commits: BTreeMap<String, u64>,
    pub reveals: BTreeMap<String, u64>,
    pub output: Option<u64>,
}

/// Commit-reveal randomness beacon producing deterministic round entropy
/// once at least `min_contributors` reveal secrets matching prior commitments.
pub struct RandomnessBeaconEngine {
    min_contributors: usize,
    rounds: BTreeMap<u64, BeaconRound>,
}

impl RandomnessBeaconEngine {
    pub fn new(min_contributors: usize) -> Result<Self, EnterpriseError> {
        if min_contributors == 0 {
            return Err(EnterpriseError::InvalidInput("min_contributors must be positive".into()));
        }
        Ok(Self {
            min_contributors,
            rounds: BTreeMap::new(),
        })
    }

    pub fn commit(&mut self, round: u64, contributor: &str, commitment: u64) -> Result<(), EnterpriseError> {
        if contributor.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("contributor is required".into()));
        }
        let r = self.rounds.entry(round).or_insert_with(|| BeaconRound {
            round,
            min_contributors: self.min_contributors,
            commits: BTreeMap::new(),
            reveals: BTreeMap::new(),
            output: None,
        });
        if r.output.is_some() {
            return Err(EnterpriseError::Restricted("round already finalized".into()));
        }
        if r.commits.contains_key(contributor) {
            return Err(EnterpriseError::AlreadyExists("contributor already committed".into()));
        }
        r.commits.insert(contributor.to_string(), commitment);
        Ok(())
    }

    pub fn compute_commitment(secret: &[u8]) -> u64 {
        commitment_of(secret)
    }

    pub fn reveal(&mut self, round: u64, contributor: &str, secret: &[u8]) -> Result<(), EnterpriseError> {
        let r = self
            .rounds
            .get_mut(&round)
            .ok_or_else(|| EnterpriseError::NotFound(format!("round {round} not found")))?;
        if r.output.is_some() {
            return Err(EnterpriseError::Restricted("round already finalized".into()));
        }
        let expected = *r
            .commits
            .get(contributor)
            .ok_or_else(|| EnterpriseError::NotFound("no commit found for contributor".into()))?;
        let computed = commitment_of(secret);
        if computed != expected {
            return Err(EnterpriseError::Restricted("reveal does not match commitment".into()));
        }
        if r.reveals.contains_key(contributor) {
            return Err(EnterpriseError::AlreadyExists("contributor already revealed".into()));
        }
        r.reveals.insert(contributor.to_string(), computed);
        Ok(())
    }

    pub fn finalize(&mut self, round: u64) -> Result<u64, EnterpriseError> {
        let r = self
            .rounds
            .get_mut(&round)
            .ok_or_else(|| EnterpriseError::NotFound(format!("round {round} not found")))?;
        if let Some(existing) = r.output {
            return Ok(existing);
        }
        if r.reveals.len() < r.min_contributors {
            return Err(EnterpriseError::Restricted("insufficient reveals to finalize beacon".into()));
        }
        let mut mixed = round.wrapping_mul(0x9e3779b97f4a7c15);
        for val in r.reveals.values() {
            mixed ^= val.rotate_left(13);
            mixed = mixed.wrapping_mul(0x100000001b3);
        }
        r.output = Some(mixed);
        Ok(mixed)
    }

    pub fn output(&self, round: u64) -> Option<u64> {
        self.rounds.get(&round).and_then(|r| r.output)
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
    fn commits_reveals_and_finalizes_deterministic_output() {
        let mut beacon = RandomnessBeaconEngine::new(2).unwrap();
        let c1 = RandomnessBeaconEngine::compute_commitment(b"alpha-secret");
        let c2 = RandomnessBeaconEngine::compute_commitment(b"beta-secret");
        beacon.commit(1, "v1", c1).unwrap();
        beacon.commit(1, "v2", c2).unwrap();

        assert!(matches!(
            beacon.reveal(1, "v1", b"wrong"),
            Err(EnterpriseError::Restricted(_))
        ));
        beacon.reveal(1, "v1", b"alpha-secret").unwrap();
        assert!(matches!(
            beacon.finalize(1),
            Err(EnterpriseError::Restricted(_))
        ));
        beacon.reveal(1, "v2", b"beta-secret").unwrap();
        let out = beacon.finalize(1).unwrap();
        assert_eq!(beacon.output(1), Some(out));
    }
}
