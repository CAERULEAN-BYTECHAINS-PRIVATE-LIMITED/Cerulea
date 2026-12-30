import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

function getConfig(req?: NextRequest) {
  const apiUrl = (
    req?.headers.get('x-cerulea-api-url') ||
    process.env.CERULEA_API_URL ||
    'http://localhost:4000'
  ).replace(/\/+$/, '');
  const deploymentId =
    req?.headers.get('x-cerulea-deployment-id') ||
    process.env.CERULEA_DEPLOYMENT_ID ||
    '';
  const projectId =
    req?.headers.get('x-cerulea-project-id') ||
    process.env.CERULEA_PROJECT_ID ||
    '';
  const apiKey =
    req?.headers.get('x-cerulea-api-key') ||
    process.env.CERULEA_API_KEY ||
    '';
  return { apiUrl, deploymentId, projectId, apiKey };
}

async function safeJson(url: string, init?: RequestInit) {
  const res = await fetch(url, { ...init, cache: 'no-store' });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, json };
}

export async function GET(req: NextRequest) {
  const cfg = getConfig(req);
  if (!cfg.deploymentId || !cfg.projectId) {
    return NextResponse.json(
      { ok: false, error: 'Missing CERULEA_DEPLOYMENT_ID or CERULEA_PROJECT_ID.' },
      { status: 400 },
    );
  }

  const headers: Record<string, string> = {};
  if (cfg.apiKey) headers['x-api-key'] = cfg.apiKey;

  try {
    const [keyCheck, tokens, balances, transfers, notifications, profiles, dbInfo] =
      await Promise.all([
        safeJson(`${cfg.apiUrl}/v1/access-keys/verify`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            rawKey: cfg.apiKey,
            projectId: cfg.projectId,
            requiredScope: 'read',
          }),
        }),
        safeJson(`${cfg.apiUrl}/v1/surface/${cfg.deploymentId}/collections/token`, { headers }),
        safeJson(`${cfg.apiUrl}/v1/surface/${cfg.deploymentId}/collections/balance`, { headers }),
        safeJson(`${cfg.apiUrl}/v1/surface/${cfg.deploymentId}/collections/transfer`, { headers }),
        safeJson(`${cfg.apiUrl}/v1/surface/${cfg.deploymentId}/collections/notification`, { headers }),
        safeJson(`${cfg.apiUrl}/v1/surface/${cfg.deploymentId}/collections/profile`, { headers }),
        safeJson(`${cfg.apiUrl}/v1/projects/${cfg.projectId}/db`, { headers }),
      ]);

    return NextResponse.json({
      ok: true,
      config: {
        apiUrl: cfg.apiUrl,
        deploymentId: cfg.deploymentId,
        projectId: cfg.projectId,
        keyMasked: cfg.apiKey ? `${cfg.apiKey.slice(0, 12)}••••${cfg.apiKey.slice(-4)}` : 'none',
      },
      keyCheck: { status: keyCheck.status, ...keyCheck.json },
      tokens: tokens.json.items ?? [],
      balances: balances.json.items ?? [],
      transfers: transfers.json.items ?? [],
      notifications: notifications.json.items ?? [],
      profiles: profiles.json.items ?? [],
      dbTables: dbInfo.json.tables ?? [],
    });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: `Could not reach Cerulea API at ${cfg.apiUrl}: ${err?.message ?? err}` },
      { status: 502 },
    );
  }
}

export async function POST(req: NextRequest) {
  const cfg = getConfig(req);
  const body = await req.json().catch(() => ({}));
  const collection = String(body.collection ?? 'transfer').trim();
  const data = (body.data ?? {}) as Record<string, unknown>;
  const key = body.key ? String(body.key) : undefined;

  try {
    const res = await safeJson(
      `${cfg.apiUrl}/v1/surface/${cfg.deploymentId}/collections/${encodeURIComponent(collection)}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': cfg.apiKey,
          'x-cerulea-role': 'owner',
        },
        body: JSON.stringify({ key, data }),
      },
    );
    return NextResponse.json(res.json, { status: res.status });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err?.message ?? String(err) }, { status: 502 });
  }
}
