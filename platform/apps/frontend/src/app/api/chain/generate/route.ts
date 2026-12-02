import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { generateStandaloneChainProject } from '@/lib/pallet-generator';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session?.user?.id) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const generated = generateStandaloneChainProject({
      projectName: body?.projectName,
      slug: body?.slug,
      selectedModules: Array.isArray(body?.selectedModules) ? body.selectedModules : [],
      blueprint: body?.blueprint ?? null,
    });

    return NextResponse.json({ ok: true, ...generated });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
