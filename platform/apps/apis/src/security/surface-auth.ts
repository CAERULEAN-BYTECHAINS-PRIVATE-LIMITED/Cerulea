import type { IncomingMessage } from 'node:http';
import { ApiError } from '../errors.js';
import type { ApisStore, DeploymentRow } from '../db/store.js';
import type { RateLimiter } from './crypto.js';
import { sha256Hex } from './crypto.js';

export interface SurfaceKeyContext {
  config: { mode: 'local' | 'live' };
  store: ApisStore;
  authLimiter: RateLimiter;
}

const PUBLIC_SURFACE_RESOURCES = new Set([
  'description',
  'schema',
  'health',
  'console',
  'app',
  'i18n.json',
  'sw.js',
  'assets/manifest.json',
  'client.ts',
]);

/**
 * Enforces `X-Cerulea-Key` authentication, workspace scoping, revocation/expiry,
 * scope checks, per-key rate limits, and query-param refusal per SRS API-082 & SEC-019.
 */
export async function enforceSurfaceAccessKey(
  req: IncomingMessage,
  url: URL,
  ctx: SurfaceKeyContext,
  dep: DeploymentRow,
  resource: string,
  requiredScope?: string
): Promise<{ keyId: string; scopes: string[] } | null> {
  const allowQueryKey = resource === 'console' || resource === 'stream';
  const queryKey = url.searchParams.get('key') || url.searchParams.get('apiKey');
  if (queryKey && !allowQueryKey) {
    throw new ApiError(
      401,
      'ACCESS_KEY_IN_QUERY_FORBIDDEN',
      'Access keys are not accepted in query parameters on this route.',
      'Pass the access key in the X-Cerulea-Key request header.'
    );
  }

  const headerKeyRaw = req.headers['x-cerulea-key'];
  const headerKey = Array.isArray(headerKeyRaw) ? headerKeyRaw[0] : headerKeyRaw;
  const rawKey = (headerKey || (allowQueryKey ? queryKey : '') || '').trim();

  if (!rawKey) {
    if (ctx.config.mode === 'live' && !PUBLIC_SURFACE_RESOURCES.has(resource)) {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        throw new ApiError(
          401,
          'ACCESS_KEY_REQUIRED',
          'An access key is required to call this deployment surface route in live mode.',
          'Provide a valid workspace key in the X-Cerulea-Key header.'
        );
      }
    }
    return null;
  }

  const keyHash = sha256Hex(rawKey);
  const key = await ctx.store.findAccessKeyByHash(keyHash);
  if (!key) {
    throw new ApiError(401, 'ACCESS_KEY_INVALID', 'The supplied access key is invalid.', 'Generate or copy a valid key from Dashboard.');
  }
  if (key.revokedAt) {
    throw new ApiError(401, 'ACCESS_KEY_REVOKED', 'This access key has been revoked.', 'Use an active access key from Dashboard.');
  }
  if (key.expiresAt && new Date(key.expiresAt).getTime() <= Date.now()) {
    throw new ApiError(401, 'ACCESS_KEY_EXPIRED', 'This access key has expired.', 'Rotate or generate a new access key in Dashboard.');
  }
  if (key.workspaceId !== dep.workspaceId) {
    throw new ApiError(
      403,
      'ACCESS_KEY_WRONG_WORKSPACE',
      'This access key does not belong to the deployment workspace.',
      'Use an access key issued for the workspace that owns this deployment.'
    );
  }

  const scopes = JSON.parse(key.scopesJson || '[]') as string[];
  if (requiredScope && !scopes.includes('*') && !scopes.includes(requiredScope)) {
    throw new ApiError(
      403,
      'ACCESS_KEY_SCOPE_DENIED',
      `This access key lacks the required '${requiredScope}' scope.`,
      `Issue a key with '${requiredScope}' scope in Dashboard.`
    );
  }

  const rate = await ctx.authLimiter.consume(`surface_key:${key.id}`);
  if (!rate.allowed) {
    throw new ApiError(
      429,
      'ACCESS_KEY_RATE_LIMITED',
      'The access key rate limit has been exceeded.',
      'Wait for the rate-limit window to reset or raise the key limit in Dashboard.'
    );
  }

  return { keyId: key.id, scopes };
}
