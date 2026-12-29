use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "rpc",
    title: "RPC API",
    raw_category: "apis-devex",
    domain: "apis_devex",
    division: None,
    blurb: "Expose JSON-RPC endpoints for clients and tools.",
    depends_on: &[],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["Rpc"];
pub const ACTIONS: &[&str] = &["register_method", "set_enabled", "authorize_call"];

pub const RPC_METHOD_SPEC_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "method", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "requires_auth", field_type: "boolean", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "compute_cost", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: true },
    FieldSchema { name: "enabled", field_type: "boolean", storage: FieldStorage::Database, required: true, unique: false, private: false },
];

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RpcMethodSpec {
    pub method: String,
    pub requires_auth: bool,
    pub compute_cost: u32,
    pub enabled: bool,
}

/// JSON-RPC endpoint policy engine enforcing enabled method registry, auth gating,
/// and per-client fixed-window compute-unit rate limiting.
pub struct RpcApiEngine {
    admin: String,
    window_secs: u64,
    client_cu_limit: u32,
    methods: BTreeMap<String, RpcMethodSpec>,
    client_usage: BTreeMap<String, (u64, u32)>,
}

impl RpcApiEngine {
    pub fn new(admin: &str, window_secs: u64, client_cu_limit: u32) -> Result<Self, EnterpriseError> {
        if admin.trim().is_empty() || window_secs == 0 || client_cu_limit == 0 {
            return Err(EnterpriseError::InvalidInput("admin, window_secs, and client_cu_limit required".into()));
        }
        Ok(Self {
            admin: admin.to_string(),
            window_secs,
            client_cu_limit,
            methods: BTreeMap::new(),
            client_usage: BTreeMap::new(),
        })
    }

    pub fn register_method(
        &mut self,
        caller: &str,
        method: &str,
        requires_auth: bool,
        compute_cost: u32,
    ) -> Result<(), EnterpriseError> {
        if caller != self.admin {
            return Err(EnterpriseError::Unauthorized("only admin can register RPC methods".into()));
        }
        if method.trim().is_empty() || compute_cost == 0 {
            return Err(EnterpriseError::InvalidInput("method and positive compute_cost required".into()));
        }
        self.methods.insert(
            method.to_string(),
            RpcMethodSpec {
                method: method.to_string(),
                requires_auth,
                compute_cost,
                enabled: true,
            },
        );
        Ok(())
    }

    pub fn set_enabled(&mut self, caller: &str, method: &str, enabled: bool) -> Result<(), EnterpriseError> {
        if caller != self.admin {
            return Err(EnterpriseError::Unauthorized("only admin can toggle RPC methods".into()));
        }
        let spec = self
            .methods
            .get_mut(method)
            .ok_or_else(|| EnterpriseError::NotFound(method.into()))?;
        spec.enabled = enabled;
        Ok(())
    }

    pub fn authorize_call(
        &mut self,
        client_id: &str,
        method: &str,
        authenticated: bool,
        now: u64,
    ) -> Result<u32, EnterpriseError> {
        let spec = self
            .methods
            .get(method)
            .ok_or_else(|| EnterpriseError::NotFound(format!("unknown RPC method: {method}")))?;
        if !spec.enabled {
            return Err(EnterpriseError::Restricted(format!("RPC method {method} is disabled")));
        }
        if spec.requires_auth && !authenticated {
            return Err(EnterpriseError::Unauthorized(format!("method {method} requires auth")));
        }
        let bucket = now / self.window_secs;
        let entry = self.client_usage.entry(client_id.to_string()).or_insert((bucket, 0));
        if entry.0 != bucket {
            *entry = (bucket, 0);
        }
        if entry.1.saturating_add(spec.compute_cost) > self.client_cu_limit {
            return Err(EnterpriseError::Restricted("client RPC rate limit exceeded".into()));
        }
        entry.1 += spec.compute_cost;
        Ok(entry.1)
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
    fn enforces_auth_toggle_and_compute_unit_quota() {
        let mut rpc = RpcApiEngine::new("ops", 60, 10).unwrap();
        rpc.register_method("ops", "eth_blockNumber", false, 2).unwrap();
        rpc.register_method("ops", "admin_peers", true, 6).unwrap();

        assert!(matches!(
            rpc.authorize_call("c1", "admin_peers", false, 5),
            Err(EnterpriseError::Unauthorized(_))
        ));
        assert_eq!(rpc.authorize_call("c1", "admin_peers", true, 5).unwrap(), 6);
        assert_eq!(rpc.authorize_call("c1", "eth_blockNumber", false, 10).unwrap(), 8);
        assert!(matches!(
            rpc.authorize_call("c1", "admin_peers", true, 12),
            Err(EnterpriseError::Restricted(_))
        ));

        rpc.set_enabled("ops", "eth_blockNumber", false).unwrap();
        assert!(matches!(
            rpc.authorize_call("c1", "eth_blockNumber", false, 70),
            Err(EnterpriseError::Restricted(_))
        ));
    }
}
