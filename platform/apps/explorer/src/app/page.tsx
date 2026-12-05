import ExplorerClient, { EXPLORER_NAV, type ExplorerSection } from '../components/ExplorerClient';

export { EXPLORER_NAV };
export const dynamic = 'force-dynamic';

export default async function ExplorerHomePage({
  searchParams,
}: {
  searchParams: Promise<{ section?: string; q?: string }>;
}) {
  const { section = 'overview', q = '' } = await searchParams;
  const apisUrl = (process.env.NEXT_PUBLIC_CERULEA_APIS_URL || process.env.CERULEA_APIS_URL || 'http://127.0.0.1:4000').replace(/\/+$/, '');

  let health: { ok: boolean; mode?: string } | null = null;
  try {
    const res = await fetch(`${apisUrl}/api/health`, { cache: 'no-store' });
    if (res.ok) health = (await res.json()) as { ok: boolean; mode?: string };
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
      initialHealth={health}
    />
  );
}
