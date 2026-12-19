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

const BLAKE2B_IV: readonly bigint[] = [
  0x6a09e667f3bcc908n, 0xbb67ae8584caa73bn,
  0x3c6ef372fe94f82bn, 0xa54ff53a5f1d36f1n,
  0x510e527fade682d1n, 0x9b05688c2b3e6c1fn,
  0x1f83d9abfb41bd6bn, 0x5be0cd19137e2179n,
];
const BLAKE2B_SIGMA: readonly (readonly number[])[] = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
  [14, 10, 4, 8, 9, 15, 13, 6, 1, 12, 0, 2, 11, 7, 5, 3],
  [11, 8, 12, 0, 5, 2, 15, 13, 10, 14, 3, 6, 7, 1, 9, 4],
  [7, 9, 3, 1, 13, 12, 11, 14, 2, 6, 5, 10, 4, 0, 15, 8],
  [9, 0, 5, 7, 2, 4, 10, 15, 14, 1, 11, 12, 6, 8, 3, 13],
  [2, 12, 6, 10, 0, 11, 8, 3, 4, 13, 7, 5, 15, 14, 1, 9],
  [12, 5, 1, 15, 14, 13, 4, 10, 0, 7, 6, 3, 9, 2, 8, 11],
  [13, 11, 7, 14, 12, 1, 3, 9, 5, 0, 15, 4, 8, 6, 2, 10],
  [6, 15, 14, 9, 11, 3, 0, 8, 12, 2, 13, 7, 1, 4, 10, 5],
  [10, 2, 8, 4, 7, 6, 1, 5, 15, 11, 9, 14, 3, 12, 13, 0],
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
  [14, 10, 4, 8, 9, 15, 13, 6, 1, 12, 0, 2, 11, 7, 5, 3],
];
const MASK64 = 0xffffffffffffffffn;
const rotr64 = (x: bigint, n: number): bigint => ((x >> BigInt(n)) | (x << BigInt(64 - n))) & MASK64;

function blake2bCompress(h: bigint[], block: Uint8Array, t: bigint, last: boolean): void {
  const m = new Array<bigint>(16);
  for (let i = 0; i < 16; i++) {
    let w = 0n;
    for (let j = 0; j < 8; j++) w |= BigInt(block[i * 8 + j]) << BigInt(j * 8);
    m[i] = w;
  }
  const v = [...h, ...BLAKE2B_IV];
  v[12] ^= t & MASK64;
  v[13] ^= (t >> 64n) & MASK64;
  if (last) v[14] ^= MASK64;

  const mix = (a: number, b: number, c: number, d: number, x: bigint, y: bigint) => {
    v[a] = (v[a] + v[b] + x) & MASK64;
    v[d] = rotr64(v[d] ^ v[a], 32);
    v[c] = (v[c] + v[d]) & MASK64;
    v[b] = rotr64(v[b] ^ v[c], 24);
    v[a] = (v[a] + v[b] + y) & MASK64;
    v[d] = rotr64(v[d] ^ v[a], 16);
    v[c] = (v[c] + v[d]) & MASK64;
    v[b] = rotr64(v[b] ^ v[c], 63);
  };

  for (let r = 0; r < 12; r++) {
    const s = BLAKE2B_SIGMA[r];
    mix(0, 4, 8, 12, m[s[0]], m[s[1]]);
    mix(1, 5, 9, 13, m[s[2]], m[s[3]]);
    mix(2, 6, 10, 14, m[s[4]], m[s[5]]);
    mix(3, 7, 11, 15, m[s[6]], m[s[7]]);
    mix(0, 5, 10, 15, m[s[8]], m[s[9]]);
    mix(1, 6, 11, 12, m[s[10]], m[s[11]]);
    mix(2, 7, 8, 13, m[s[12]], m[s[13]]);
    mix(3, 4, 9, 14, m[s[14]], m[s[15]]);
  }
  for (let i = 0; i < 8; i++) h[i] = (h[i] ^ v[i] ^ v[i + 8]) & MASK64;
}

/** Pure browser RFC 7693 BLAKE2b-256 hex digest matching Rust `blake2_256`. */
export function blake2b256Hex(bytes: Uint8Array): string {
  const h = [...BLAKE2B_IV];
  h[0] ^= 0x01010020n;
  const block = new Uint8Array(128);
  let offset = 0;
  while (offset + 128 < bytes.length) {
    block.set(bytes.subarray(offset, offset + 128), 0);
    offset += 128;
    blake2bCompress(h, block, BigInt(offset), false);
  }
  block.fill(0);
  const rem = bytes.length - offset;
  block.set(bytes.subarray(offset, bytes.length), 0);
  blake2bCompress(h, block, BigInt(offset + rem), true);
  const out = new Uint8Array(32);
  for (let i = 0; i < 4; i++) {
    let w = h[i];
    for (let j = 0; j < 8; j++) {
      out[i * 8 + j] = Number(w & 0xffn);
      w >>= 8n;
    }
  }
  return bytesToHex(out);
}

function concatBytes(a: Uint8Array, b: Uint8Array): Uint8Array {
  const out = new Uint8Array(a.length + b.length);
  out.set(a, 0);
  out.set(b, a.length);
  return out;
}

/**
 * Independently verifies a record against a committed block state root in the
 * browser using BLAKE2b-256 and domain-separated APIs directional proofs
 * (`cerulea.record.leaf.v1:` / `cerulea.record.node.v1:`) (`EXP-010`).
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
  const payloadBytes = encoder.encode(JSON.stringify(parsed));
  const siblings = siblingsInput
    .map((s) => s.trim().replace(/^0x/i, '').toLowerCase())
    .filter((s) => /^[0-9a-f]{64}$/.test(s));

  // 1. Fold BLAKE2b-256 (chain proof format)
  let blakeCurrent = blake2b256Hex(payloadBytes);
  for (const sib of siblings) {
    const pairHex = [blakeCurrent, sib].sort().join('');
    blakeCurrent = blake2b256Hex(hexToBytes(pairHex));
  }
  const blakeRoot = `0x${blakeCurrent}`;

  // 2. Fold domain-separated SHA-256 (Cerulea APIs proof format)
  const leafPrefix = encoder.encode('cerulea.record.leaf.v1:');
  const nodePrefix = encoder.encode('cerulea.record.node.v1:');
  let apiCurrent = bytesToHex(await crypto.subtle.digest('SHA-256', concatBytes(leafPrefix, payloadBytes) as BufferSource));
  for (const sib of siblings) {
    const [left, right] = [apiCurrent, sib].sort();
    const pair = concatBytes(nodePrefix, concatBytes(hexToBytes(left), hexToBytes(right)));
    apiCurrent = bytesToHex(await crypto.subtle.digest('SHA-256', pair as BufferSource));
  }
  const apiRoot = `0x${apiCurrent}`;

  const expected = stateRootInput.trim().toLowerCase();
  if (!expected) {
    return {
      valid: false,
      computedRoot: blakeRoot,
      reason: `Computed BLAKE2b-256 root ${blakeRoot}. Enter the committed block state root to compare.`,
    };
  }

  const normalizedExpected = expected.startsWith('0x') ? expected : `0x${expected}`;
  if (blakeRoot === normalizedExpected) {
    return {
      valid: true,
      computedRoot: blakeRoot,
      reason: `Inclusion proof verified (BLAKE2b-256) against committed root ${normalizedExpected}.`,
    };
  }
  if (apiRoot === normalizedExpected) {
    return {
      valid: true,
      computedRoot: apiRoot,
      reason: `Inclusion proof verified (domain-separated record proof) against committed root ${normalizedExpected}.`,
    };
  }
  return {
    valid: false,
    computedRoot: blakeRoot,
    reason: `Computed BLAKE2b-256 root ${blakeRoot} does not match committed root ${normalizedExpected}.`,
  };
}

/**
 * Contract source verification requires a real compiler output (`EXP-010`).
 * Never reports arbitrary JSON hashing as a verified contract compile.
 */
export async function verifyContractSourceInBrowser(
  sourceJson: string,
  expectedHashInput: string
): Promise<{ valid: boolean; computedHash: string; reason: string }> {
  try {
    JSON.parse(sourceJson || '{}');
  } catch {
    return {
      valid: false,
      computedHash: '',
      reason: 'Invalid contract Blueprint JSON. Provide valid source JSON.',
    };
  }
  const expected = expectedHashInput.trim().replace(/^0x/i, '').toLowerCase();
  if (!expected) {
    return {
      valid: false,
      computedHash: '',
      reason: 'Enter the deployed contract code hash and run verification through a real Cerulea APIs compile.',
    };
  }
  return {
    valid: false,
    computedHash: '',
    reason: 'Contract source verification requires a real compile (WASM/EVM/Blueprint). Submit this source to Cerulea APIs compiler verification rather than hashing raw JSON in the browser.',
  };
}
