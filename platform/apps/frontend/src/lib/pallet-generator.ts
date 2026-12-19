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

export interface GeneratedChainBundle {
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
  { crateName: 'pallet-cerulea-poi', palletName: 'pallet_cerulea_poi', runtimeType: 'Poi', reason: 'Deterministic consensus scoring' },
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

export function generateChainDeploymentBundle(input: {
  projectName?: string;
  slug?: string;
  selectedModules?: SelectedModuleInput[];
  blueprint: Record<string, any>;
  substrate?: string;
}): GeneratedChainBundle {
  const projectName = input.projectName?.trim() || 'Cerulea Custom Chain';
  const projectSlug = sanitizeSlug(input.slug || projectName);
  const selectedModules = Array.isArray(input.selectedModules) ? input.selectedModules : [];
  const blueprint = input.blueprint;
  const substrate = input.substrate ?? 'native';
  if (!['native', 'wasm', 'evm'].includes(substrate)) {
    throw new Error('Deployment substrate must be native, wasm, or evm.');
  }

  const diagnostics = validateBlueprintContract(blueprint);
  const { corePallets, optionalPallets, excludedPallets } = resolvePalletsForBlueprint(selectedModules, blueprint);
  const selectionManifest = {
    projectSlug,
    projectName,
    moduleIds: selectedModules.map((module) => String(module.id ?? module.moduleId ?? '')).filter(Boolean),
    corePallets: corePallets.map((pallet) => pallet.crateName),
    requestedOptionalPallets: optionalPallets.map((pallet) => pallet.crateName),
    excludedOptionalPallets: excludedPallets,
    runtime: 'cerulea-runtime',
    substrate,
  };
  const readme = `# ${projectName}

This is a Cerulea Blueprint deployment bundle. The saved Blueprint is the source of truth for the deployment. Provisioning runs the Cerulea node built from the project root; this bundle does not contain a separate compiled runtime or node.

The pallet selection manifest records the modules requested by the Blueprint. The running node's runtime is the project's release binary. Use the private-chain provisioning flow to create the chain specification and start scripts.
`;
  return {
    projectSlug,
    projectName,
    corePallets,
    optionalPallets,
    excludedPallets,
    diagnosticsCount: diagnostics.length,
    files: [
      { path: 'blueprint.json', content: JSON.stringify(blueprint, null, 2) },
      { path: 'selection-manifest.json', content: JSON.stringify(selectionManifest, null, 2) },
      { path: 'README.md', content: readme },
    ],
  };
}
