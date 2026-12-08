// apps/frontend/src/app/api/templates/route.ts
import { NextResponse } from 'next/server';
import { promises as fs } from 'fs';
import { join } from 'path';

export const dynamic = 'force-dynamic';

type Edge = { from: string; to: string; rel: string };

type RawTemplate = {
  id: string;
  projectType: 'dapp' | 'blockchain';
  division?: 'dapps' | 'enterprise' | 'govt' | 'shared';
  gated?: boolean;
  area?: string;
  network?: 'public' | 'private';
  difficulty?: 'Starter' | 'Standard' | 'Advanced';
  category?: string;
  title: string;
  description?: string;
  tags?: string[];
  preinstalledModules?: string[];
  modules?: string[];
  edges?: Edge[];
  ui?: { pages?: string[] };
};

export type EnrichedTemplate = RawTemplate & {
  area: string;
  category: string;
  network: 'public' | 'private';
  difficulty: 'Starter' | 'Standard' | 'Advanced';
  gated: boolean;
};

type Catalog = {
  version: number;
  updatedAt: string;
  templates: RawTemplate[];
};

const GATED_TEMPLATE_IDS = new Set([
  'enterprise-cbdc-settlement',
  'enterprise-interbank-clearing',
  'enterprise-sovereign-custody',
  'enterprise-regulatory-reporting',
  'govt-national-id-registry',
  'govt-central-bank-ledger',
  'govt-customs-clearance',
  'govt-land-title-sovereign',
]);

async function readCatalog(): Promise<Catalog> {
  const candidates = [
    join(process.cwd(), 'src', 'data', 'templates.seed.json'),
    join(process.cwd(), 'apps', 'frontend', 'src', 'data', 'templates.seed.json'),
  ];
  let lastErr: unknown = null;
  for (const p of candidates) {
    try {
      const raw = await fs.readFile(p, 'utf8');
      return JSON.parse(raw) as Catalog;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr ?? new Error('templates.seed.json not found');
}

function inferArea(t: RawTemplate): string {
  if (t.area) return t.area;
  if (t.category) return t.category;
  const hay = `${t.id} ${t.title} ${(t.tags || []).join(' ')}`.toLowerCase();
  if (hay.includes('supply') || hay.includes('trace') || hay.includes('logistics')) return 'Supply Chain';
  if (hay.includes('gov') || hay.includes('procure') || hay.includes('land') || hay.includes('permit')) return 'Public Sector';
  if (hay.includes('health') || hay.includes('clinical') || hay.includes('pharma')) return 'Healthcare';
  if (hay.includes('identity') || hay.includes('kyc') || hay.includes('credential')) return 'Identity';
  if (hay.includes('finance') || hay.includes('settlement') || hay.includes('invoice') || hay.includes('defi')) return 'Finance';
  if (hay.includes('governance') || hay.includes('vote') || hay.includes('dao')) return 'Governance';
  return t.projectType === 'dapp' ? 'Applications' : 'Enterprise Networks';
}

function inferDifficulty(t: RawTemplate): 'Starter' | 'Standard' | 'Advanced' {
  if (t.difficulty) return t.difficulty;
  const count = t.preinstalledModules?.length ?? t.modules?.length ?? 0;
  if (count <= 5) return 'Starter';
  if (count <= 10) return 'Standard';
  return 'Advanced';
}

function enrichTemplate(t: RawTemplate): EnrichedTemplate {
  const area = inferArea(t);
  return {
    ...t,
    area,
    category: t.category || area,
    network: t.network || (t.projectType === 'dapp' ? 'public' : 'private'),
    difficulty: inferDifficulty(t),
    gated: Boolean(t.gated || GATED_TEMPLATE_IDS.has(t.id)),
  };
}

// GET /api/templates?projectType=&division=&area=&network=&difficulty=&q=&ids=a,b,c
export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const projectType = url.searchParams.get('projectType') as 'dapp' | 'blockchain' | null;
    const division = url.searchParams.get('division') as 'dapps' | 'enterprise' | 'govt' | null;
    const area = (url.searchParams.get('area') || '').toLowerCase();
    const network = (url.searchParams.get('network') || '').toLowerCase();
    const difficulty = (url.searchParams.get('difficulty') || '').toLowerCase();
    const q = (url.searchParams.get('q') || '').toLowerCase();
    const ids = (url.searchParams.get('ids') || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const catalog = await readCatalog();
    let list = catalog.templates.map(enrichTemplate);

    if (projectType) list = list.filter((t) => t.projectType === projectType);
    if (division) {
      list = list
        .filter((t) => !t.division || t.division === 'shared' || t.division === division)
        .sort((a, b) => {
          const aMatch = a.division === division ? 0 : 1;
          const bMatch = b.division === division ? 0 : 1;
          return aMatch - bMatch;
        });
    }
    if (area && area !== 'all') list = list.filter((t) => t.area.toLowerCase() === area);
    if (network && network !== 'all') list = list.filter((t) => t.network.toLowerCase() === network);
    if (difficulty && difficulty !== 'all') {
      list = list.filter((t) => t.difficulty.toLowerCase() === difficulty);
    }
    if (ids.length) list = list.filter((t) => ids.includes(t.id));
    if (q) {
      list = list.filter((t) => {
        const hay = [
          t.title,
          t.description || '',
          t.area,
          ...(t.tags || []),
          ...(t.ui?.pages || []),
        ]
          .join(' ')
          .toLowerCase();
        return hay.includes(q);
      });
    }

    return NextResponse.json(list, { status: 200 });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message ?? 'Unknown error' },
      { status: 500 },
    );
  }
}
