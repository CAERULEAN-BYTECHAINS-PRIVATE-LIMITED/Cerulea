import crypto from 'node:crypto';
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

/**
 * Sliding-window in-memory rate limiter keyed on network address or credential digest (SEC-014, SEC-015).
 */
export class FixedWindowRateLimiter {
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
