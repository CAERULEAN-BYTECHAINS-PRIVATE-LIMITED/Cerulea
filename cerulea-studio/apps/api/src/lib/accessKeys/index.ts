import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import { getDb } from '../../db/client';
import { accessKeys } from '../../db/schema';

/**
 * SRS Scoped Access Keys (`API-082`, `DSH-009`, `STU-136`).
 * - Master key uses scope `["*"]` granting full access across a project/deployment.
 * - Narrower keys can restrict to `["read"]`, `["write"]`, `["delete"]`, or `["collection:<name>"]`.
 * - Enforces instant revocation, expiry, project scoping, and per-key sliding-window rate limits.
 */

export function hashAccessKey(raw: string): string {
  return crypto.createHash('sha256').update(raw, 'utf8').digest('hex');
}

export function generateRawAccessKey(): { rawKey: string; keyPrefix: string; keyHash: string } {
  const rawKey = `ck_live_${crypto.randomBytes(24).toString('hex')}`;
  const keyPrefix = `${rawKey.slice(0, 12)}••••••••${rawKey.slice(-4)}`;
  const keyHash = hashAccessKey(rawKey);
  return { rawKey, keyPrefix, keyHash };
}

// Per-key sliding-window request timestamps (1 minute)
const rateBuckets = new Map<string, number[]>();

function checkRateLimit(keyId: string, limitPerMin: number): boolean {
  const now = Date.now();
  const windowStart = now - 60_000;
  const list = (rateBuckets.get(keyId) ?? []).filter((ts) => ts >= windowStart);
  if (list.length >= limitPerMin) {
    rateBuckets.set(keyId, list);
    return false;
  }
  list.push(now);
  rateBuckets.set(keyId, list);
  return true;
}

export function scopeAllows(scopes: string[], requiredScope: string, collection?: string): boolean {
  if (scopes.includes('*') || scopes.includes('admin')) return true;
  if (scopes.includes(requiredScope)) return true;
  if (collection && (scopes.includes(`collection:${collection}`) || scopes.includes(`collection:${collection}:${requiredScope}`))) {
    return true;
  }
  return false;
}

export interface VerifyKeyResult {
  ok: boolean;
  status: number;
  code?: string;
  error?: string;
  keyId?: string;
  projectId?: string | null;
  scopes?: string[];
}

export async function verifyAccessKey(input: {
  rawKey: string;
  projectId?: string | null;
  requiredScope?: string;
  collection?: string;
}): Promise<VerifyKeyResult> {
  const raw = (input.rawKey || '').trim();
  if (!raw) {
    return { ok: false, status: 401, code: 'MISSING_KEY', error: 'API key is required.' };
  }

  const db = getDb();
  const keyHash = hashAccessKey(raw);
  const [row] = await db.select().from(accessKeys).where(eq(accessKeys.keyHash, keyHash));
  if (!row) {
    return { ok: false, status: 401, code: 'INVALID_KEY', error: 'Invalid API key.' };
  }

  if (row.revokedAt !== null) {
    return { ok: false, status: 403, code: 'KEY_REVOKED', error: 'This API key has been revoked.' };
  }

  const now = Date.now();
  if (row.expiresAt !== null && now > row.expiresAt) {
    return { ok: false, status: 403, code: 'KEY_EXPIRED', error: 'This API key has expired.' };
  }

  if (row.projectId && input.projectId && row.projectId !== input.projectId) {
    return { ok: false, status: 403, code: 'PROJECT_MISMATCH', error: 'API key is not scoped to this project.' };
  }

  let scopes: string[] = ['*'];
  try {
    const parsed = JSON.parse(row.scopesJson);
    if (Array.isArray(parsed)) scopes = parsed.map(String);
  } catch {
    scopes = ['*'];
  }

  const requiredScope = input.requiredScope ?? 'read';
  if (!scopeAllows(scopes, requiredScope, input.collection)) {
    return {
      ok: false,
      status: 403,
      code: 'INSUFFICIENT_SCOPE',
      error: `API key lacks required scope '${requiredScope}'.`,
    };
  }

  if (!checkRateLimit(row.id, Math.max(1, row.rateLimitPerMin || 120))) {
    return {
      ok: false,
      status: 429,
      code: 'RATE_LIMITED',
      error: `Rate limit exceeded (${row.rateLimitPerMin} req/min).`,
    };
  }

  // Update usage count & last used timestamp
  await db.update(accessKeys)
    .set({ usageCount: (row.usageCount || 0) + 1, lastUsedAt: now, updatedAt: now })
    .where(eq(accessKeys.id, row.id));

  return { ok: true, status: 200, keyId: row.id, projectId: row.projectId, scopes };
}
