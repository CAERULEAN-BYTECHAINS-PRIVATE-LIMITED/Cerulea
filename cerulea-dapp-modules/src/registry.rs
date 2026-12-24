use std::collections::{BTreeMap, BTreeSet};

use crate::domains;
use crate::types::{ClosureResult, CrateSummary, DappDomain, DappModuleSpec, DomainSummary};

/// Returns every registered dApp module specification across all 11 domains.
pub fn all_modules() -> Vec<&'static DappModuleSpec> {
    let mut out = Vec::new();
    for &domain in &DappDomain::ALL {
        out.extend(modules_by_domain(domain).iter());
    }
    out
}

/// Builds a lookup table keyed by module identifier.
pub fn module_map() -> BTreeMap<&'static str, &'static DappModuleSpec> {
    all_modules().into_iter().map(|m| (m.id, m)).collect()
}

/// Looks up a single dApp module by its identifier.
pub fn find_module(id: &str) -> Option<&'static DappModuleSpec> {
    all_modules().into_iter().find(|m| m.id == id)
}

/// Lists all dApp modules belonging to one domain.
pub fn modules_by_domain(domain: DappDomain) -> &'static [DappModuleSpec] {
    match domain {
        DappDomain::IdentityAccess => domains::identity_access::MODULES,
        DappDomain::WalletsPayments => domains::wallets_payments::MODULES,
        DappDomain::TokensAssets => domains::tokens_assets::MODULES,
        DappDomain::NftMedia => domains::nft_media::MODULES,
        DappDomain::DefiFinance => domains::defi_finance::MODULES,
        DappDomain::GovernanceTreasury => domains::governance_treasury::MODULES,
        DappDomain::DataLogicStorage => domains::data_logic_storage::MODULES,
        DappDomain::CommsEngagement => domains::comms_engagement::MODULES,
        DappDomain::ComplianceSecurityOps => domains::compliance_security_ops::MODULES,
        DappDomain::AdaptersDevex => domains::adapters_devex::MODULES,
        DappDomain::SectorDapps => domains::sector_dapps::MODULES,
    }
}

/// Lists every module marked with a dedicated Rust handler.
pub fn modules_with_handlers() -> Vec<&'static DappModuleSpec> {
    all_modules()
        .into_iter()
        .filter(|m| m.has_rust_handler)
        .collect()
}

/// Case-insensitive substring search across module id, title, category, and blurb.
pub fn search_modules(query: &str) -> Vec<&'static DappModuleSpec> {
    let q = query.trim().to_lowercase();
    if q.is_empty() {
        return all_modules();
    }
    all_modules()
        .into_iter()
        .filter(|m| {
            m.id.to_lowercase().contains(&q)
                || m.title.to_lowercase().contains(&q)
                || m.raw_category.to_lowercase().contains(&q)
                || m.blurb.to_lowercase().contains(&q)
        })
        .collect()
}

/// Computes live per-domain counts derived from each domain's `MODULES` slice.
pub fn domain_summaries() -> Vec<DomainSummary> {
    DappDomain::ALL
        .iter()
        .map(|&domain| {
            let list = modules_by_domain(domain);
            DomainSummary {
                domain,
                total: list.len(),
                with_rust_handler: list.iter().filter(|m| m.has_rust_handler).count(),
                with_entity_presets: list.iter().filter(|m| m.entity_preset_count > 0).count(),
                with_param_schema: list.iter().filter(|m| m.has_param_schema).count(),
            }
        })
        .collect()
}

/// Computes real crate-wide statistics across all 11 domains.
pub fn crate_summary() -> CrateSummary {
    let domains = domain_summaries();
    CrateSummary {
        total_modules: domains.iter().map(|d| d.total).sum(),
        total_with_rust_handler: domains.iter().map(|d| d.with_rust_handler).sum(),
        total_with_entity_presets: domains.iter().map(|d| d.with_entity_presets).sum(),
        total_with_param_schema: domains.iter().map(|d| d.with_param_schema).sum(),
        domains,
    }
}

/// Resolves transitive dependency closure and detects missing modules or cycles.
pub fn resolve_closure(requested_ids: &[&str]) -> ClosureResult {
    let map = module_map();
    let mut requested = Vec::new();
    let mut requested_set = BTreeSet::new();
    for id in requested_ids {
        let trimmed = id.trim();
        if !trimmed.is_empty() && requested_set.insert(trimmed.to_string()) {
            requested.push(trimmed.to_string());
        }
    }

    let mut visited = BTreeSet::new();
    let mut visiting = BTreeSet::new();
    let mut stack = Vec::new();
    let mut ordered = Vec::new();
    let mut missing = BTreeSet::new();
    let mut cycles = Vec::new();

    fn visit(
        id: &str,
        map: &BTreeMap<&'static str, &'static DappModuleSpec>,
        visited: &mut BTreeSet<String>,
        visiting: &mut BTreeSet<String>,
        stack: &mut Vec<String>,
        ordered: &mut Vec<String>,
        missing: &mut BTreeSet<String>,
        cycles: &mut Vec<Vec<String>>,
    ) {
        if visited.contains(id) {
            return;
        }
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

    for id in &requested {
        visit(
            id,
            &map,
            &mut visited,
            &mut visiting,
            &mut stack,
            &mut ordered,
            &mut missing,
            &mut cycles,
        );
    }

    let added_dependencies = ordered
        .iter()
        .filter(|id| !requested_set.contains(id.as_str()))
        .cloned()
        .collect();

    ClosureResult {
        requested,
        ordered,
        added_dependencies,
        missing_ids: missing.into_iter().collect(),
        cycles,
    }
}
