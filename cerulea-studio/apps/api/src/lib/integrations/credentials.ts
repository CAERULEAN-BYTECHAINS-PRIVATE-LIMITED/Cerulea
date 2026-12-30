import { and, eq, like } from 'drizzle-orm';
import { getDb } from '../../db/client';
import { moduleEvents, projectIntegrations, projectSecrets } from '../../db/schema';
import { decryptSecret } from '../secrets';
import { LIVE_TIMEOUT_MS } from './types';

export function loadDecryptedCredentials(
  projectId: string,
  integrationId: string,
  overrides?: Record<string, string>,
): { environment: 'dev' | 'prod'; credentials: Record<string, string> } {
  const db = getDb();
  const row = db
    .select()
    .from(projectIntegrations)
    .where(
      and(
        eq(projectIntegrations.projectId, projectId),
        eq(projectIntegrations.integrationId, integrationId),
      ),
    )
    .get();

  let environment: 'dev' | 'prod' = 'dev';
  const credentials: Record<string, string> = {};

  if (row) {
    environment = row.environment === 'prod' ? 'prod' : 'dev';
    try {
      const parsed = JSON.parse(row.settingsJson || '{}') as { publicCredentials?: Record<string, string> };
      Object.assign(credentials, parsed.publicCredentials ?? {});
    } catch {
      /* ignore malformed JSON */
    }
  }

  const secretRows = db
    .select()
    .from(projectSecrets)
    .where(
      and(
        eq(projectSecrets.projectId, projectId),
        like(projectSecrets.provider, `integration:${integrationId}:%`),
      ),
    )
    .all();

  for (const s of secretRows) {
    const fieldKey = s.provider.split(':').slice(2).join(':');
    try {
      credentials[fieldKey] = decryptSecret(s);
    } catch {
      /* leave unset if key rotated */
    }
  }

  if (overrides) {
    for (const [k, v] of Object.entries(overrides)) {
      if (typeof v === 'string' && v.trim().length > 0) {
        credentials[k] = v.trim();
      }
    }
  }

  return { environment, credentials };
}

export async function fetchWithRetry(
  url: string,
  init: RequestInit,
  maxRetries = 2,
): Promise<{ res: Response; attempts: number }> {
  let attempts = 0;
  let lastErr: unknown = null;
  while (attempts <= maxRetries) {
    attempts++;
    try {
      const res = await fetch(url, {
        ...init,
        signal: AbortSignal.timeout(LIVE_TIMEOUT_MS),
      });
      if (res.status < 500 || attempts > maxRetries) {
        return { res, attempts };
      }
    } catch (err) {
      lastErr = err;
      if (attempts > maxRetries) throw err;
    }
    await new Promise((r) => setTimeout(r, 250 * attempts));
  }
  throw lastErr ?? new Error('Request failed');
}

export function logDriverEvent(
  projectId: string,
  integrationId: string,
  action: string,
  payload: Record<string, unknown>,
) {
  try {
    getDb()
      .insert(moduleEvents)
      .values({
        projectId,
        moduleId: `integration:${integrationId}`,
        action,
        actor: 'driver',
        payloadJson: JSON.stringify(payload),
        createdAt: Date.now(),
      })
      .run();
  } catch {
    /* non-fatal audit log */
  }
}
