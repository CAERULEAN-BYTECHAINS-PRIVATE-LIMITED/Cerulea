import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import { db } from '@/db/client';
import { apiKeys, apiRequests, projects } from '@/db/schema';

export function corsHeaders(): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-api-key',
  };
}

export function optionsResponse() {
  return new NextResponse(null, { status: 204, headers: corsHeaders() });
}

export function jsonCors(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: corsHeaders() });
}

export async function authenticatePublicRequest(
  req: NextRequest,
  requiredScope: 'read' | 'write'
): Promise<
  | { ok: true; apiKeyId: string; userId: string; projectId: string | null; scopes: string[] }
  | { ok: false; status: number; error: string }
> {
  const authHeader = req.headers.get('authorization') || '';
  const bearer = authHeader.toLowerCase().startsWith('bearer ')
    ? authHeader.slice(7).trim()
    : '';
  const rawKey = bearer || (req.headers.get('x-api-key') || '').trim();
  if (!rawKey) {
    return {
      ok: false,
      status: 401,
      error: 'Missing API key. Pass Authorization: Bearer <key> or x-api-key.',
    };
  }

  const keyHash = crypto.createHash('sha256').update(rawKey).digest('hex');
  const [row] = await db
    .select()
    .from(apiKeys)
    .where(eq(apiKeys.keyHash as any, keyHash))
    .limit(1);

  if (!row) {
    return { ok: false, status: 401, error: 'Invalid or revoked API key.' };
  }

  let scopes: string[] = ['read', 'write'];
  try {
    const parsed = JSON.parse((row as any).scopes || '[]');
    if (Array.isArray(parsed)) scopes = parsed;
  } catch {}

  if (!scopes.includes(requiredScope) && !scopes.includes('admin')) {
    return { ok: false, status: 403, error: `API key lacks "${requiredScope}" scope.` };
  }

  await db
    .update(apiKeys)
    .set({ lastUsedAt: new Date().toISOString() })
    .where(eq(apiKeys.id as any, (row as any).id));

  return {
    ok: true,
    apiKeyId: String((row as any).id),
    userId: (row as any).userId,
    projectId: (row as any).projectId || null,
    scopes,
  };
}

export async function recordApiRequest(entry: {
  apiKeyId?: string | null;
  userId: string;
  projectId?: string | null;
  deploymentId: string;
  method: string;
  endpoint: string;
  statusCode: number;
  startedAt: number;
}) {
  try {
    await db.insert(apiRequests).values({
      id: `req_${nanoid(12)}`,
      apiKeyId: entry.apiKeyId || null,
      userId: entry.userId,
      projectId: entry.projectId || null,
      deploymentId: entry.deploymentId,
      method: entry.method,
      endpoint: entry.endpoint,
      statusCode: String(entry.statusCode),
      durationMs: String(Math.max(0, Date.now() - entry.startedAt)),
    });
  } catch {}
}

export async function findDeploymentProject(
  userId: string,
  deploymentId: string,
  scopedProjectId?: string | null
) {
  const rows = await db
    .select()
    .from(projects)
    .where(eq(projects.userId as any, userId));

  for (const r of rows as any[]) {
    if (scopedProjectId && r.id !== scopedProjectId) continue;
    let bp: any = null;
    try {
      bp = typeof r.blueprint === 'string' ? JSON.parse(r.blueprint) : r.blueprint;
    } catch {}
    if (bp?.deploymentId === deploymentId || r.id === deploymentId) {
      let schemaObj: any = null;
      try {
        schemaObj = typeof r.schemaJson === 'string' ? JSON.parse(r.schemaJson) : r.schemaJson;
      } catch {}
      return { project: r, blueprint: bp, schema: schemaObj };
    }
  }
  return null;
}

export async function callNodeRpcServer<T = unknown>(
  method: string,
  params: unknown[] = []
): Promise<{ ok: true; result: T } | { ok: false; error: string }> {
  const rpcUrl = process.env.CERULEA_NODE_RPC_URL || 'http://127.0.0.1:9944';
  try {
    const res = await fetch(rpcUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    });
    const json = await res.json();
    if (json?.error) {
      return { ok: false, error: json.error.message || JSON.stringify(json.error) };
    }
    return { ok: true, result: json?.result as T };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Cerulea node unreachable' };
  }
}

export function deriveActionsFromSchema(schemaObj: any) {
  if (!Array.isArray(schemaObj?.entities)) return [];
  return schemaObj.entities.map((ent: any) => {
    const colIdent = String(ent?.name || 'record')
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '_');
    const fields = Array.isArray(ent?.fields) ? ent.fields : [];
    return {
      id: `create_${colIdent}`,
      summary: `Create a record in ${colIdent}.`,
      parameters:
        fields.length > 0
          ? fields
              .filter((f: any) => !['createdat', 'updatedat', 'created_at', 'updated_at'].includes(String(f?.name || '').toLowerCase()))
              .map((f: any) => ({
                name: String(f?.name || 'value').replace(/[^a-zA-Z0-9_]/g, '_'),
                kind: String(f?.type || 'Text'),
              }))
          : [{ name: 'id', kind: 'Text' }],
    };
  });
}
