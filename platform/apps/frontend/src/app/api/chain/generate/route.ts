import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { generateChainDeploymentBundle } from '@/lib/pallet-generator';
import { proxyToCeruleaApis } from '@/lib/cerulea-apis';
import { validateBlueprintDocument } from '@/lib/blueprint-schema';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session?.user?.id || !session.accessToken) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const projectId = typeof body?.projectId === 'string' ? body.projectId.trim() : '';
    if (!projectId) {
      return NextResponse.json({ ok: false, error: 'projectId is required.' }, { status: 400 });
    }
    const projectRes = await proxyToCeruleaApis<{ project?: { name?: string; slug?: string; blueprintJson?: string; buildStateJson?: string } }>(
      `/api/projects/${encodeURIComponent(projectId)}`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${session.accessToken}`,
          'x-cerulea-device': session.deviceId || 'web-browser',
        },
      }
    );
    if (!projectRes.ok || !projectRes.data?.project) {
      return NextResponse.json({ ok: false, error: 'Project not found.' }, { status: projectRes.status === 403 ? 403 : 404 });
    }
    const project = projectRes.data.project;
    const blueprint = project.blueprintJson ? JSON.parse(project.blueprintJson) : {};
    const buildState = project.buildStateJson ? JSON.parse(project.buildStateJson) : {};
    const selectedTarget = typeof buildState.substrate === 'string'
      ? buildState.substrate
      : buildState.substrate?.target;
    const substrate = selectedTarget ?? 'native';
    const faults = validateBlueprintDocument(blueprint);
    if (faults.length > 0) {
      return NextResponse.json({ ok: false, error: 'Saved Blueprint has validation faults.', faults }, { status: 422 });
    }
    const generated = generateChainDeploymentBundle({
      projectName: project.name,
      slug: project.slug,
      selectedModules: Array.isArray(blueprint.modules) ? blueprint.modules : [],
      blueprint,
      substrate,
    });

    return NextResponse.json({ ok: true, ...generated });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
