use std::collections::{BTreeMap, BTreeSet};

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "upgrade-manager",
    title: "Upgrade Manager",
    raw_category: "core-protocol",
    domain: "core_protocol",
    division: None,
    blurb: "Plan and execute protocol upgrades safely.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &[];
pub const ACTIONS: &[&str] = &["propose", "approve", "activate", "rollback", "current_version"];

pub const UPGRADE_PLAN_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "upgrade_id", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "target_version", field_type: "integer", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "artifact_hash", field_type: "hash", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "activation_height", field_type: "integer", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "rollback_deadline_height", field_type: "integer", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "status", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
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
pub enum UpgradeStatus {
    Proposed,
    Activated,
    RolledBack,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct UpgradePlan {
    pub upgrade_id: String,
    pub target_version: u32,
    pub artifact_hash: String,
    pub activation_height: u64,
    pub rollback_deadline_height: u64,
    pub approvals: BTreeSet<String>,
    pub status: UpgradeStatus,
}

/// Manages protocol version upgrades with validator/council quorum approvals,
/// activation heights, and rollback inside a bounded grace window.
pub struct UpgradeManagerEngine {
    current_version: u32,
    previous_version: Option<u32>,
    required_approvals: usize,
    approvers: BTreeSet<String>,
    plans: BTreeMap<String, UpgradePlan>,
}

impl UpgradeManagerEngine {
    pub fn new(
        initial_version: u32,
        required_approvals: usize,
        approvers: &[&str],
    ) -> Result<Self, EnterpriseError> {
        if approvers.is_empty() || required_approvals == 0 || required_approvals > approvers.len() {
            return Err(EnterpriseError::InvalidInput("invalid approval threshold".into()));
        }
        Ok(Self {
            current_version: initial_version,
            previous_version: None,
            required_approvals,
            approvers: approvers.iter().map(|a| (*a).to_string()).collect(),
            plans: BTreeMap::new(),
        })
    }

    pub fn propose(
        &mut self,
        caller: &str,
        upgrade_id: &str,
        target_version: u32,
        artifact_hash: &str,
        activation_height: u64,
        rollback_window_blocks: u64,
    ) -> Result<(), EnterpriseError> {
        if !self.approvers.contains(caller) {
            return Err(EnterpriseError::Unauthorized("caller is not an approver".into()));
        }
        if upgrade_id.trim().is_empty() || artifact_hash.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("upgrade_id and artifact_hash required".into()));
        }
        if self.plans.contains_key(upgrade_id) {
            return Err(EnterpriseError::AlreadyExists(upgrade_id.into()));
        }
        if target_version <= self.current_version {
            return Err(EnterpriseError::InvalidInput("target_version must exceed current_version".into()));
        }
        let mut approvals = BTreeSet::new();
        approvals.insert(caller.to_string());
        self.plans.insert(
            upgrade_id.to_string(),
            UpgradePlan {
                upgrade_id: upgrade_id.to_string(),
                target_version,
                artifact_hash: artifact_hash.to_string(),
                activation_height,
                rollback_deadline_height: activation_height.saturating_add(rollback_window_blocks),
                approvals,
                status: UpgradeStatus::Proposed,
            },
        );
        Ok(())
    }

    pub fn approve(&mut self, caller: &str, upgrade_id: &str) -> Result<usize, EnterpriseError> {
        if !self.approvers.contains(caller) {
            return Err(EnterpriseError::Unauthorized("caller is not an approver".into()));
        }
        let plan = self
            .plans
            .get_mut(upgrade_id)
            .ok_or_else(|| EnterpriseError::NotFound(upgrade_id.into()))?;
        if plan.status != UpgradeStatus::Proposed {
            return Err(EnterpriseError::Restricted("upgrade is no longer proposed".into()));
        }
        plan.approvals.insert(caller.to_string());
        Ok(plan.approvals.len())
    }

    pub fn activate(&mut self, upgrade_id: &str, current_height: u64) -> Result<u32, EnterpriseError> {
        let plan = self
            .plans
            .get_mut(upgrade_id)
            .ok_or_else(|| EnterpriseError::NotFound(upgrade_id.into()))?;
        if plan.status != UpgradeStatus::Proposed {
            return Err(EnterpriseError::Restricted("upgrade already finalized".into()));
        }
        if plan.approvals.len() < self.required_approvals {
            return Err(EnterpriseError::Restricted("quorum not yet met".into()));
        }
        if current_height < plan.activation_height {
            return Err(EnterpriseError::Restricted("activation height not reached".into()));
        }
        self.previous_version = Some(self.current_version);
        self.current_version = plan.target_version;
        plan.status = UpgradeStatus::Activated;
        Ok(self.current_version)
    }

    pub fn rollback(
        &mut self,
        caller: &str,
        upgrade_id: &str,
        current_height: u64,
    ) -> Result<u32, EnterpriseError> {
        if !self.approvers.contains(caller) {
            return Err(EnterpriseError::Unauthorized("caller is not an approver".into()));
        }
        let plan = self
            .plans
            .get_mut(upgrade_id)
            .ok_or_else(|| EnterpriseError::NotFound(upgrade_id.into()))?;
        if plan.status != UpgradeStatus::Activated {
            return Err(EnterpriseError::Restricted("only activated upgrade can roll back".into()));
        }
        if current_height > plan.rollback_deadline_height {
            return Err(EnterpriseError::Expired("rollback window elapsed".into()));
        }
        let prev = self
            .previous_version
            .ok_or_else(|| EnterpriseError::Restricted("no previous version to restore".into()))?;
        self.current_version = prev;
        plan.status = UpgradeStatus::RolledBack;
        Ok(self.current_version)
    }

    pub fn current_version(&self) -> u32 {
        self.current_version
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
    fn requires_quorum_height_and_allows_timely_rollback() {
        let mut mgr = UpgradeManagerEngine::new(1, 2, &["c1", "c2", "c3"]).unwrap();
        mgr.propose("c1", "v2-upgrade", 2, "0xhash2", 100, 20).unwrap();

        assert!(matches!(
            mgr.activate("v2-upgrade", 100),
            Err(EnterpriseError::Restricted(_))
        ));
        mgr.approve("c2", "v2-upgrade").unwrap();
        assert!(matches!(
            mgr.activate("v2-upgrade", 99),
            Err(EnterpriseError::Restricted(_))
        ));
        assert_eq!(mgr.activate("v2-upgrade", 100).unwrap(), 2);
        assert_eq!(mgr.current_version(), 2);

        assert_eq!(mgr.rollback("c3", "v2-upgrade", 110).unwrap(), 1);
        assert_eq!(mgr.current_version(), 1);
    }
}
