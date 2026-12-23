import crypto from 'node:crypto';
import { Redis } from 'ioredis';
import { SignJWT, jwtVerify } from 'jose';

const SCRYPT_KEYLEN = 64;
const SCRYPT_COST = 16384;
const SCRYPT_BLOCK_SIZE = 8;
const SCRYPT_PARALLEL = 1;

export function hashPasswordScrypt(password: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.scrypt(
      password,
      salt,
      SCRYPT_KEYLEN,
      { N: SCRYPT_COST, r: SCRYPT_BLOCK_SIZE, p: SCRYPT_PARALLEL },
      (err, derivedKey) => {
        if (err) return reject(err);
        resolve(`scrypt$${salt}$${derivedKey.toString('hex')}`);
      }
    );
  });
}

export function verifyPasswordScrypt(password: string, stored: string): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const parts = stored.split('$');
    if (parts.length !== 3 || parts[0] !== 'scrypt') {
      return resolve(false);
    }
    const [, salt, hexHash] = parts;
    const expected = Buffer.from(hexHash, 'hex');
    crypto.scrypt(
      password,
      salt,
      expected.length,
      { N: SCRYPT_COST, r: SCRYPT_BLOCK_SIZE, p: SCRYPT_PARALLEL },
      (err, derivedKey) => {
        if (err) return reject(err);
        if (derivedKey.length !== expected.length) return resolve(false);
        resolve(crypto.timingSafeEqual(derivedKey, expected));
      }
    );
  });
}

/**
 * Verifies scrypt verifiers and performs one-time verification for legacy bcrypt verifiers
 * carried from production (API-012).
 */
export async function verifyPasswordWithMigration(
  password: string,
  stored: string
): Promise<{ valid: boolean; needsRehash: boolean }> {
  if (stored.startsWith('scrypt$')) {
    return { valid: await verifyPasswordScrypt(password, stored), needsRehash: false };
  }
  if (/^\$2[aby]\$\d{2}\$/.test(stored)) {
    try {
      const mod = (await import('bcrypt')) as { compare?: (p: string, h: string) => Promise<boolean>; default?: { compare: (p: string, h: string) => Promise<boolean> } };
      const cmp = mod.compare ?? mod.default?.compare;
      if (cmp) {
        const valid = await cmp(password, stored);
        return { valid, needsRehash: valid };
      }
    } catch {
      // bcrypt package not installed in this environment
    }
  }
  return { valid: false, needsRehash: false };
}

export function isStrongPassword(password: string): boolean {
  if (password.length < 12) return false;
  const hasLower = /[a-z]/.test(password);
  const hasUpper = /[A-Z]/.test(password);
  const hasDigit = /\d/.test(password);
  const hasSymbol = /[^A-Za-z0-9]/.test(password);
  return hasLower && hasUpper && hasDigit && hasSymbol;
}

// ─── RFC 6238 TOTP (SHA-1, 6 digits, 30s period) ───────────────────────────────

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function generateBase32Secret(byteLength = 20): string {
  const bytes = crypto.randomBytes(byteLength);
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function decodeBase32(secret: string): Buffer {
  const cleaned = secret.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of cleaned) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function computeTotpCode(secret: string, step: number): string {
  const key = decodeBase32(secret);
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(step));
  const hmac = crypto.createHmac('sha1', key).update(msg).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(binary % 1_000_000).padStart(6, '0');
}

/**
 * Verifies a 6-digit TOTP code against a +/-1 drift window and enforces
 * strictly increasing time step (API-011: refuses same or earlier step).
 */
export function verifyTotpStep(
  secret: string,
  code: string,
  lastUsedStep: number,
  nowMs = Date.now()
): { valid: boolean; matchedStep?: number } {
  if (!/^\d{6}$/.test(code)) return { valid: false };
  const currentStep = Math.floor(nowMs / 1000 / 30);
  for (const delta of [-1, 0, 1]) {
    const candidateStep = currentStep + delta;
    if (candidateStep <= lastUsedStep) continue;
    const expected = computeTotpCode(secret, candidateStep);
    if (crypto.timingSafeEqual(Buffer.from(code), Buffer.from(expected))) {
      return { valid: true, matchedStep: candidateStep };
    }
  }
  return { valid: false };
}

export function generateRecoveryCodes(count = 8): string[] {
  return Array.from({ length: count }, () =>
    `${crypto.randomBytes(3).toString('hex')}-${crypto.randomBytes(3).toString('hex')}`
  );
}

// ─── Tokens & Hashing ──────────────────────────────────────────────────────────

export const BLUEPRINT_DOMAIN = 'cerulea.blueprint.v1';
export const BLUEPRINT_ADDRESS_VERSION = 1;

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
    let word = 0n;
    for (let j = 0; j < 8; j++) word |= BigInt(block[i * 8 + j]) << BigInt(j * 8);
    m[i] = word;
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

/**
 * Pure RFC 7693 BLAKE2b-256 hex digest matching Rust `sp_crypto_hashing::blake2_256`.
 */
export function blake2b256Hex(input: string | Uint8Array): string {
  const bytes = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  const h = [...BLAKE2B_IV];
  h[0] ^= 0x01010020n; // fanout=1, depth=1, digestLen=32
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
  const out = Buffer.alloc(32);
  for (let i = 0; i < 4; i++) {
    let w = h[i];
    for (let j = 0; j < 8; j++) {
      out[i * 8 + j] = Number(w & 0xffn);
      w >>= 8n;
    }
  }
  return out.toString('hex');
}

/**
 * Domain-separated Blueprint content address using BLAKE2b-256 matching the
 * chain's hash function, domain separator (`cerulea.blueprint.v1`), and
 * address version byte (`0x01`) from `cerulea-blueprint/src/address.rs`.
 * Note: for exact byte-for-byte parity with chain SCALE-encoded addresses,
 * callers should prefer the authoritative hash returned by `cerulea-blueprint`.
 */
function sortArrayByKey(arr: unknown[], keys: string[]): unknown[] {
  return [...arr].sort((a, b) => {
    const ka = keyOfItem(a, keys);
    const kb = keyOfItem(b, keys);
    return ka < kb ? -1 : ka > kb ? 1 : 0;
  });
}

function keyOfItem(item: unknown, keys: string[]): string {
  if (item && typeof item === 'object' && !Array.isArray(item)) {
    const rec = item as Record<string, unknown>;
    const parts = keys
      .map((k) => rec[k])
      .filter((v) => v !== undefined && v !== null)
      .map((v) => String(v));
    if (parts.length > 0) return parts.join('\u0000');
  }
  return canonicalJsonStringify(item);
}

/**
 * Mirror `cerulea-blueprint::address::canonicalise` on JSON Blueprint documents (`BLP-004`, `BLP-031`):
 * - Normalizes `meta.substrate` to `'Native'` so delivery target never alters model identity.
 * - Sorts all unordered sets deterministically while keeping ordered sequences (e.g. `effects`, `compensation`, `stages`) intact.
 */
function canonicalizeBlueprintObject(input: unknown): unknown {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return input;
  }
  const src = input as Record<string, unknown>;
  const out: Record<string, unknown> = { ...src };

  if (src.meta && typeof src.meta === 'object' && !Array.isArray(src.meta)) {
    out.meta = { ...(src.meta as Record<string, unknown>), substrate: 'Native' };
  }
  if (Array.isArray(src.types)) out.types = sortArrayByKey(src.types, ['id', 'name']);
  if (Array.isArray(src.collections)) {
    out.collections = sortArrayByKey(
      src.collections.map((col) => {
        if (!col || typeof col !== 'object' || Array.isArray(col)) return col;
        const c = { ...(col as Record<string, unknown>) };
        if (Array.isArray(c.indexes)) c.indexes = sortArrayByKey(c.indexes, ['name', 'id']);
        return c;
      }),
      ['id', 'name']
    );
  }
  if (Array.isArray(src.encrypted_fields)) {
    out.encrypted_fields = sortArrayByKey(
      src.encrypted_fields.map((p) => {
        if (!p || typeof p !== 'object' || Array.isArray(p)) return p;
        const policy = { ...(p as Record<string, unknown>) };
        if (Array.isArray(policy.key_holders)) policy.key_holders = sortArrayByKey(policy.key_holders, []);
        return policy;
      }),
      ['collection', 'field']
    );
  }
  if (src.identities && typeof src.identities === 'object' && !Array.isArray(src.identities)) {
    const id = { ...(src.identities as Record<string, unknown>) };
    if (Array.isArray(id.units)) id.units = sortArrayByKey(id.units, ['id', 'name']);
    if (Array.isArray(id.roles)) {
      id.roles = sortArrayByKey(
        id.roles.map((r) => {
          if (!r || typeof r !== 'object' || Array.isArray(r)) return r;
          const role = { ...(r as Record<string, unknown>) };
          if (Array.isArray(role.requires)) role.requires = sortArrayByKey(role.requires, []);
          return role;
        }),
        ['id', 'name']
      );
    }
    if (Array.isArray(id.credentials)) id.credentials = sortArrayByKey(id.credentials, ['id', 'name']);
    if (Array.isArray(id.delegations)) {
      id.delegations = sortArrayByKey(
        id.delegations.map((d) => {
          if (!d || typeof d !== 'object' || Array.isArray(d)) return d;
          const del = { ...(d as Record<string, unknown>) };
          if (Array.isArray(del.scope)) del.scope = sortArrayByKey(del.scope, []);
          return del;
        }),
        ['id', 'name']
      );
    }
    out.identities = id;
  }
  if (Array.isArray(src.permissions)) {
    out.permissions = sortArrayByKey(src.permissions, ['role', 'collection', 'action']);
  } else if (src.permissions && typeof src.permissions === 'object') {
    const perm = { ...(src.permissions as Record<string, unknown>) };
    if (Array.isArray(perm.entries)) {
      perm.entries = sortArrayByKey(
        perm.entries.map((e) => {
          if (!e || typeof e !== 'object' || Array.isArray(e)) return e;
          const entry = { ...(e as Record<string, unknown>) };
          if (Array.isArray(entry.purposes)) entry.purposes = sortArrayByKey(entry.purposes, []);
          return entry;
        }),
        ['role', 'collection', 'action']
      );
    }
    out.permissions = perm;
  }
  if (src.rules && typeof src.rules === 'object' && !Array.isArray(src.rules)) {
    const rules = { ...(src.rules as Record<string, unknown>) };
    if (Array.isArray(rules.invariants)) rules.invariants = sortArrayByKey(rules.invariants, ['id', 'name']);
    if (Array.isArray(rules.preconditions)) rules.preconditions = sortArrayByKey(rules.preconditions, ['id', 'name']);
    out.rules = rules;
  } else if (Array.isArray(src.rules)) {
    out.rules = sortArrayByKey(src.rules, ['id', 'name']);
  }
  if (Array.isArray(src.actions)) {
    out.actions = sortArrayByKey(
      src.actions.map((a) => {
        if (!a || typeof a !== 'object' || Array.isArray(a)) return a;
        const act = { ...(a as Record<string, unknown>) };
        if (Array.isArray(act.emits)) act.emits = sortArrayByKey(act.emits, []);
        if (Array.isArray(act.roles)) act.roles = sortArrayByKey(act.roles, []);
        if (Array.isArray(act.preconditions)) act.preconditions = sortArrayByKey(act.preconditions, []);
        return act;
      }),
      ['id', 'name']
    );
  }
  if (Array.isArray(src.workflows)) {
    out.workflows = sortArrayByKey(
      src.workflows.map((w) => {
        if (!w || typeof w !== 'object' || Array.isArray(w)) return w;
        const wf = { ...(w as Record<string, unknown>) };
        if (Array.isArray(wf.states)) wf.states = sortArrayByKey(wf.states, ['id', 'name']);
        if (Array.isArray(wf.transitions)) {
          wf.transitions = sortArrayByKey(
            wf.transitions.map((t) => {
              if (!t || typeof t !== 'object' || Array.isArray(t)) return t;
              const tr = { ...(t as Record<string, unknown>) };
              if (Array.isArray(tr.roles)) tr.roles = sortArrayByKey(tr.roles, []);
              return tr;
            }),
            ['id', 'name']
          );
        }
        if (Array.isArray(wf.timers)) wf.timers = sortArrayByKey(wf.timers, ['id', 'name']);
        if (Array.isArray(wf.deadlines)) wf.deadlines = sortArrayByKey(wf.deadlines, ['id', 'name']);
        return wf;
      }),
      ['id', 'name']
    );
  }
  if (Array.isArray(src.events)) {
    out.events = sortArrayByKey(
      src.events.map((e) => {
        if (!e || typeof e !== 'object' || Array.isArray(e)) return e;
        const ev = { ...(e as Record<string, unknown>) };
        if (Array.isArray(ev.subscribers)) ev.subscribers = sortArrayByKey(ev.subscribers, []);
        return ev;
      }),
      ['id', 'name']
    );
  }
  if (Array.isArray(src.views)) {
    out.views = sortArrayByKey(
      src.views.map((v) => {
        if (!v || typeof v !== 'object' || Array.isArray(v)) return v;
        const vw = { ...(v as Record<string, unknown>) };
        if (Array.isArray(vw.purposes)) vw.purposes = sortArrayByKey(vw.purposes, []);
        if (Array.isArray(vw.roles)) vw.roles = sortArrayByKey(vw.roles, []);
        return vw;
      }),
      ['id', 'name']
    );
  }
  if (src.integrations && typeof src.integrations === 'object' && !Array.isArray(src.integrations)) {
    const intg = { ...(src.integrations as Record<string, unknown>) };
    if (Array.isArray(intg.feeds)) intg.feeds = sortArrayByKey(intg.feeds, ['id', 'name']);
    if (Array.isArray(intg.bridges)) intg.bridges = sortArrayByKey(intg.bridges, ['id', 'name']);
    if (Array.isArray(intg.triggers)) intg.triggers = sortArrayByKey(intg.triggers, ['id', 'name']);
    if (Array.isArray(intg.providers)) intg.providers = sortArrayByKey(intg.providers, ['id', 'name']);
    out.integrations = intg;
  }
  if (src.governance && typeof src.governance === 'object' && !Array.isArray(src.governance)) {
    const gov = { ...(src.governance as Record<string, unknown>) };
    if (gov.authority && typeof gov.authority === 'object' && !Array.isArray(gov.authority)) {
      const auth = { ...(gov.authority as Record<string, unknown>) };
      if (Array.isArray(auth.roles)) auth.roles = sortArrayByKey(auth.roles, []);
      gov.authority = auth;
    }
    if (Array.isArray(gov.quorum)) gov.quorum = sortArrayByKey(gov.quorum, ['class']);
    out.governance = gov;
  }
  if (Array.isArray(src.blocks)) out.blocks = sortArrayByKey(src.blocks, ['id', 'name']);
  if (src.economics && typeof src.economics === 'object' && !Array.isArray(src.economics)) {
    const econ = { ...(src.economics as Record<string, unknown>) };
    if (Array.isArray(econ.sheets)) econ.sheets = sortArrayByKey(econ.sheets, ['collection']);
    if (Array.isArray(econ.amounts)) econ.amounts = sortArrayByKey(econ.amounts, ['action']);
    if (Array.isArray(econ.limits)) econ.limits = sortArrayByKey(econ.limits, ['role']);
    if (econ.commercial && typeof econ.commercial === 'object' && !Array.isArray(econ.commercial)) {
      const comm = { ...(econ.commercial as Record<string, unknown>) };
      if (comm.revenue && typeof comm.revenue === 'object' && !Array.isArray(comm.revenue)) {
        const rev = { ...(comm.revenue as Record<string, unknown>) };
        if (Array.isArray(rev.tiers)) rev.tiers = sortArrayByKey(rev.tiers, ['name']);
        comm.revenue = rev;
      }
      econ.commercial = comm;
    }
    out.economics = econ;
  }
  if (src.composition && typeof src.composition === 'object' && !Array.isArray(src.composition)) {
    const comp = { ...(src.composition as Record<string, unknown>) };
    if (Array.isArray(comp.outcomes)) {
      comp.outcomes = sortArrayByKey(
        comp.outcomes.map((o) => {
          if (!o || typeof o !== 'object' || Array.isArray(o)) return o;
          const item = { ...(o as Record<string, unknown>) };
          if (Array.isArray(item.module_ids)) item.module_ids = sortArrayByKey(item.module_ids, []);
          return item;
        }),
        ['id', 'name']
      );
    }
    if (Array.isArray(comp.modules)) comp.modules = sortArrayByKey(comp.modules, ['id', 'name']);
    if (Array.isArray(comp.links)) comp.links = sortArrayByKey(comp.links, []);
    if (Array.isArray(comp.contributions)) comp.contributions = sortArrayByKey(comp.contributions, []);
    out.composition = comp;
  }
  return out;
}

export function blueprintContentAddress(blueprint: unknown): string {
  const prefix = Buffer.concat([
    Buffer.from(BLUEPRINT_DOMAIN, 'utf8'),
    Buffer.from([BLUEPRINT_ADDRESS_VERSION]),
  ]);
  const normalized = canonicalizeBlueprintObject(blueprint);
  const payload = Buffer.from(canonicalJsonStringify(normalized), 'utf8');
  return blake2b256Hex(Buffer.concat([prefix, payload]));
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function canonicalHash(obj: unknown): string {
  const canonical = canonicalJsonStringify(obj);
  return sha256Hex(canonical);
}

function canonicalJsonStringify(val: unknown): string {
  if (val === null || typeof val !== 'object') {
    return JSON.stringify(val);
  }
  if (Array.isArray(val)) {
    return `[${val.map(canonicalJsonStringify).join(',')}]`;
  }
  const entries = Object.entries(val as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJsonStringify(v)}`).join(',')}}`;
}

export interface AccessTokenClaims {
  sub: string;
  email: string;
  sid: string;
  deviceHash: string;
  networkGroup: string;
  isOperator: boolean;
}

export async function signAccessToken(
  claims: AccessTokenClaims,
  secret: string
): Promise<string> {
  const key = new TextEncoder().encode(secret);
  return new SignJWT({
    email: claims.email,
    sid: claims.sid,
    deviceHash: claims.deviceHash,
    networkGroup: claims.networkGroup,
    isOperator: claims.isOperator,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(claims.sub)
    .setIssuedAt()
    .setExpirationTime('15m')
    .sign(key);
}

export async function verifyAccessToken(
  token: string,
  secret: string
): Promise<AccessTokenClaims | null> {
  try {
    const key = new TextEncoder().encode(secret);
    const { payload } = await jwtVerify(token, key);
    if (!payload.sub || typeof payload.sid !== 'string') return null;
    return {
      sub: payload.sub,
      email: String(payload.email ?? ''),
      sid: payload.sid,
      deviceHash: String(payload.deviceHash ?? ''),
      networkGroup: String(payload.networkGroup ?? ''),
      isOperator: Boolean(payload.isOperator),
    };
  } catch {
    return null;
  }
}

/**
 * Resolves the connection's network address and group, trusting X-Forwarded-For
 * only when the immediate socket peer is in `trustedProxies` (SEC-014, API-015).
 */
export function resolveNetworkAddress(
  socketRemoteAddr: string | undefined,
  forwardedForHeader: string | string[] | undefined,
  trustedProxies: string[]
): { address: string; networkGroup: string } {
  const peer = (socketRemoteAddr || '127.0.0.1').replace(/^::ffff:/, '');
  let clientIp = peer;
  if (trustedProxies.includes(peer) && forwardedForHeader) {
    const raw = Array.isArray(forwardedForHeader) ? forwardedForHeader[0] : forwardedForHeader;
    const first = raw.split(',')[0]?.trim();
    if (first) clientIp = first.replace(/^::ffff:/, '');
  }
  const networkGroup = clientIp.includes(':')
    ? clientIp.split(':').slice(0, 3).join(':')
    : clientIp.split('.').slice(0, 3).join('.');
  return { address: clientIp, networkGroup };
}

export interface RateLimiter {
  consume(
    key: string,
    nowMs?: number
  ): Promise<{ allowed: boolean; retryAfterSec: number }> | { allowed: boolean; retryAfterSec: number };
  close?(): Promise<void>;
}

/**
 * Sliding-window in-memory rate limiter keyed on network address or credential digest (SEC-014, SEC-015).
 */
export class FixedWindowRateLimiter implements RateLimiter {
  private buckets = new Map<string, { count: number; resetAt: number }>();

  constructor(private readonly maxRequests: number, private readonly windowMs: number) {}

  consume(key: string, nowMs = Date.now()): { allowed: boolean; retryAfterSec: number } {
    const bucket = this.buckets.get(key);
    if (!bucket || nowMs >= bucket.resetAt) {
      this.buckets.set(key, { count: 1, resetAt: nowMs + this.windowMs });
      return { allowed: true, retryAfterSec: 0 };
    }
    if (bucket.count >= this.maxRequests) {
      return {
        allowed: false,
        retryAfterSec: Math.max(1, Math.ceil((bucket.resetAt - nowMs) / 1000)),
      };
    }
    bucket.count += 1;
    return { allowed: true, retryAfterSec: 0 };
  }
}

const REDIS_FIXED_WINDOW_LUA = `
local current = redis.call('INCR', KEYS[1])
if current == 1 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
end
local ttl = redis.call('PTTL', KEYS[1])
if ttl < 0 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
  ttl = tonumber(ARGV[1])
end
return { current, ttl }
`;

/**
 * Redis-backed fixed-window rate limiter using atomic Lua INCR + PEXPIRE (SEC-014, SEC-015).
 */
export class RedisFixedWindowRateLimiter implements RateLimiter {
  private redis: Redis;
  private readonly ownsClient: boolean;

  constructor(
    private readonly maxRequests: number,
    private readonly windowMs: number,
    redisOrUrl: string | Redis,
    private readonly keyPrefix = 'cerulea:rl:'
  ) {
    if (typeof redisOrUrl === 'string') {
      this.redis = new Redis(redisOrUrl, {
        maxRetriesPerRequest: 3,
        enableReadyCheck: true,
      });
      this.ownsClient = true;
    } else {
      this.redis = redisOrUrl;
      this.ownsClient = false;
    }
  }

  async consume(key: string): Promise<{ allowed: boolean; retryAfterSec: number }> {
    const redisKey = `${this.keyPrefix}${key}`;
    const res = (await this.redis.eval(
      REDIS_FIXED_WINDOW_LUA,
      1,
      redisKey,
      String(this.windowMs)
    )) as [number | string, number | string];
    const current = Number(res[0]);
    const ttlMs = Math.max(1, Number(res[1]));
    if (current > this.maxRequests) {
      return {
        allowed: false,
        retryAfterSec: Math.max(1, Math.ceil(ttlMs / 1000)),
      };
    }
    return { allowed: true, retryAfterSec: 0 };
  }

  async close(): Promise<void> {
    if (this.ownsClient) {
      await this.redis.quit();
    }
  }
}

export function createRateLimiter(
  mode: 'local' | 'live',
  maxRequests: number,
  windowMs: number,
  redisUrl: string | null
): RateLimiter {
  if (mode === 'live') {
    if (!redisUrl) {
      throw new Error('Live mode requires REDIS_URL for RedisFixedWindowRateLimiter (API-066).');
    }
    return new RedisFixedWindowRateLimiter(maxRequests, windowMs, redisUrl);
  }
  if (redisUrl) {
    return new RedisFixedWindowRateLimiter(maxRequests, windowMs, redisUrl);
  }
  return new FixedWindowRateLimiter(maxRequests, windowMs);
}
