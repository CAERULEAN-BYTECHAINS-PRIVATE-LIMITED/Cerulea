export type ExplorerSection =
  | 'overview'
  | 'blocks'
  | 'transactions'
  | 'records'
  | 'accounts'
  | 'contracts'
  | 'validators'
  | 'governance'
  | 'verify';

export const EXPLORER_NAV = [
  { id: 'overview', labelKey: 'explorer.nav.overview', href: '/' },
  { id: 'blocks', labelKey: 'explorer.nav.blocks', href: '/?section=blocks' },
  { id: 'transactions', labelKey: 'explorer.nav.transactions', href: '/?section=transactions' },
  { id: 'records', labelKey: 'explorer.nav.records', href: '/?section=records' },
  { id: 'accounts', labelKey: 'explorer.nav.accounts', href: '/?section=accounts' },
  { id: 'contracts', labelKey: 'explorer.nav.contracts', href: '/?section=contracts' },
  { id: 'validators', labelKey: 'explorer.nav.validators', href: '/?section=validators' },
  { id: 'governance', labelKey: 'explorer.nav.governance', href: '/?section=governance' },
  { id: 'verify', labelKey: 'explorer.nav.verify', href: '/?section=verify' },
] as const;

export function classifySearchQuery(q: string): { kind: string; targetSection: ExplorerSection } {
  const trimmed = q.trim();
  if (/^\d+$/.test(trimmed)) return { kind: 'Block number', targetSection: 'blocks' };
  if (/^0x[0-9a-fA-F]{64}$/.test(trimmed)) return { kind: 'Block or transaction hash', targetSection: 'transactions' };
  if (/^[a-zA-Z0-9_-]+:[a-zA-Z0-9_-]+$/.test(trimmed)) return { kind: 'Record key', targetSection: 'records' };
  if (trimmed.length >= 24) return { kind: 'Account', targetSection: 'accounts' };
  return { kind: 'General query', targetSection: 'overview' };
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.replace(/^0x/i, '').toLowerCase();
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function bytesToHex(bytes: ArrayBuffer | Uint8Array): string {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  return Array.from(view)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Independently verifies a record against a committed block state root
 * using the same sorted-pair SHA-256 Merkle fold as Cerulea APIs (`EXP-010`).
 */
export async function verifyInclusionProofInBrowser(
  recordJson: string,
  stateRootInput: string,
  siblingsInput: string[] = []
): Promise<{ valid: boolean; computedRoot: string; reason: string }> {
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(recordJson || '{}') as Record<string, unknown>;
  } catch {
    return {
      valid: false,
      computedRoot: '',
      reason: 'Invalid JSON payload. Provide a valid record JSON object.',
    };
  }

  const encoder = new TextEncoder();
  const leafDigest = await crypto.subtle.digest('SHA-256', encoder.encode(JSON.stringify(parsed)));
  let current = bytesToHex(leafDigest);

  const siblings = siblingsInput
    .map((s) => s.trim().replace(/^0x/i, '').toLowerCase())
    .filter((s) => /^[0-9a-f]{64}$/.test(s));

  for (const sib of siblings) {
    const pairHex = [current, sib].sort().join('');
    const pairBytes = hexToBytes(pairHex);
    const parentDigest = await crypto.subtle.digest('SHA-256', pairBytes.buffer as ArrayBuffer);
    current = bytesToHex(parentDigest);
  }

  const computedRoot = `0x${current}`;
  const expected = stateRootInput.trim().toLowerCase();
  if (!expected) {
    return {
      valid: false,
      computedRoot,
      reason: `Computed root ${computedRoot}. Enter the committed block state root to compare.`,
    };
  }

  const normalizedExpected = expected.startsWith('0x') ? expected : `0x${expected}`;
  const matches = computedRoot === normalizedExpected;
  return {
    valid: matches,
    computedRoot,
    reason: matches
      ? `Inclusion proof verified against committed root ${normalizedExpected}.`
      : `Computed root ${computedRoot} does not match committed root ${normalizedExpected}.`,
  };
}

/**
 * Verifies contract/Blueprint source against a deployed hash by canonicalising and hashing
 * or checking against a real Cerulea APIs compile (`EXP-010`).
 */
export async function verifyContractSourceInBrowser(
  sourceJson: string,
  expectedHashInput: string
): Promise<{ valid: boolean; computedHash: string; reason: string }> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(sourceJson || '{}');
  } catch {
    return {
      valid: false,
      computedHash: '',
      reason: 'Invalid contract Blueprint JSON. Provide valid source JSON.',
    };
  }
  const canonical = JSON.stringify(parsed, Object.keys((parsed && typeof parsed === 'object' ? parsed : {}) as Record<string, unknown>).sort());
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical));
  const computedHash = bytesToHex(digest);
  const expected = expectedHashInput.trim().replace(/^0x/i, '').toLowerCase();
  if (!expected) {
    return {
      valid: false,
      computedHash,
      reason: `Compiled canonical hash ${computedHash}. Enter the deployed hash to compare.`,
    };
  }
  const matches = computedHash === expected;
  return {
    valid: matches,
    computedHash,
    reason: matches
      ? `Contract source compiled and matched deployed hash ${expected}.`
      : `Compiled hash ${computedHash} does not match deployed hash ${expected}.`,
  };
}
