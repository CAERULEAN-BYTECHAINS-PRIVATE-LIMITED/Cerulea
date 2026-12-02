import { validateBlueprintContract } from './blueprint-contract';

export interface SelectedModuleInput {
  id?: string;
  moduleId?: string;
  title?: string;
  category?: string;
}

export interface GeneratedFile {
  path: string;
  content: string;
}

export interface PalletSelectionItem {
  crateName: string;
  palletName: string;
  runtimeType: string;
  core: boolean;
  reasons: string[];
}

export interface GeneratedChainProject {
  projectSlug: string;
  projectName: string;
  corePallets: PalletSelectionItem[];
  optionalPallets: PalletSelectionItem[];
  excludedPallets: string[];
  diagnosticsCount: number;
  files: GeneratedFile[];
}

interface OptionalPalletRule {
  crateName: string;
  palletName: string;
  runtimeType: string;
  moduleIds: string[];
  categories: string[];
  blueprintKeys: string[];
}

const CORE_PALLETS: Array<{ crateName: string; palletName: string; runtimeType: string; reason: string }> = [
  { crateName: 'pallet-cerulea-dcf', palletName: 'pallet_cerulea_dcf', runtimeType: 'Dcf', reason: 'Dynamic Consensus Framework core' },
  { crateName: 'pallet-cerulea-dvf', palletName: 'pallet_cerulea_dvf', runtimeType: 'Registry', reason: 'Validator key & draw registry' },
  { crateName: 'pallet-cerulea-pos', palletName: 'pallet_cerulea_pos', runtimeType: 'Pos', reason: 'Proof of Stake & validator set' },
  { crateName: 'pallet-cerulea-poi', palletName: 'pallet_cerulea_poi', runtimeType: 'Poi', reason: 'Proof of Inference verification' },
  { crateName: 'pallet-cerulea-custody', palletName: 'pallet_cerulea_custody', runtimeType: 'Custody', reason: 'Custody & challenge accounting' },
  { crateName: 'pallet-cerulea-schema', palletName: 'pallet_cerulea_schema', runtimeType: 'Schema', reason: 'On-chain Blueprint schema registry' },
  { crateName: 'pallet-cerulea-state', palletName: 'pallet_cerulea_state', runtimeType: 'State', reason: 'Partitioned state commitments' },
  { crateName: 'pallet-cerulea-collections', palletName: 'pallet_cerulea_collections', runtimeType: 'Collections', reason: 'Blueprint data collections' },
  { crateName: 'pallet-cerulea-tier', palletName: 'pallet_cerulea_tier', runtimeType: 'Tier', reason: 'Deployment licence & tier enforcement' },
  { crateName: 'pallet-cerulea-audit', palletName: 'pallet_cerulea_audit', runtimeType: 'Audit', reason: 'Immutable on-chain audit log' },
];

const OPTIONAL_PALLET_RULES: OptionalPalletRule[] = [
  {
    crateName: 'pallet-cerulea-identity',
    palletName: 'pallet_cerulea_identity',
    runtimeType: 'Identity',
    moduleIds: ['wallet-auth', 'session-keys', 'social-login', 'profiles', 'kyc', 'kyc-providers', 'did-vc-ledger', 'zk-credentials-kit', 'provenance-notary', 'civil-registry'],
    categories: ['identity-access', 'Privacy & Identity', 'Identity & Registry'],
    blueprintKeys: ['identities'],
  },
  {
    crateName: 'pallet-cerulea-permission',
    palletName: 'pallet_cerulea_permission',
    runtimeType: 'Permission',
    moduleIds: ['rbac', 'node-permissioning', 'private-tx', 'aa-policy-wallet', 'privacy-compliance'],
    categories: ['security-compliance', 'Security & Compliance'],
    blueprintKeys: ['permissions'],
  },
  {
    crateName: 'pallet-cerulea-logic',
    palletName: 'pallet_cerulea_logic',
    runtimeType: 'Logic',
    moduleIds: ['logic-editor', 'onchain-data', 'erc20', 'erc721', 'erc1155', 'erc4626', 'amm', 'lending-borrowing', 'precompiles-manager'],
    categories: ['data-logic', 'tokens-assets', 'defi-finance', 'execution-tooling'],
    blueprintKeys: ['actions', 'views'],
  },
  {
    crateName: 'pallet-cerulea-workflow',
    palletName: 'pallet_cerulea_workflow',
    runtimeType: 'Workflow',
    moduleIds: ['scheduler', 'job-queue', 'traceability-ledger', 'trade-finance-docs', 'escrow-settlement', 'rtgs-settlement'],
    categories: ['Supply Chain', 'Trade & Commerce', 'Finance & Settlement'],
    blueprintKeys: ['workflows'],
  },
  {
    crateName: 'pallet-cerulea-rules',
    palletName: 'pallet_cerulea_rules',
    runtimeType: 'Rules',
    moduleIds: ['aml-screening', 'fraud-rules', 'fraud-risk', 'rate-limit', 'terms-consent', 'compliance-attestations'],
    categories: ['compliance-safety', 'Compliance & Safety', 'Compliance'],
    blueprintKeys: ['rules'],
  },
  {
    crateName: 'pallet-cerulea-governance',
    palletName: 'pallet_cerulea_governance',
    runtimeType: 'Governance',
    moduleIds: ['voting', 'proposals', 'treasury', 'dao-multisig-safe', 'timelock-governor', 'chain-params-governance', 'quadratic-funding'],
    categories: ['governance-treasury', 'DAOs & Governance', 'Governance'],
    blueprintKeys: ['governance'],
  },
  {
    crateName: 'pallet-cerulea-evolution',
    palletName: 'pallet_cerulea_evolution',
    runtimeType: 'Evolution',
    moduleIds: ['stf', 'state-pruning-snapshots', 'rollup-sequencer', 'rollup-prover'],
    categories: ['state-management', 'Rollups & Interop'],
    blueprintKeys: ['versions'],
  },
  {
    crateName: 'pallet-cerulea-bridge',
    palletName: 'pallet_cerulea_bridge',
    runtimeType: 'Bridge',
    moduleIds: ['native-bridge', 'ibc-relayer', 'oracle-bridge-adapter', 'da-adapter-eth'],
    categories: ['interop-bridges'],
    blueprintKeys: ['bridges'],
  },
  {
    crateName: 'pallet-cerulea-oracle',
    palletName: 'pallet_cerulea_oracle',
    runtimeType: 'Oracle',
    moduleIds: ['oracles', 'oracle-bridge-adapter', 'energy-meter-oracle', 'parametric-insurance'],
    categories: ['Oracles'],
    blueprintKeys: ['oracles', 'oracle_feeds'],
  },
  {
    crateName: 'pallet-cerulea-relayer',
    palletName: 'pallet_cerulea_relayer',
    runtimeType: 'Relayer',
    moduleIds: ['gasless-relayer', 'ibc-relayer', 'mev-relay-adapter', 'aa-session-keys', 'event-bus'],
    categories: ['MEV & Mempool'],
    blueprintKeys: ['relayers'],
  },
  {
    crateName: 'pallet-cerulea-operator',
    palletName: 'pallet_cerulea_operator',
    runtimeType: 'Operator',
    moduleIds: ['validators', 'delegation-lockups', 'commission-curves', 'sentry-nodes', 'liquid-staking'],
    categories: ['economics-staking'],
    blueprintKeys: ['operators'],
  },
];

function sanitizeSlug(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'cerulea-custom-chain';
}

export function resolvePalletsForBlueprint(
  selectedModules: SelectedModuleInput[] = [],
  blueprint: Record<string, any> | null = null
): {
  corePallets: PalletSelectionItem[];
  optionalPallets: PalletSelectionItem[];
  excludedPallets: string[];
} {
  const corePallets: PalletSelectionItem[] = CORE_PALLETS.map((p) => ({
    crateName: p.crateName,
    palletName: p.palletName,
    runtimeType: p.runtimeType,
    core: true,
    reasons: [p.reason],
  }));

  const normalizedIds = new Set(
    selectedModules
      .map((m) => String(m.moduleId || m.id || '').toLowerCase())
      .filter(Boolean)
  );
  const normalizedCats = new Set(
    selectedModules
      .map((m) => String(m.category || '').toLowerCase())
      .filter(Boolean)
  );

  const optionalPallets: PalletSelectionItem[] = [];
  const excludedPallets: string[] = [];

  for (const rule of OPTIONAL_PALLET_RULES) {
    const reasons: string[] = [];

    for (const mid of rule.moduleIds) {
      if (normalizedIds.has(mid.toLowerCase())) {
        reasons.push(`Module "${mid}" in blueprint`);
      }
    }
    for (const cat of rule.categories) {
      if (normalizedCats.has(cat.toLowerCase())) {
        reasons.push(`Category "${cat}" in blueprint`);
      }
    }
    if (blueprint && typeof blueprint === 'object') {
      for (const key of rule.blueprintKeys) {
        const val = blueprint[key];
        if ((Array.isArray(val) && val.length > 0) || (val && typeof val === 'object' && Object.keys(val).length > 0)) {
          reasons.push(`Blueprint section "${key}" populated`);
        }
      }
    }

    if (reasons.length > 0) {
      optionalPallets.push({
        crateName: rule.crateName,
        palletName: rule.palletName,
        runtimeType: rule.runtimeType,
        core: false,
        reasons: Array.from(new Set(reasons)),
      });
    } else {
      excludedPallets.push(rule.crateName);
    }
  }

  return { corePallets, optionalPallets, excludedPallets };
}

export function generateStandaloneChainProject(input: {
  projectName?: string;
  slug?: string;
  selectedModules?: SelectedModuleInput[];
  blueprint?: Record<string, any> | null;
}): GeneratedChainProject {
  const projectName = input.projectName?.trim() || 'Cerulea Custom Chain';
  const projectSlug = sanitizeSlug(input.slug || projectName);
  const selectedModules = Array.isArray(input.selectedModules) ? input.selectedModules : [];
  const blueprint = input.blueprint ?? {
    meta: { name: projectName, substrate: 'native', version: 1 },
    collections: [],
    actions: [],
    workflows: [],
  };

  const diagnostics = validateBlueprintContract(blueprint);
  const { corePallets, optionalPallets, excludedPallets } = resolvePalletsForBlueprint(selectedModules, blueprint);
  const allPallets = [...corePallets, ...optionalPallets];

  const workspaceCargo = `[workspace]
resolver = "2"
members = [
    "node",
    "runtime",
]

[workspace.package]
edition = "2021"
license = "Unlicense"
`;

  const palletDeps = allPallets
    .map((p) => `${p.crateName} = { path = "../../cerulea-pallets/${p.crateName}", default-features = false }`)
    .join('\n');

  const palletStdFeatures = allPallets
    .map((p) => `    "${p.crateName}/std",`)
    .join('\n');

  const runtimeCargo = `[package]
name = "${projectSlug}-runtime"
version = "0.1.0"
edition.workspace = true

[dependencies]
codec = { package = "parity-scale-codec", version = "3.6.12", default-features = false, features = ["derive"] }
scale-info = { version = "2.11.1", default-features = false, features = ["derive"] }
frame-support = { version = "39.0.0", default-features = false }
frame-system = { version = "39.0.0", default-features = false }
frame-executive = { version = "39.0.0", default-features = false }
sp-runtime = { version = "40.0.0", default-features = false }
pallet-timestamp = { version = "38.0.0", default-features = false }
pallet-balances = { version = "40.0.0", default-features = false }

# Blueprint-selected Cerulea pallets (${allPallets.length} total: ${corePallets.length} core + ${optionalPallets.length} blueprint)
${palletDeps}

[features]
default = ["std"]
std = [
    "codec/std",
    "scale-info/std",
    "frame-support/std",
    "frame-system/std",
    "frame-executive/std",
    "sp-runtime/std",
    "pallet-timestamp/std",
    "pallet-balances/std",
${palletStdFeatures}
]
`;

  const constructEntries = allPallets
    .map((p) => `        ${p.runtimeType}: ${p.palletName},`)
    .join('\n');

  const runtimeLib = `#![cfg_attr(not(feature = "std"), no_std)]

//! Standalone Cerulea Runtime generated from Blueprint "${projectName}".
//! Included pallets (${allPallets.length}): ${allPallets.map((p) => p.crateName).join(', ')}
//! Excluded unused pallets (${excludedPallets.length}): ${excludedPallets.join(', ') || 'none'}

pub const BLUEPRINT_JSON: &str = include_str!("../../blueprint.json");

#[frame_support::runtime]
mod runtime {
    #[runtime::runtime]
    #[runtime::derive(
        RuntimeCall,
        RuntimeEvent,
        RuntimeError,
        RuntimeOrigin,
        RuntimeFreezeReason,
        RuntimeHoldReason,
        RuntimeSlashReason,
        RuntimeLockId,
        RuntimeTask
    )]
    pub struct Runtime;

    #[runtime::pallet_index(0)]
    pub type System = frame_system;
    #[runtime::pallet_index(1)]
    pub type Timestamp = pallet_timestamp;
    #[runtime::pallet_index(2)]
    pub type Balances = pallet_balances;

    // Cerulea Pallets selected from Blueprint
${constructEntries}
}
`;

  const nodeCargo = `[package]
name = "${projectSlug}-node"
version = "0.1.0"
edition.workspace = true

[dependencies]
${projectSlug}-runtime = { path = "../runtime" }
`;

  const nodeMain = `//! Standalone node launcher for ${projectName} (${projectSlug}).

fn main() {
    println!("Starting ${projectName} (${projectSlug}-node) with ${allPallets.length} blueprint pallets...");
}
`;

  const readme = `# ${projectName} (${projectSlug})

Generated from your Cerulea Studio Blueprint.

## Included Pallets (${allPallets.length})
${allPallets.map((p) => `- \`${p.crateName}\` (${p.core ? 'core' : 'blueprint'}): ${p.reasons.join('; ')}`).join('\n')}

## Excluded Pallets (${excludedPallets.length})
${excludedPallets.length ? excludedPallets.map((p) => `- \`${p}\``).join('\n') : '- None (all optional pallets included)'}

## Build & Run
\`\`\`bash
cargo build --release
./target/release/${projectSlug}-node --dev --cerulea-extensions
\`\`\`
`;

  return {
    projectSlug,
    projectName,
    corePallets,
    optionalPallets,
    excludedPallets,
    diagnosticsCount: diagnostics.length,
    files: [
      { path: 'Cargo.toml', content: workspaceCargo },
      { path: 'runtime/Cargo.toml', content: runtimeCargo },
      { path: 'runtime/src/lib.rs', content: runtimeLib },
      { path: 'node/Cargo.toml', content: nodeCargo },
      { path: 'node/src/main.rs', content: nodeMain },
      { path: 'blueprint.json', content: JSON.stringify(blueprint, null, 2) },
      { path: 'README.md', content: readme },
    ],
  };
}
