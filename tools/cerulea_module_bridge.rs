//! JSON bridge binary connecting Cerulea APIs to all three Rust module crates
//! (`cerulea-dapp-modules`, `cerulea-enterprise-modules`, `cerulea-government-modules`).

use anyhow::{anyhow, Result};
use clap::{Parser, Subcommand};
use serde_json::json;
use std::collections::{BTreeMap, BTreeSet};

#[derive(Parser)]
#[command(name = "cerulea-module-bridge")]
struct Args {
    #[command(subcommand)]
    command: Cmd,
}

#[derive(Subcommand)]
enum Cmd {
    /// Print summary counts across all three Rust module crates.
    Summary,
    /// Inspect one module by exact `moduleId`.
    Inspect {
        #[arg(long)]
        module: String,
    },
    /// Resolve full dependency closure across all three Rust crates.
    Resolve {
        #[arg(long = "module", required = true)]
        modules: Vec<String>,
    },
    /// Compute standard FIPS 180-4 SHA-256 hex digest.
    Sha256 {
        #[arg(long)]
        input: String,
    },
}

struct UnifiedSpec {
    id: &'static str,
    title: &'static str,
    rust_crate: &'static str,
    domain: String,
    division: Option<&'static str>,
    blurb: &'static str,
    depends_on: &'static [&'static str],
    entity_preset_count: usize,
    has_param_schema: bool,
}

fn load_all() -> BTreeMap<&'static str, UnifiedSpec> {
    let mut map = BTreeMap::new();
    for m in cerulea_dapp_modules::all_modules() {
        map.insert(
            m.id,
            UnifiedSpec {
                id: m.id,
                title: m.title,
                rust_crate: "cerulea-dapp-modules",
                domain: m.domain.to_string(),
                division: m.division,
                blurb: m.blurb,
                depends_on: m.depends_on,
                entity_preset_count: m.entity_preset_count,
                has_param_schema: m.has_param_schema,
            },
        );
    }
    for m in cerulea_enterprise_modules::all_modules() {
        map.insert(
            m.id,
            UnifiedSpec {
                id: m.id,
                title: m.title,
                rust_crate: "cerulea-enterprise-modules",
                domain: m.domain.to_string(),
                division: m.division,
                blurb: m.blurb,
                depends_on: m.depends_on,
                entity_preset_count: m.entity_preset_count,
                has_param_schema: m.has_param_schema,
            },
        );
    }
    for m in cerulea_government_modules::all_modules() {
        map.insert(
            m.id,
            UnifiedSpec {
                id: m.id,
                title: m.title,
                rust_crate: "cerulea-government-modules",
                domain: m.domain.to_string(),
                division: m.division,
                blurb: m.blurb,
                depends_on: m.depends_on,
                entity_preset_count: m.entity_preset_count,
                has_param_schema: m.has_param_schema,
            },
        );
    }
    map
}

fn resolve_closure(
    map: &BTreeMap<&'static str, UnifiedSpec>,
    requested: &[String],
) -> (Vec<String>, Vec<String>, Vec<Vec<String>>) {
    let mut visited = BTreeSet::new();
    let mut visiting = BTreeSet::new();
    let mut stack = Vec::new();
    let mut ordered = Vec::new();
    let mut missing = BTreeSet::new();
    let mut cycles = Vec::new();

    fn visit(
        id: &str,
        map: &BTreeMap<&'static str, UnifiedSpec>,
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

    for id in requested {
        visit(
            id,
            map,
            &mut visited,
            &mut visiting,
            &mut stack,
            &mut ordered,
            &mut missing,
            &mut cycles,
        );
    }

    (ordered, missing.into_iter().collect(), cycles)
}

fn main() -> Result<()> {
    let args = Args::parse();
    let all = load_all();

    match args.command {
        Cmd::Summary => {
            let dapp = cerulea_dapp_modules::all_modules().len();
            let enterprise = cerulea_enterprise_modules::all_modules().len();
            let govt = cerulea_government_modules::all_modules().len();
            println!(
                "{}",
                json!({
                    "ok": true,
                    "total": all.len(),
                    "byCrate": {
                        "cerulea-dapp-modules": dapp,
                        "cerulea-enterprise-modules": enterprise,
                        "cerulea-government-modules": govt
                    }
                })
            );
        }
        Cmd::Inspect { module } => {
            let spec = all
                .get(module.as_str())
                .ok_or_else(|| anyhow!("Unknown module: {module}"))?;
            println!(
                "{}",
                json!({
                    "ok": true,
                    "module": {
                        "id": spec.id,
                        "title": spec.title,
                        "rustCrate": spec.rust_crate,
                        "domain": spec.domain,
                        "division": spec.division,
                        "blurb": spec.blurb,
                        "dependsOn": spec.depends_on,
                        "entityPresetCount": spec.entity_preset_count,
                        "hasParamSchema": spec.has_param_schema
                    }
                })
            );
        }
        Cmd::Resolve { modules } => {
            let (ordered, missing_ids, cycles) = resolve_closure(&all, &modules);
            println!(
                "{}",
                json!({
                    "ok": missing_ids.is_empty() && cycles.is_empty(),
                    "ordered": ordered,
                    "missingIds": missing_ids,
                    "cycles": cycles
                })
            );
        }
        Cmd::Sha256 { input } => {
            let digest = cerulea_dapp_modules::crypto::sha256_hex(input.as_bytes());
            println!(
                "{}",
                json!({
                    "ok": true,
                    "algorithm": "SHA-256 (FIPS 180-4)",
                    "digest": digest
                })
            );
        }
    }
    Ok(())
}
