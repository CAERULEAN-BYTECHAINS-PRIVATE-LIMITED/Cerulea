use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "gov-inter-dept-bridge",
    title: "Inter-Department Transfer Bridge",
    raw_category: "Government",
    domain: "government",
    division: None,
    blurb: "Inter-Department Transfer Bridge for sovereign Government deployments.",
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

use std::collections::BTreeSet;
use crate::types::GovError;

/// Inter-department message relay enforcing authorized sender/recipient pairs and single delivery.
#[derive(Debug, Default)]
pub struct InterDeptBridge {
    allowed_routes: BTreeSet<(String, String)>,
    delivered: BTreeSet<String>,
}

impl InterDeptBridge {
    pub fn allow_route(&mut self, from_dept: &str, to_dept: &str) {
        self.allowed_routes.insert((from_dept.to_string(), to_dept.to_string()));
    }

    pub fn relay(&mut self, msg_id: &str, from_dept: &str, to_dept: &str) -> Result<(), GovError> {
        if !self.allowed_routes.contains(&(from_dept.to_string(), to_dept.to_string())) {
            return Err(GovError::Unauthorized("Department route not authorized.".into()));
        }
        if !self.delivered.insert(msg_id.to_string()) {
            return Err(GovError::AlreadyExists("Message already relayed.".into()));
        }
        Ok(())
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
    fn authorizes_routes_and_blocks_replay() {
        let mut br = InterDeptBridge::default();
        assert!(br.relay("m1", "tax", "land").is_err());
        br.allow_route("tax", "land");
        br.relay("m1", "tax", "land").unwrap();
        assert!(br.relay("m1", "tax", "land").is_err());
    }
}
