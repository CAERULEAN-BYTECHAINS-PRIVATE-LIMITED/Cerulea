import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { EntityPreset, ModuleDomainId, RawSeedModule } from './types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function resolveStudioDataFile(fileName: string): string {
  const candidates = [
    path.resolve(__dirname, '../../../studio/src/data', fileName),
    path.resolve(__dirname, '../../../../studio/src/data', fileName),
    path.resolve(process.cwd(), 'platform/apps/studio/src/data', fileName),
    path.resolve(process.cwd(), '../studio/src/data', fileName),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  throw new Error(`Could not locate Studio data file "${fileName}". Checked: ${candidates.join(', ')}`);
}

export function normalizeCategorySlug(raw: string): string {
  return (raw || 'uncategorized').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

const CATEGORY_TO_DOMAIN: Record<string, ModuleDomainId> = {
  // Identity & access
  'identity-access': 'identity-access',
  'identity-registry': 'identity-access',
  'privacy-identity': 'identity-access',
  'privacy': 'identity-access',
  'privacy-cryptography': 'identity-access',
  'wallets-accounts': 'identity-access',

  // Wallets & payments
  'wallets-payments': 'wallets-payments',
  'payments': 'wallets-payments',
  'finance-settlement': 'wallets-payments',
  'enterprise-finance': 'wallets-payments',
  'capital-markets': 'wallets-payments',
  'trade-commerce': 'wallets-payments',
  'commerce-loyalty': 'wallets-payments',
  'funding-grants': 'wallets-payments',

  // Tokens & assets
  'tokens-assets': 'tokens-assets',
  'economics-staking': 'tokens-assets',
  'markets': 'tokens-assets',
  'retail': 'tokens-assets',

  // DeFi & finance
  'defi-finance': 'defi-finance',
  'insurance': 'defi-finance',
  'mev-mempool': 'defi-finance',

  // NFT, media & UI
  'nft-and-media': 'nft-media',
  'content-media': 'nft-media',
  'content-ui': 'nft-media',
  'media-ip': 'nft-media',
  'ui-kits': 'nft-media',
  'exploration-ui': 'nft-media',

  // Governance & treasury
  'governance': 'governance-treasury',
  'governance-treasury': 'governance-treasury',
  'daos-governance': 'governance-treasury',
  'coordination-work': 'governance-treasury',

  // Data, logic, protocol & interoperability
  'data-logic': 'data-logic-interop',
  'oracles': 'data-logic-interop',
  'storage': 'data-logic-interop',
  'interop-bridges': 'data-logic-interop',
  'rollups-interop': 'data-logic-interop',
  'state-genesis': 'data-logic-interop',
  'state-management': 'data-logic-interop',
  'core-protocol': 'data-logic-interop',
  'core-architecture': 'data-logic-interop',
  'execution-tooling': 'data-logic-interop',

  // Communications, integrations & developer tooling
  'comms-engagement': 'comms-integrations',
  'messaging-realtime': 'comms-integrations',
  'integrations': 'comms-integrations',
  'networking-apis': 'comms-integrations',
  'apis-devex': 'comms-integrations',
  'devex': 'comms-integrations',

  // Security, compliance & observability
  'compliance-safety': 'security-compliance-ops',
  'compliance': 'security-compliance-ops',
  'security-compliance': 'security-compliance-ops',
  'networking-security': 'security-compliance-ops',
  'analytics-obs': 'security-compliance-ops',
  'observability-ops': 'security-compliance-ops',

  // Industry & public-sector verticals
  'government': 'verticals',
  'enterprise': 'verticals',
  'sector-ledgers': 'verticals',
  'supply-chain': 'verticals',
  'energy-environment': 'verticals',
  'agriculture': 'verticals',
  'mobility': 'verticals',
};

export const ALL_MODULE_DOMAINS: readonly ModuleDomainId[] = [
  'identity-access',
  'wallets-payments',
  'tokens-assets',
  'defi-finance',
  'nft-media',
  'governance-treasury',
  'data-logic-interop',
  'comms-integrations',
  'security-compliance-ops',
  'verticals',
] as const;

export function resolveModuleDomain(rawCategory: string): ModuleDomainId {
  const slug = normalizeCategorySlug(rawCategory);
  return CATEGORY_TO_DOMAIN[slug] ?? 'data-logic-interop';
}

let cachedRawModules: RawSeedModule[] | null = null;
let cachedPresets: Record<string, EntityPreset[]> | null = null;

export function loadRawSeedModules(): RawSeedModule[] {
  if (cachedRawModules) return cachedRawModules;
  const filePath = resolveStudioDataFile('modules.seed.json');
  const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as
    | RawSeedModule[]
    | { modules?: RawSeedModule[] };
  cachedRawModules = Array.isArray(parsed) ? parsed : (parsed.modules ?? []);
  return cachedRawModules;
}

export function loadEntityPresetsMap(): Record<string, EntityPreset[]> {
  if (cachedPresets) return cachedPresets;
  const filePath = resolveStudioDataFile('module-entity-presets.json');
  const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as {
    presets?: Record<string, EntityPreset[]>;
  };
  cachedPresets = parsed.presets ?? {};
  return cachedPresets;
}
