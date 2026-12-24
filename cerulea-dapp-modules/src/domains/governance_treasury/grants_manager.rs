use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "grants-manager",
    title: "Grants Manager",
    raw_category: "Funding & Grants",
    domain: DappDomain::GovernanceTreasury,
    division: None,
    blurb: "Applications, reviews, milestones, and payouts.",
    depends_on: &["treasury"],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by grants-manager.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec![],
        params,
    }
}

use crate::types::ModuleError;
use crate::validator::{require_non_empty, require_positive_u128};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Milestone { pub amount: u128, pub paid: bool }

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Grant { pub id: String, pub grantee: String, pub milestones: Vec<Milestone> }

/// Milestone-based grants manager enforcing sequential single-payout releases.
#[derive(Debug, Default)]
pub struct GrantsManagerEngine {
    grants: BTreeMap<String, Grant>,
}

impl GrantsManagerEngine {
    pub fn approve_grant(&mut self, id: &str, grantee: &str, milestone_amounts: &[u128]) -> Result<(), ModuleError> {
        require_non_empty(id, "id")?;
        require_non_empty(grantee, "grantee")?;
        if milestone_amounts.is_empty() { return Err(ModuleError::InvalidInput("At least one milestone required.".into())); }
        let mut milestones = Vec::new();
        for &amt in milestone_amounts {
            require_positive_u128(amt, "milestone amount")?;
            milestones.push(Milestone { amount: amt, paid: false });
        }
        self.grants.insert(id.to_string(), Grant { id: id.to_string(), grantee: grantee.to_string(), milestones });
        Ok(())
    }

    pub fn release_milestone(&mut self, id: &str, index: usize) -> Result<u128, ModuleError> {
        let grant = self.grants.get_mut(id).ok_or_else(|| ModuleError::NotFound("Grant not found.".into()))?;
        let ms = grant.milestones.get_mut(index).ok_or_else(|| ModuleError::NotFound("Milestone not found.".into()))?;
        if ms.paid { return Err(ModuleError::AlreadyExists("Milestone already paid.".into())); }
        ms.paid = true;
        Ok(ms.amount)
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
    }

    #[test]
    fn releases_each_grant_milestone_once() {
        let mut g = GrantsManagerEngine::default();
        g.approve_grant("gr1", "team", &[100, 200]).unwrap();
        assert_eq!(g.release_milestone("gr1", 0).unwrap(), 100);
        assert!(g.release_milestone("gr1", 0).is_err());
        assert_eq!(g.release_milestone("gr1", 1).unwrap(), 200);
    }
}
