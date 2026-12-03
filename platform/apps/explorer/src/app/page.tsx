import Link from 'next/link';

/**
 * The 9 Explorer navigation items in SRS order (EXP-002).
 */
export const EXPLORER_NAV = [
  { id: 'overview', label: 'Overview', href: '/' },
  { id: 'blocks', label: 'Blocks', href: '/?section=blocks' },
  { id: 'transactions', label: 'Transactions', href: '/?section=transactions' },
  { id: 'records', label: 'Records', href: '/?section=records' },
  { id: 'accounts', label: 'Accounts', href: '/?section=accounts' },
  { id: 'contracts', label: 'Contracts', href: '/?section=contracts' },
  { id: 'validators', label: 'Validators', href: '/?section=validators' },
  { id: 'governance', label: 'Governance', href: '/?section=governance' },
  { id: 'verify', label: 'Verify', href: '/?section=verify' },
] as const;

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

  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', maxWidth: 1080, margin: '0 auto', padding: '1.5rem 1rem' }}>
      <header style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #D8E2EE', paddingBottom: '1rem', marginBottom: '1.5rem' }}>
        <div>
          <h1 style={{ color: '#004AAD', margin: 0 }}>Cerulea Explorer</h1>
          <div style={{ fontSize: 13, color: '#475569' }}>
            {health?.ok ? `Connected to Cerulea APIs (${health.mode ?? 'local'} mode)` : 'Waiting for Cerulea APIs on port 4000'}
          </div>
        </div>
        <form action="/" method="GET" style={{ display: 'flex', gap: '0.5rem' }}>
          <input
            name="q"
            defaultValue={q}
            placeholder="Block, transaction, record, or account"
            style={{ padding: '0.5rem 0.75rem', border: '1px solid #D8E2EE', borderRadius: 6, minWidth: 280 }}
          />
          <button type="submit" style={{ padding: '0.5rem 1rem', background: '#004AAD', color: '#FFFFFF', border: 'none', borderRadius: 6, cursor: 'pointer' }}>
            Search
          </button>
        </form>
      </header>

      <nav style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1.5rem' }}>
        {EXPLORER_NAV.map((item) => (
          <Link
            key={item.id}
            href={item.href}
            style={{
              padding: '0.4rem 0.75rem',
              borderRadius: 6,
              textDecoration: 'none',
              fontSize: 14,
              fontWeight: 600,
              background: section === item.id ? '#004AAD' : '#F6F9FC',
              color: section === item.id ? '#FFFFFF' : '#0B1220',
            }}
          >
            {item.label}
          </Link>
        ))}
      </nav>

      <section style={{ padding: '1.25rem', border: '1px solid #D8E2EE', borderRadius: 8, background: '#FFFFFF' }}>
        <h2 style={{ marginTop: 0, textTransform: 'capitalize' }}>{section}</h2>
        <p style={{ color: '#475569', marginBottom: 0 }}>
          {q
            ? `Search query "${q}" is routed to live Cerulea APIs chain queries. No sample data is rendered.`
            : 'Live chain surface. Start Cerulea APIs and the Cerulea node to stream blocks, transactions, records, and inclusion proofs.'}
        </p>
      </section>
    </main>
  );
}
