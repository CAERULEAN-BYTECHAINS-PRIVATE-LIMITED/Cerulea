import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { callNodeRpc } from '@/lib/cerulea-node';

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
  if (!session?.user?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const [lenRes, logRes] = await Promise.all([
    callNodeRpc<number>('cerulea_getAuditLength', [null]),
    callNodeRpc<any[]>('cerulea_getAuditLog', [0, 50, null]),
  ]);

  if (logRes.ok && Array.isArray(logRes.result)) {
    const logs = logRes.result.map((entry) => ({
      id: `chain-${entry.sequence ?? 0}`,
      timestamp: entry.at_millis ? new Date(Number(entry.at_millis)).toISOString() : new Date().toISOString(),
      actor: String(entry.actor ?? 'system'),
      action: decodeBytes(entry.event) || 'CHAIN_EVENT',
      resource: `${decodeBytes(entry.module) || 'runtime'} / #${entry.block ?? 0}`,
      category: decodeBytes(entry.module) || 'governance',
      status: 'success' as const,
      reason: decodeBytes(entry.reason),
    }));

    return NextResponse.json({
      logs,
      total: lenRes.ok && typeof lenRes.result === 'number' ? lenRes.result : logs.length,
      nodeOnline: true,
    });
  }

  // Fallback stub logs when cerulea-node is offline
  const logs = [
    { id: '1', actor: session.user.email, action: 'user.login', resource: 'User', category: 'auth', status: 'success', timestamp: new Date().toISOString() },
    { id: '2', actor: session.user.email, action: 'project.create', resource: 'Project', category: 'deployment', status: 'success', timestamp: new Date(Date.now() - 300000).toISOString() },
    { id: '3', actor: session.user.email, action: 'blueprint.save', resource: 'Project', category: 'deployment', status: 'success', timestamp: new Date(Date.now() - 600000).toISOString() },
  ];

  return NextResponse.json({ logs, total: logs.length, nodeOnline: false });
}
