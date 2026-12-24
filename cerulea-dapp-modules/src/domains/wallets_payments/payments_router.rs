use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "payments-router",
    title: "Payment Method Router",
    raw_category: "Payments",
    domain: DappDomain::WalletsPayments,
    division: None,
    blurb: "Route cards, UPI, netbanking across gateways.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by payments-router.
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

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GatewayRoute {
    pub gateway: String,
    pub method: String,
    pub fee_bps: u16,
    pub healthy: bool,
}

/// Selects the lowest-fee healthy gateway matching a payment method.
pub fn select_best_route<'a>(routes: &'a [GatewayRoute], method: &str) -> Result<&'a GatewayRoute, ModuleError> {
    routes
        .iter()
        .filter(|r| r.healthy && r.method.eq_ignore_ascii_case(method))
        .min_by_key(|r| r.fee_bps)
        .ok_or_else(|| ModuleError::NotFound(format!("No healthy route for method '{method}'")))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::WalletsPayments);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn picks_lowest_fee_healthy_gateway() {
        let routes = vec![
            GatewayRoute { gateway: "gw_a".into(), method: "upi".into(), fee_bps: 100, healthy: false },
            GatewayRoute { gateway: "gw_b".into(), method: "upi".into(), fee_bps: 200, healthy: true },
            GatewayRoute { gateway: "gw_c".into(), method: "upi".into(), fee_bps: 150, healthy: true },
        ];
        assert_eq!(select_best_route(&routes, "upi").unwrap().gateway, "gw_c");
    }
}
