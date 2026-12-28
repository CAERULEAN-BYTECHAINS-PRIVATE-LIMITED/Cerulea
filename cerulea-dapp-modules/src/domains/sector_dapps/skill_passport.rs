use std::collections::BTreeMap;

use crate::crypto::sha256_hex;
use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::require_non_empty;

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "skill-passport",
    title: "Skill Passport",
    raw_category: "Education",
    domain: DappDomain::SectorDapps,
    division: Some("dapps"),
    blurb: "Portable, cumulative skill and certification profile aggregating credentials from multiple issuers into a single verified learner identity.",
    depends_on: &[],
    entity_preset_count: 2,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &["SkillPassport", "SkillClaim"];

pub const ACTIONS: &[&str] = &[
    "create_passport",
    "add_claim",
    "revoke_claim",
    "active_claims",
    "anchor_record",
];

/// Represents one verifiable record anchored by skill-passport.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ModuleRecord {
    pub record_id: String,
    pub actor: String,
    pub status: String,
    pub content_hash: String,
}

/// Validates and constructs an anchored record for skill-passport.
pub fn anchor_record(
    record_id: &str,
    actor: &str,
    status: &str,
    content_hash: &str,
) -> Result<ModuleRecord, ModuleError> {
    require_non_empty(record_id, "record_id")?;
    require_non_empty(actor, "actor")?;
    require_non_empty(status, "status")?;
    require_non_empty(content_hash, "content_hash")?;
    Ok(ModuleRecord {
        record_id: record_id.to_string(),
        actor: actor.to_string(),
        status: status.to_string(),
        content_hash: content_hash.to_string(),
    })
}

/// Builds the Blueprint fragment contributed by skill-passport.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: ACTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SkillClaim {
    pub id: String,
    pub skill_name: String,
    pub issuer_id: String,
    pub attestation_hash: String,
    pub expires_at: Option<u64>,
    pub revoked: bool,
}

/// Stateful portable skill passport aggregating multi-issuer verifiable claims.
#[derive(Debug, Default)]
pub struct SkillPassportEngine {
    passports: BTreeMap<String, Vec<SkillClaim>>,
}

impl SkillPassportEngine {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn create_passport(&mut self, learner_id: &str) -> Result<(), ModuleError> {
        require_non_empty(learner_id, "learner_id")?;
        if self.passports.contains_key(learner_id) {
            return Err(ModuleError::AlreadyExists(format!("Passport for '{learner_id}' already exists.")));
        }
        self.passports.insert(learner_id.to_string(), Vec::new());
        Ok(())
    }

    pub fn add_claim(
        &mut self,
        learner_id: &str,
        claim_id: &str,
        skill_name: &str,
        issuer_id: &str,
        expires_at: Option<u64>,
    ) -> Result<SkillClaim, ModuleError> {
        require_non_empty(claim_id, "claim_id")?;
        require_non_empty(skill_name, "skill_name")?;
        require_non_empty(issuer_id, "issuer_id")?;
        let list = self
            .passports
            .get_mut(learner_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Passport for '{learner_id}' not found.")))?;
        let claim = SkillClaim {
            id: claim_id.to_string(),
            skill_name: skill_name.to_string(),
            issuer_id: issuer_id.to_string(),
            attestation_hash: sha256_hex(format!("{learner_id}|{claim_id}|{skill_name}|{issuer_id}").as_bytes()),
            expires_at,
            revoked: false,
        };
        list.push(claim.clone());
        Ok(claim)
    }

    pub fn revoke_claim(&mut self, learner_id: &str, claim_id: &str, issuer_id: &str) -> Result<(), ModuleError> {
        let list = self
            .passports
            .get_mut(learner_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Passport for '{learner_id}' not found.")))?;
        let claim = list
            .iter_mut()
            .find(|c| c.id == claim_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Claim '{claim_id}' not found.")))?;
        if claim.issuer_id != issuer_id {
            return Err(ModuleError::Unauthorized("Only the claim issuer can revoke.".into()));
        }
        claim.revoked = true;
        Ok(())
    }

    pub fn active_claims(&self, learner_id: &str, now: u64) -> Vec<&SkillClaim> {
        self.passports
            .get(learner_id)
            .map(|list| {
                list.iter()
                    .filter(|c| !c.revoked && c.expires_at.map(|e| now <= e).unwrap_or(true))
                    .collect()
            })
            .unwrap_or_default()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment_and_anchors_record() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::SectorDapps);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
        assert!(frag.action_names.len() >= 2);

        let rec = anchor_record("rec_1", "actor_1", "active", "0xabc123").unwrap();
        assert_eq!(rec.record_id, "rec_1");
        assert!(anchor_record("", "actor_1", "active", "0xabc123").is_err());
    }

    #[test]
    fn engine_aggregates_and_revokes_learner_claims() {
        let mut engine = SkillPassportEngine::new();
        engine.create_passport("learner-1").unwrap();
        engine.add_claim("learner-1", "c1", "Rust", "issuer-a", Some(500)).unwrap();
        engine.add_claim("learner-1", "c2", "SQL", "issuer-b", None).unwrap();
        assert_eq!(engine.active_claims("learner-1", 100).len(), 2);
        engine.revoke_claim("learner-1", "c1", "issuer-a").unwrap();
        assert_eq!(engine.active_claims("learner-1", 100).len(), 1);
    }
}
