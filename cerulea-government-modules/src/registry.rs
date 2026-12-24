use std::collections::{BTreeMap, BTreeSet};

use crate::domains;
use crate::types::{ChainModuleSpec, ClosureResult};

pub fn all_modules() -> Vec<&'static ChainModuleSpec> {
    let mut out = Vec::new();
    out.extend(domains::compliance::MODULES.iter());
    out.extend(domains::governance::MODULES.iter());
    out.extend(domains::government::MODULES.iter());
    out.extend(domains::identity_registry::MODULES.iter());
    out.extend(domains::trade_commerce::MODULES.iter());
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
