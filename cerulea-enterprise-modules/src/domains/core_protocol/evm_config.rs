use std::collections::{BTreeMap, BTreeSet};

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "evm-config",
    title: "EVM Parameters",
    raw_category: "core-protocol",
    domain: "core_protocol",
    division: None,
    blurb: "Chain ID, precompiles, and protocol flags.",
    depends_on: &[],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["EVMParam"];
pub const ACTIONS: &[&str] = &["set_block_gas_limit", "set_precompile", "schedule_feature", "is_feature_active", "is_precompile_enabled", "chain_id", "block_gas_limit"];

pub const EVM_CONFIG_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: true, private: false },
    FieldSchema { name: "chain_id", field_type: "integer", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "block_gas_limit", field_type: "integer", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "precompile_name", field_type: "string", storage: FieldStorage::OnChain, required: false, unique: false, private: false },
    FieldSchema { name: "feature_name", field_type: "string", storage: FieldStorage::OnChain, required: false, unique: false, private: false },
    FieldSchema { name: "activation_block", field_type: "integer", storage: FieldStorage::OnChain, required: false, unique: false, private: false },
    FieldSchema { name: "config_notes", field_type: "text", storage: FieldStorage::Database, required: false, unique: false, private: false },
];

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

/// Manages immutable chain ID, block gas ceiling, enabled precompiles, and
/// block-height-gated protocol feature flags.
pub struct EvmParamsEngine {
    admin: String,
    chain_id: u64,
    block_gas_limit: u64,
    precompiles: BTreeSet<String>,
    feature_activation_heights: BTreeMap<String, u64>,
}

impl EvmParamsEngine {
    pub fn new(admin: &str, chain_id: u64, block_gas_limit: u64) -> Result<Self, EnterpriseError> {
        if admin.trim().is_empty() || chain_id == 0 || block_gas_limit == 0 {
            return Err(EnterpriseError::InvalidInput("admin, chain_id, and block_gas_limit must be non-zero".into()));
        }
        Ok(Self {
            admin: admin.to_string(),
            chain_id,
            block_gas_limit,
            precompiles: BTreeSet::new(),
            feature_activation_heights: BTreeMap::new(),
        })
    }

    pub fn set_block_gas_limit(&mut self, caller: &str, limit: u64) -> Result<(), EnterpriseError> {
        if caller != self.admin {
            return Err(EnterpriseError::Unauthorized("only admin can update gas limit".into()));
        }
        if limit == 0 {
            return Err(EnterpriseError::InvalidInput("block_gas_limit must be positive".into()));
        }
        self.block_gas_limit = limit;
        Ok(())
    }

    pub fn set_precompile(&mut self, caller: &str, address: &str, enabled: bool) -> Result<(), EnterpriseError> {
        if caller != self.admin {
            return Err(EnterpriseError::Unauthorized("only admin can manage precompiles".into()));
        }
        let norm = address.to_ascii_lowercase();
        if norm.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("precompile address required".into()));
        }
        if enabled {
            self.precompiles.insert(norm);
        } else {
            self.precompiles.remove(&norm);
        }
        Ok(())
    }

    pub fn schedule_feature(
        &mut self,
        caller: &str,
        flag: &str,
        activation_height: u64,
    ) -> Result<(), EnterpriseError> {
        if caller != self.admin {
            return Err(EnterpriseError::Unauthorized("only admin can schedule features".into()));
        }
        if flag.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("feature flag name required".into()));
        }
        self.feature_activation_heights
            .insert(flag.to_string(), activation_height);
        Ok(())
    }

    pub fn is_feature_active(&self, flag: &str, block_height: u64) -> bool {
        self.feature_activation_heights
            .get(flag)
            .map(|&h| block_height >= h)
            .unwrap_or(false)
    }

    pub fn is_precompile_enabled(&self, address: &str) -> bool {
        self.precompiles.contains(&address.to_ascii_lowercase())
    }

    pub fn chain_id(&self) -> u64 {
        self.chain_id
    }

    pub fn block_gas_limit(&self) -> u64 {
        self.block_gas_limit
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
    fn manages_precompiles_and_height_gated_features() {
        let mut evm = EvmParamsEngine::new("gov", 4242, 30_000_000).unwrap();
        assert_eq!(evm.chain_id(), 4242);

        evm.set_precompile("gov", "0x0001", true).unwrap();
        assert!(evm.is_precompile_enabled("0x0001"));
        evm.set_precompile("gov", "0x0001", false).unwrap();
        assert!(!evm.is_precompile_enabled("0x0001"));

        evm.schedule_feature("gov", "shanghai_push0", 100).unwrap();
        assert!(!evm.is_feature_active("shanghai_push0", 99));
        assert!(evm.is_feature_active("shanghai_push0", 100));
    }
}
