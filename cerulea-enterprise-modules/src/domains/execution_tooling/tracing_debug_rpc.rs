use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "tracing-debug-rpc",
    title: "Tracing and Debug RPC",
    raw_category: "execution-tooling",
    domain: "execution_tooling",
    division: None,
    blurb: "Expose tracing and debug endpoints.",
    depends_on: &["rpc"],
    entity_preset_count: 0,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &[];
pub const ACTIONS: &[&str] = &["set_paused", "check_and_consume"];

pub const TRACING_DEBUG_RPC_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: true, private: false },
    FieldSchema { name: "method_name", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "paused", field_type: "boolean", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "quota_per_window", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "endpoint_url", field_type: "string", storage: FieldStorage::Database, required: false, unique: false, private: true },
];

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

/// Fixed-window gateway enforcing per-client request weight quotas and global pause.
pub struct TracingDebugRpcEngine {
    admin: String,
    window_secs: u64,
    max_weight: u32,
    paused: bool,
    usage: BTreeMap<String, (u64, u32)>,
}

impl TracingDebugRpcEngine {
    pub fn new(admin: &str, window_secs: u64, max_weight: u32) -> Result<Self, EnterpriseError> {
        if admin.trim().is_empty() || window_secs == 0 || max_weight == 0 {
            return Err(EnterpriseError::InvalidInput("admin, window_secs, and max_weight required".into()));
        }
        Ok(Self { admin: admin.to_string(), window_secs, max_weight, paused: false, usage: BTreeMap::new() })
    }

    pub fn set_paused(&mut self, caller: &str, paused: bool) -> Result<(), EnterpriseError> {
        if caller != self.admin {
            return Err(EnterpriseError::Unauthorized("only admin can toggle pause".into()));
        }
        self.paused = paused;
        Ok(())
    }

    pub fn check_and_consume(&mut self, client_id: &str, weight: u32, now: u64) -> Result<u32, EnterpriseError> {
        if self.paused {
            return Err(EnterpriseError::Frozen("gateway is paused".into()));
        }
        if client_id.trim().is_empty() || weight == 0 {
            return Err(EnterpriseError::InvalidInput("client_id and positive weight required".into()));
        }
        let bucket = now / self.window_secs;
        let entry = self.usage.entry(client_id.to_string()).or_insert((bucket, 0));
        if entry.0 != bucket {
            *entry = (bucket, 0);
        }
        if entry.1.saturating_add(weight) > self.max_weight {
            return Err(EnterpriseError::Restricted("client quota exceeded".into()));
        }
        entry.1 += weight;
        Ok(self.max_weight - entry.1)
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
    fn enforces_quota_and_window_reset() {
        let mut gw = TracingDebugRpcEngine::new("admin", 60, 10).unwrap();
        assert_eq!(gw.check_and_consume("c1", 6, 10).unwrap(), 4);
        assert!(matches!(gw.check_and_consume("c1", 5, 20), Err(EnterpriseError::Restricted(_))));
        assert_eq!(gw.check_and_consume("c1", 5, 60).unwrap(), 5);
    }
}
