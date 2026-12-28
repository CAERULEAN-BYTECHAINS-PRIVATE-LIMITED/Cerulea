use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};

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
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &[];

pub const ACTIONS: &[&str] = &[
    "register_route",
    "set_route_health",
    "route_payment",
    "record_failure",
    "list_routes",
];

/// Builds the Blueprint fragment contributed by payments-router.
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

/// Stateful payment gateway router with health tracking and automatic circuit-breaker failover.
#[derive(Debug, Default)]
pub struct PaymentsRouterEngine {
    routes: BTreeMap<(String, String), GatewayRoute>,
    failures: BTreeMap<(String, String), u32>,
    failure_threshold: u32,
}

impl PaymentsRouterEngine {
    pub fn new(failure_threshold: u32) -> Self {
        Self {
            routes: BTreeMap::new(),
            failures: BTreeMap::new(),
            failure_threshold: failure_threshold.max(1),
        }
    }

    pub fn register_route(&mut self, mut route: GatewayRoute) -> Result<(), ModuleError> {
        if route.gateway.trim().is_empty() || route.method.trim().is_empty() {
            return Err(ModuleError::InvalidInput("Gateway and method are required.".into()));
        }
        if route.fee_bps >= 10_000 {
            return Err(ModuleError::InvalidInput("fee_bps must be < 10000.".into()));
        }
        route.gateway = route.gateway.trim().to_ascii_lowercase();
        route.method = route.method.trim().to_ascii_lowercase();
        let key = (route.gateway.clone(), route.method.clone());
        self.routes.insert(key.clone(), route);
        self.failures.insert(key, 0);
        Ok(())
    }

    pub fn set_route_health(&mut self, gateway: &str, method: &str, healthy: bool) -> Result<(), ModuleError> {
        let key = (gateway.trim().to_ascii_lowercase(), method.trim().to_ascii_lowercase());
        let route = self
            .routes
            .get_mut(&key)
            .ok_or_else(|| ModuleError::NotFound("Gateway route not found.".into()))?;
        route.healthy = healthy;
        if healthy {
            self.failures.insert(key, 0);
        }
        Ok(())
    }

    pub fn record_failure(&mut self, gateway: &str, method: &str) -> Result<bool, ModuleError> {
        let key = (gateway.trim().to_ascii_lowercase(), method.trim().to_ascii_lowercase());
        let route = self
            .routes
            .get_mut(&key)
            .ok_or_else(|| ModuleError::NotFound("Gateway route not found.".into()))?;
        let count = self.failures.entry(key).or_insert(0);
        *count += 1;
        if *count >= self.failure_threshold {
            route.healthy = false;
            return Ok(true);
        }
        Ok(false)
    }

    pub fn route_payment(&self, method: &str) -> Result<GatewayRoute, ModuleError> {
        let list: Vec<GatewayRoute> = self.routes.values().cloned().collect();
        select_best_route(&list, method).cloned()
    }

    pub fn list_routes(&self) -> Vec<&GatewayRoute> {
        self.routes.values().collect()
    }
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
        assert!(!frag.action_names.is_empty());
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

    #[test]
    fn engine_fails_over_after_circuit_breaker_threshold() {
        let mut engine = PaymentsRouterEngine::new(2);
        engine
            .register_route(GatewayRoute { gateway: "cheap".into(), method: "upi".into(), fee_bps: 80, healthy: true })
            .unwrap();
        engine
            .register_route(GatewayRoute { gateway: "backup".into(), method: "upi".into(), fee_bps: 150, healthy: true })
            .unwrap();
        assert_eq!(engine.route_payment("upi").unwrap().gateway, "cheap");
        assert!(!engine.record_failure("cheap", "upi").unwrap());
        assert!(engine.record_failure("cheap", "upi").unwrap());
        assert_eq!(engine.route_payment("upi").unwrap().gateway, "backup");
    }
}
