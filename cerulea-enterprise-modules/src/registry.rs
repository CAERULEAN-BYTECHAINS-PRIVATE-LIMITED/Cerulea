use std::collections::{BTreeMap, BTreeSet};

use crate::domains;
use crate::types::{ChainModuleSpec, ClosureResult};

pub fn all_modules() -> Vec<&'static ChainModuleSpec> {
    let mut out = Vec::new();
    out.extend(domains::agriculture::MODULES.iter());
    out.extend(domains::apis_devex::MODULES.iter());
    out.extend(domains::capital_markets::MODULES.iter());
    out.extend(domains::commerce_loyalty::MODULES.iter());
    out.extend(domains::core_architecture::MODULES.iter());
    out.extend(domains::core_protocol::MODULES.iter());
    out.extend(domains::economics_staking::MODULES.iter());
    out.extend(domains::energy_environment::MODULES.iter());
    out.extend(domains::enterprise::MODULES.iter());
    out.extend(domains::enterprise_finance::MODULES.iter());
    out.extend(domains::execution_tooling::MODULES.iter());
    out.extend(domains::exploration_ui::MODULES.iter());
    out.extend(domains::finance_settlement::MODULES.iter());
    out.extend(domains::identity_registry::MODULES.iter());
    out.extend(domains::insurance::MODULES.iter());
    out.extend(domains::interop_bridges::MODULES.iter());
    out.extend(domains::markets::MODULES.iter());
    out.extend(domains::media_ip::MODULES.iter());
    out.extend(domains::mev_mempool::MODULES.iter());
    out.extend(domains::mobility::MODULES.iter());
    out.extend(domains::networking_apis::MODULES.iter());
    out.extend(domains::networking_security::MODULES.iter());
    out.extend(domains::observability_ops::MODULES.iter());
    out.extend(domains::oracles::MODULES.iter());
    out.extend(domains::payments::MODULES.iter());
    out.extend(domains::privacy::MODULES.iter());
    out.extend(domains::retail::MODULES.iter());
    out.extend(domains::rollups_interop::MODULES.iter());
    out.extend(domains::sector_ledgers::MODULES.iter());
    out.extend(domains::security_compliance::MODULES.iter());
    out.extend(domains::state_genesis::MODULES.iter());
    out.extend(domains::state_management::MODULES.iter());
    out.extend(domains::supply_chain::MODULES.iter());
    out.extend(domains::trade_commerce::MODULES.iter());
    out.extend(domains::wallets_accounts::MODULES.iter());
    out
}

pub fn find_module(id: &str) -> Option<&'static ChainModuleSpec> {
    all_modules().into_iter().find(|m| m.id == id)
}

pub fn resolve_closure(requested_ids: &[&str]) -> ClosureResult {
    let map: BTreeMap<&'static str, &'static ChainModuleSpec> =
        all_modules().into_iter().map(|m| (m.id, m)).collect();
    let mut visited = BTreeSet::new();
    let mut visiting = BTreeSet::new();
    let mut stack = Vec::new();
    let mut ordered = Vec::new();
    let mut missing = BTreeSet::new();
    let mut cycles = Vec::new();

    fn visit(
        id: &str,
        map: &BTreeMap<&'static str, &'static ChainModuleSpec>,
        visited: &mut BTreeSet<String>,
        visiting: &mut BTreeSet<String>,
        stack: &mut Vec<String>,
        ordered: &mut Vec<String>,
        missing: &mut BTreeSet<String>,
        cycles: &mut Vec<Vec<String>>,
    ) {
        if visited.contains(id) { return; }
        if visiting.contains(id) {
            if let Some(pos) = stack.iter().position(|s| s == id) {
                let mut cycle = stack[pos..].to_vec();
                cycle.push(id.to_string());
                cycles.push(cycle);
            }
            return;
        }
        let Some(spec) = map.get(id) else {
            missing.insert(id.to_string());
            return;
        };
        visiting.insert(id.to_string());
        stack.push(id.to_string());
        for dep in spec.depends_on {
            visit(dep, map, visited, visiting, stack, ordered, missing, cycles);
        }
        stack.pop();
        visiting.remove(id);
        visited.insert(id.to_string());
        ordered.push(id.to_string());
    }

    for id in requested_ids {
        visit(id, &map, &mut visited, &mut visiting, &mut stack, &mut ordered, &mut missing, &mut cycles);
    }
    ClosureResult {
        ordered,
        missing_ids: missing.into_iter().collect(),
        cycles,
    }
}
