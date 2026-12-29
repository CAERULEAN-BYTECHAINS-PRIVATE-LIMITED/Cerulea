use std::collections::{BTreeMap, BTreeSet};

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "graphql-gateway",
    title: "GraphQL Gateway",
    raw_category: "apis-devex",
    domain: "apis_devex",
    division: None,
    blurb: "Unified GraphQL schema for chain reads.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &[];
pub const ACTIONS: &[&str] = &["register_field", "authorize_query", "field_count"];

pub const QUERY_PLAN_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "root_field", field_type: "hash", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "depth", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "complexity", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "client_id", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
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
pub struct QueryPlan {
    pub root_field: String,
    pub depth: u32,
    pub complexity: u32,
    pub client_id: String,
}

/// Unified GraphQL gateway enforcing registered root schema fields, query depth
/// and complexity limits, and per-client complexity budgets.
pub struct GraphqlGatewayEngine {
    admin: String,
    max_depth: u32,
    max_complexity: u32,
    window_secs: u64,
    window_budget: u32,
    schema_fields: BTreeSet<String>,
    usage: BTreeMap<String, (u64, u32)>,
}

impl GraphqlGatewayEngine {
    pub fn new(
        admin: &str,
        max_depth: u32,
        max_complexity: u32,
        window_secs: u64,
        window_budget: u32,
    ) -> Result<Self, EnterpriseError> {
        if admin.trim().is_empty() || max_depth == 0 || max_complexity == 0 || window_secs == 0 || window_budget == 0 {
            return Err(EnterpriseError::InvalidInput("gateway limits must be positive".into()));
        }
        Ok(Self {
            admin: admin.to_string(),
            max_depth,
            max_complexity,
            window_secs,
            window_budget,
            schema_fields: BTreeSet::new(),
            usage: BTreeMap::new(),
        })
    }

    pub fn register_field(&mut self, caller: &str, field_name: &str) -> Result<(), EnterpriseError> {
        if caller != self.admin {
            return Err(EnterpriseError::Unauthorized("only admin can register schema fields".into()));
        }
        if field_name.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("field_name is required".into()));
        }
        self.schema_fields.insert(field_name.to_string());
        Ok(())
    }

    pub fn authorize_query(&mut self, plan: &QueryPlan, now: u64) -> Result<(), EnterpriseError> {
        if !self.schema_fields.contains(&plan.root_field) {
            return Err(EnterpriseError::NotFound(format!(
                "unknown GraphQL root field: {}",
                plan.root_field
            )));
        }
        if plan.depth == 0 || plan.depth > self.max_depth {
            return Err(EnterpriseError::Restricted("query depth exceeds gateway limit".into()));
        }
        if plan.complexity == 0 || plan.complexity > self.max_complexity {
            return Err(EnterpriseError::Restricted("query complexity exceeds gateway limit".into()));
        }
        let bucket = now / self.window_secs;
        let entry = self.usage.entry(plan.client_id.clone()).or_insert((bucket, 0));
        if entry.0 != bucket {
            *entry = (bucket, 0);
        }
        if entry.1.saturating_add(plan.complexity) > self.window_budget {
            return Err(EnterpriseError::Restricted("client GraphQL complexity budget exhausted".into()));
        }
        entry.1 += plan.complexity;
        Ok(())
    }

    pub fn field_count(&self) -> usize {
        self.schema_fields.len()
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
    fn enforces_schema_depth_complexity_and_rate_budget() {
        let mut gw = GraphqlGatewayEngine::new("admin", 4, 50, 60, 80).unwrap();
        gw.register_field("admin", "blocks").unwrap();

        let ok = QueryPlan {
            root_field: "blocks".into(),
            depth: 3,
            complexity: 45,
            client_id: "c1".into(),
        };
        gw.authorize_query(&ok, 10).unwrap();
        // Second query in same window exceeds 80 budget
        assert!(matches!(
            gw.authorize_query(&ok, 20),
            Err(EnterpriseError::Restricted(_))
        ));
        // Next window resets budget
        gw.authorize_query(&ok, 60).unwrap();

        let too_deep = QueryPlan {
            root_field: "blocks".into(),
            depth: 6,
            complexity: 10,
            client_id: "c1".into(),
        };
        assert!(matches!(
            gw.authorize_query(&too_deep, 61),
            Err(EnterpriseError::Restricted(_))
        ));
    }
}
