import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { callNodeRpc } from '@/lib/cerulea-node';
import { proxyToCeruleaApis } from '@/lib/cerulea-apis';

export const dynamic = 'force-dynamic';

function decodeBytes(val: unknown): string {
  if (typeof val === 'string') return val;
  if (Array.isArray(val)) {
    try {
      return Buffer.from(val as number[]).toString('utf8');
    } catch {
      return '';
    }
  }
  return '';
}

export async function GET() {
  const session = await getSession();
  if (!session?.user?.id || !session?.accessToken) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const [lenRes, logRes, apiAudit] = await Promise.all([
    callNodeRpc<number>('cerulea_getAuditLength', [null]),
    callNodeRpc<any[]>('cerulea_getAuditLog', [0, 50, null]),
    proxyToCeruleaApis<{ ok?: boolean; events?: any[]; logs?: any[] }>('/api/audit', {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${session.accessToken}`,
        'x-cerulea-device': session.deviceId || 'web-browser',
      },
    }),
  ]);

  const chainLogs =
    logRes.ok && Array.isArray(logRes.result)
      ? logRes.result.map((entry) => ({
          id: `chain-${entry.sequence ?? 0}`,
          timestamp: entry.at_millis ? new Date(Number(entry.at_millis)).toISOString() : new Date().toISOString(),
          actor: String(entry.actor ?? 'system'),
          action: decodeBytes(entry.event) || 'CHAIN_EVENT',
          resource: `${decodeBytes(entry.module) || 'runtime'} / #${entry.block ?? 0}`,
          category: decodeBytes(entry.module) || 'governance',
          status: 'success' as const,
          reason: decodeBytes(entry.reason),
        }))
      : [];

  if (chainLogs.length > 0) {
    return NextResponse.json({
      logs: chainLogs,
      total: lenRes.ok && typeof lenRes.result === 'number' ? lenRes.result : chainLogs.length,
      nodeOnline: true,
    });
  }

  if (!apiAudit.proxied) {
    return NextResponse.json(
      { error: apiAudit.error || 'Cerulea APIs unreachable', logs: [], total: 0, nodeOnline: false },
      { status: apiAudit.status }
    );
  }

  const rawEvents = Array.isArray(apiAudit.data?.events)
    ? apiAudit.data.events
    : Array.isArray(apiAudit.data?.logs)
      ? apiAudit.data.logs
      : [];

  const logs = rawEvents.map((e: any) => ({
    id: String(e.id),
    timestamp: String(e.createdAt || e.timestamp || new Date().toISOString()),
    actor: String(e.actorEmail || e.actor || e.actorId || session.user.email || 'system'),
    action: String(e.action || 'EVENT'),
    resource: String(e.resource || e.targetType || 'workspace'),
    category: String(e.category || 'workspace'),
    status: e.status === 'failure' || e.status === 'warning' ? e.status : 'success',
  }));

  return NextResponse.json({ logs, total: logs.length, nodeOnline: Boolean(logRes.ok) });
}
