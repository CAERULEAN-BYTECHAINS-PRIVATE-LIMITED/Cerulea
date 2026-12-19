import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { runCeruleaBridge } from '@/lib/chain-bridge';
import { proxyToCeruleaApis } from '@/lib/cerulea-apis';

export const dynamic = 'force-dynamic';

const hex = (value: unknown, bytes?: number): value is string =>
  typeof value === 'string' && /^0x(?:[0-9a-fA-F]{2})+$/.test(value)
    && (bytes === undefined || value.length === bytes * 2 + 2);
const identifier = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-z][a-z0-9_]{0,127}$/.test(value);

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session?.user?.id || !session.accessToken) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const query = req.nextUrl.searchParams;
    const projectId = query.get('projectId') ?? '';
    const deploymentId = query.get('deploymentId') ?? '';
    const collection = query.get('collection') ?? '';
    const field = query.get('field') ?? '';
    const recordKey = query.get('recordKey') ?? '';
    const primary = query.get('primary') ?? '';
    const kind = query.get('kind') ?? 'value';
    const role = query.get('role') ?? '';
    const epoch = Number(query.get('epoch') ?? '0');
    if (!projectId || !hex(deploymentId, 32) || !identifier(collection) || !identifier(field)
      || (kind === 'value' && !((hex(recordKey) && recordKey.length <= 514) || (primary.length > 0 && primary.length <= 4096)))
      || (kind === 'wrapped' && (!identifier(role) || !Number.isSafeInteger(epoch) || epoch < 1))
      || (kind !== 'value' && kind !== 'wrapped')) {
      return NextResponse.json({ ok: false, error: 'A valid secure-field read request is required.' }, { status: 400 });
    }
    const projectRes = await proxyToCeruleaApis<{ project?: { buildStateJson?: string } }>(
      `/api/projects/${encodeURIComponent(projectId)}`,
      { method: 'GET', headers: { Authorization: `Bearer ${session.accessToken}`,
        'x-cerulea-device': session.deviceId || 'web-browser' } },
    );
    if (!projectRes.ok || !projectRes.data?.project) {
      return NextResponse.json({ ok: false, error: 'Project access was refused.' }, { status: projectRes.status === 403 ? 403 : 404 });
    }
    const buildState = projectRes.data.project.buildStateJson
      ? JSON.parse(projectRes.data.project.buildStateJson) as { chainDeployment?: { deploymentId?: string; rpcUrl?: string; status?: string } }
      : {};
    const chain = buildState.chainDeployment;
    if (chain?.status !== 'active' || chain.deploymentId?.toLowerCase() !== deploymentId.toLowerCase()) {
      return NextResponse.json({ ok: false, error: 'Deployment does not belong to this project.' }, { status: 403 });
    }
    const rpc = chain.rpcUrl?.trim() ?? '';
    if (!/^http:\/\/(127\.0\.0\.1|localhost):\d{2,5}$/.test(rpc)) {
      return NextResponse.json({ ok: false, error: 'The saved chain RPC address is invalid.' }, { status: 422 });
    }
    const command = kind === 'wrapped'
      ? ['read-wrapped-field-key', '--rpc', rpc, '--deployment', deploymentId,
        '--collection', collection, '--field', field, '--role', role, '--epoch', String(epoch)]
      : ['read-sealed-field', '--rpc', rpc, '--deployment', deploymentId,
        '--collection', collection, '--field', field,
        ...(recordKey ? ['--key', recordKey] : ['--primary', primary])];
    const { parsed } = await runCeruleaBridge(command, 120_000);
    return NextResponse.json({ ok: true, ...parsed });
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error?.stderr || error?.message || 'Secure-field read failed' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session?.user?.id || !session.accessToken) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const body = await req.json();
    const projectId = body?.projectId;
    const deploymentId = body?.deploymentId;
    const collection = body?.collection;
    const field = body?.field;
    const operation = body?.operation;
    if (!identifier(collection) || !identifier(field) || typeof projectId !== 'string' || !projectId
      || !hex(deploymentId, 32)) {
      return NextResponse.json({ ok: false, error: 'A project, deployment, collection, and field are required.' }, { status: 400 });
    }
    const projectRes = await proxyToCeruleaApis<{ project?: { buildStateJson?: string } }>(
      `/api/projects/${encodeURIComponent(projectId)}`,
      { method: 'GET', headers: { Authorization: `Bearer ${session.accessToken}`,
        'x-cerulea-device': session.deviceId || 'web-browser' } },
    );
    if (!projectRes.ok || !projectRes.data?.project) {
      return NextResponse.json({ ok: false, error: 'Project access was refused.' }, { status: projectRes.status === 403 ? 403 : 404 });
    }
    const buildState = projectRes.data.project.buildStateJson
      ? JSON.parse(projectRes.data.project.buildStateJson) as { chainDeployment?: { deploymentId?: string; rpcUrl?: string; status?: string } }
      : {};
    const chain = buildState.chainDeployment;
    if (chain?.status !== 'active' || chain.deploymentId?.toLowerCase() !== deploymentId.toLowerCase()) {
      return NextResponse.json({ ok: false, error: 'Deployment does not belong to this project.' }, { status: 403 });
    }
    const rpc = chain.rpcUrl?.trim() ?? '';
    if (!/^http:\/\/(127\.0\.0\.1|localhost):\d{2,5}$/.test(rpc)) {
      return NextResponse.json({ ok: false, error: 'The saved chain RPC address is invalid.' }, { status: 422 });
    }
    const common = ['--rpc', rpc, '--deployment', deploymentId, '--collection', collection, '--field', field];
    let args: string[];
    if (operation === 'declare') {
      if (!Array.isArray(body.holders) || !body.holders.length || body.holders.length > 64 || !body.holders.every(identifier)
        || !hex(body.keyCommitment, 32)) {
        return NextResponse.json({ ok: false, error: 'Field declaration needs declared holder roles and a 32-byte key commitment.' }, { status: 400 });
      }
      args = ['configure-secure-field', ...common, '--key-commitment', body.keyCommitment,
        ...body.holders.flatMap((holder: string) => ['--holder', holder])];
    } else if (operation === 'publishKey') {
      if (!identifier(body.role) || !Number.isSafeInteger(body.epoch) || body.epoch < 1
        || !hex(body.roleKeyCommitment, 32) || !hex(body.wrappedKey) || body.wrappedKey.length > 258) {
        return NextResponse.json({ ok: false, error: 'Publishing requires a holder, epoch, role-key commitment, and bounded wrapped key.' }, { status: 400 });
      }
      args = ['publish-secure-field-key', ...common, '--role', body.role,
        '--epoch', String(body.epoch), '--role-key-commitment', body.roleKeyCommitment,
        '--wrapped-key', body.wrappedKey];
    } else if (operation === 'beginRotation') {
      if (!Array.isArray(body.holders) || !body.holders.length || body.holders.length > 64
        || !body.holders.every(identifier) || !hex(body.nextKeyCommitment, 32)) {
        return NextResponse.json({ ok: false, error: 'Rotation needs declared holders and a new key commitment.' }, { status: 400 });
      }
      args = ['begin-secure-rotation', ...common, '--next-key-commitment', body.nextKeyCommitment,
        ...body.holders.flatMap((holder: string) => ['--holder', holder])];
    } else if (operation === 'stageRotation') {
      if ((!hex(body.recordKey) || body.recordKey.length > 514)
        && (typeof body.primary !== 'string' || !body.primary || body.primary.length > 4096)) {
        return NextResponse.json({ ok: false, error: 'Staging needs a canonical record key or primary value.' }, { status: 400 });
      }
      if (!hex(body.sealed) || body.sealed.length > 131074) {
        return NextResponse.json({ ok: false, error: 'Staging needs bounded ciphertext.' }, { status: 400 });
      }
      args = ['stage-secure-rotation-value', ...common,
        ...(body.recordKey ? ['--key', body.recordKey] : ['--primary', body.primary]), '--sealed', body.sealed];
    } else if (operation === 'finishRotation') {
      args = ['finish-secure-rotation', ...common];
    } else if (operation === 'abortRotation') {
      args = ['abort-secure-rotation', ...common];
    } else {
      return NextResponse.json({ ok: false, error: 'Unknown secure-field operation.' }, { status: 400 });
    }
    const { parsed } = await runCeruleaBridge(args, 120_000);
    return NextResponse.json({ ok: true, ...parsed });
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error?.stderr || error?.message || 'Secure-field submission failed' }, { status: 500 });
  }
}
