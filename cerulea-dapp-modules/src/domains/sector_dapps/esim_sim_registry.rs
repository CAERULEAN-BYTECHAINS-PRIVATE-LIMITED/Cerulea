use std::collections::{BTreeMap, BTreeSet};

use crate::crypto::sha256_hex;
use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::require_non_empty;

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "esim-sim-registry",
    title: "eSIM & SIM Registry",
    raw_category: "Telecom",
    domain: DappDomain::SectorDapps,
    division: Some("dapps"),
    blurb: "Operator-permissioned registry for SIM/eSIM identity, subscriber binding, portability events, and fraud flag sharing.",
    depends_on: &[],
    entity_preset_count: 2,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &["SimBinding", "PortabilityEvent"];

pub const ACTIONS: &[&str] = &[
    "bind_sim",
    "port_number",
    "flag_fraud",
    "is_fraud_flagged",
    "get_binding",
    "anchor_record",
];

/// Represents one verifiable record anchored by esim-sim-registry.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ModuleRecord {
    pub record_id: String,
    pub actor: String,
    pub status: String,
    pub content_hash: String,
}

/// Validates and constructs an anchored record for esim-sim-registry.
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

/// Builds the Blueprint fragment contributed by esim-sim-registry.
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
pub struct SimBinding {
    pub iccid: String,
    pub operator_id: String,
    pub subscriber_hash: String,
    pub is_esim: bool,
    pub ported_history: Vec<String>,
    pub updated_at: u64,
}

/// Stateful telecom SIM/eSIM registry supporting MNP portability and shared fraud flags.
#[derive(Debug, Default)]
pub struct EsimSimRegistryEngine {
    bindings: BTreeMap<String, SimBinding>,
    fraud_flags: BTreeSet<String>,
}

impl EsimSimRegistryEngine {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn bind_sim(
        &mut self,
        iccid: &str,
        operator_id: &str,
        subscriber_secret: &[u8],
        is_esim: bool,
        now: u64,
    ) -> Result<SimBinding, ModuleError> {
        require_non_empty(iccid, "iccid")?;
        require_non_empty(operator_id, "operator_id")?;
        if subscriber_secret.is_empty() {
            return Err(ModuleError::InvalidInput("Subscriber identifier bytes are required.".into()));
        }
        if self.bindings.contains_key(iccid) {
            return Err(ModuleError::AlreadyExists(format!("ICCID '{iccid}' already bound.")));
        }
        let binding = SimBinding {
            iccid: iccid.to_string(),
            operator_id: operator_id.to_string(),
            subscriber_hash: sha256_hex(subscriber_secret),
            is_esim,
            ported_history: vec![operator_id.to_string()],
            updated_at: now,
        };
        self.bindings.insert(iccid.to_string(), binding.clone());
        Ok(binding)
    }

    pub fn port_number(
        &mut self,
        iccid: &str,
        from_operator: &str,
        to_operator: &str,
        now: u64,
    ) -> Result<(), ModuleError> {
        require_non_empty(to_operator, "to_operator")?;
        if self.fraud_flags.contains(iccid) {
            return Err(ModuleError::InvalidInput("Cannot port a fraud-flagged SIM.".into()));
        }
        let binding = self
            .bindings
            .get_mut(iccid)
            .ok_or_else(|| ModuleError::NotFound(format!("ICCID '{iccid}' not found.")))?;
        if binding.operator_id != from_operator {
            return Err(ModuleError::Unauthorized("Current operator must approve portability.".into()));
        }
        binding.operator_id = to_operator.to_string();
        binding.ported_history.push(to_operator.to_string());
        binding.updated_at = now;
        Ok(())
    }

    pub fn flag_fraud(&mut self, iccid: &str) -> Result<(), ModuleError> {
        if !self.bindings.contains_key(iccid) {
            return Err(ModuleError::NotFound(format!("ICCID '{iccid}' not found.")));
        }
        self.fraud_flags.insert(iccid.to_string());
        Ok(())
    }

    pub fn is_fraud_flagged(&self, iccid: &str) -> bool {
        self.fraud_flags.contains(iccid)
    }

    pub fn get_binding(&self, iccid: &str) -> Option<&SimBinding> {
        self.bindings.get(iccid)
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
    fn engine_handles_sim_portability_and_fraud_blocks() {
        let mut engine = EsimSimRegistryEngine::new();
        engine.bind_sim("89910001", "op-a", b"sub-kyc-hash", true, 10).unwrap();
        engine.port_number("89910001", "op-a", "op-b", 20).unwrap();
        assert_eq!(engine.get_binding("89910001").unwrap().ported_history.len(), 2);
        engine.flag_fraud("89910001").unwrap();
        assert!(engine.is_fraud_flagged("89910001"));
        assert!(engine.port_number("89910001", "op-b", "op-c", 30).is_err());
    }
}
