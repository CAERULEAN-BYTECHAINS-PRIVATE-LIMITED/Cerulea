use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::require_non_empty;

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "music-rights-registry",
    title: "Music Rights Registry",
    raw_category: "Media & IP",
    domain: DappDomain::SectorDapps,
    division: Some("dapps"),
    blurb: "Structured registry for song ownership splits with ISRC linkage, PRO reporting, and sample clearance chains.",
    depends_on: &[],
    entity_preset_count: 2,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &["MusicWork", "RoyaltySplit"];

pub const ACTIONS: &[&str] = &[
    "register_work",
    "link_sample",
    "distribute_royalties",
    "get_work",
    "anchor_record",
];

/// Represents one verifiable record anchored by music-rights-registry.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ModuleRecord {
    pub record_id: String,
    pub actor: String,
    pub status: String,
    pub content_hash: String,
}

/// Validates and constructs an anchored record for music-rights-registry.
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

/// Builds the Blueprint fragment contributed by music-rights-registry.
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
pub struct RightsSplit {
    pub holder: String,
    pub role: String,
    pub share_bps: u16,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MusicWork {
    pub isrc: String,
    pub title: String,
    pub splits: Vec<RightsSplit>,
    pub cleared_samples: Vec<String>,
}

/// Stateful music rights registry enforcing 10,000-bps split sheets and sample clearance chains.
#[derive(Debug, Default)]
pub struct MusicRightsEngine {
    works: BTreeMap<String, MusicWork>,
}

impl MusicRightsEngine {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn register_work(
        &mut self,
        isrc: &str,
        title: &str,
        splits: Vec<RightsSplit>,
    ) -> Result<MusicWork, ModuleError> {
        require_non_empty(isrc, "isrc")?;
        require_non_empty(title, "title")?;
        if splits.is_empty() {
            return Err(ModuleError::InvalidInput("At least one rights holder split is required.".into()));
        }
        let sum: u32 = splits.iter().map(|s| u32::from(s.share_bps)).sum();
        if sum != 10_000 {
            return Err(ModuleError::InvalidInput("Royalty splits must sum to exactly 10000 bps.".into()));
        }
        if self.works.contains_key(isrc) {
            return Err(ModuleError::AlreadyExists(format!("ISRC '{isrc}' already registered.")));
        }
        let work = MusicWork {
            isrc: isrc.to_string(),
            title: title.to_string(),
            splits,
            cleared_samples: Vec::new(),
        };
        self.works.insert(isrc.to_string(), work.clone());
        Ok(work)
    }

    pub fn link_sample(&mut self, isrc: &str, sampled_isrc: &str) -> Result<(), ModuleError> {
        require_non_empty(sampled_isrc, "sampled_isrc")?;
        if !self.works.contains_key(sampled_isrc) {
            return Err(ModuleError::NotFound(format!("Sampled ISRC '{sampled_isrc}' not found.")));
        }
        let work = self
            .works
            .get_mut(isrc)
            .ok_or_else(|| ModuleError::NotFound(format!("ISRC '{isrc}' not found.")))?;
        if !work.cleared_samples.iter().any(|s| s == sampled_isrc) {
            work.cleared_samples.push(sampled_isrc.to_string());
        }
        Ok(())
    }

    pub fn distribute_royalties(&self, isrc: &str, pool: u128) -> Result<Vec<(String, u128)>, ModuleError> {
        let work = self
            .works
            .get(isrc)
            .ok_or_else(|| ModuleError::NotFound(format!("ISRC '{isrc}' not found.")))?;
        let mut allocated = 0u128;
        let mut payouts = Vec::with_capacity(work.splits.len());
        for (i, s) in work.splits.iter().enumerate() {
            let amt = if i + 1 == work.splits.len() {
                pool.saturating_sub(allocated)
            } else {
                let share = pool.saturating_mul(u128::from(s.share_bps)) / 10_000;
                allocated = allocated.saturating_add(share);
                share
            };
            payouts.push((s.holder.clone(), amt));
        }
        Ok(payouts)
    }

    pub fn get_work(&self, isrc: &str) -> Option<&MusicWork> {
        self.works.get(isrc)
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
    fn engine_enforces_split_sheets_and_distributes_royalties() {
        let mut engine = MusicRightsEngine::new();
        assert!(engine
            .register_work("US-1", "Bad", vec![RightsSplit { holder: "a".into(), role: "writer".into(), share_bps: 5_000 }])
            .is_err());
        engine
            .register_work(
                "US-1",
                "Track One",
                vec![
                    RightsSplit { holder: "writer".into(), role: "writer".into(), share_bps: 6_000 },
                    RightsSplit { holder: "label".into(), role: "label".into(), share_bps: 4_000 },
                ],
            )
            .unwrap();
        let payouts = engine.distribute_royalties("US-1", 1_000).unwrap();
        assert_eq!(payouts, vec![("writer".into(), 600), ("label".into(), 400)]);
    }
}
