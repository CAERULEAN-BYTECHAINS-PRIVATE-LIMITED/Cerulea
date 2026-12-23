import { headers } from 'next/headers';
import ExplorerClient, { type ExplorerHostTheme, type ExplorerStats } from '../components/ExplorerClient';
import { EXPLORER_NAV, type ExplorerSection } from '../lib/verify';

export const dynamic = 'force-dynamic';

export default async function ExplorerHomePage({
  searchParams,
}: {
  searchParams: Promise<{ section?: string; q?: string; deploymentId?: string }>;
}) {
  const { section = 'overview', q = '', deploymentId = 'public' } = await searchParams;
  const apisUrl = (process.env.NEXT_PUBLIC_CERULEA_APIS_URL || process.env.CERULEA_APIS_URL || 'http://127.0.0.1:4000').replace(/\/+$/, '');
  const hdrs = await headers();
  const host = hdrs.get('host') || 'explorer.cerulea.io';

  let health: { ok: boolean; mode?: string } | null = null;
  let hostTheme: ExplorerHostTheme | null = null;
  let stats: ExplorerStats | null = null;

  try {
    const [healthRes, themeRes, statsRes] = await Promise.all([
      fetch(`${apisUrl}/api/health`, { cache: 'no-store' }),
      fetch(`${apisUrl}/api/explorer/theme?host=${encodeURIComponent(host)}`, { cache: 'no-store' }),
      fetch(`${apisUrl}/api/explorer/stats`, { cache: 'no-store' }),
    ]);
    if (healthRes.ok) health = (await healthRes.json()) as { ok: boolean; mode?: string };
    if (themeRes.ok) {
      const tJson = (await themeRes.json()) as { theme?: ExplorerHostTheme };
      hostTheme = tJson.theme ?? null;
    }
    if (statsRes.ok) stats = (await statsRes.json()) as ExplorerStats;
  } catch {
    health = null;
  }

  const validSection = EXPLORER_NAV.some((item) => item.id === section)
    ? (section as ExplorerSection)
    : 'overview';

  return (
    <ExplorerClient
      apisUrl={apisUrl}
      initialSection={validSection}
      initialQuery={q}
      initialDeploymentId={deploymentId}
      initialHealth={health}
      initialHostTheme={hostTheme}
      initialStats={stats}
    />
  );
}
