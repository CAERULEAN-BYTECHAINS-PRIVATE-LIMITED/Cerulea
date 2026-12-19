import Link from 'next/link';
import { CERULEA_THEMES } from '../../../../../../packages/ui-tokens/src/index';
import { tExplorer } from '../../../lib/i18n';

export const dynamic = 'force-dynamic';

export default async function TransactionDetailPage({ params }: { params: Promise<{ hash: string }> }) {
  const { hash } = await params;
  const apisUrl = (process.env.NEXT_PUBLIC_CERULEA_APIS_URL || process.env.CERULEA_APIS_URL || 'http://127.0.0.1:4000').replace(/\/+$/, '');
  const tokens = CERULEA_THEMES.light;

  let tx: Record<string, unknown> | null = null;
  let fetchError = false;

  try {
    const res = await fetch(`${apisUrl}/api/explorer/transactions/${encodeURIComponent(hash)}`, { cache: 'no-store' });
    if (res.ok) {
      const json = (await res.json()) as Record<string, unknown>;
      if (json.found !== false && typeof json.hash === 'string') {
        tx = json;
      }
    } else {
      fetchError = true;
    }
  } catch {
    fetchError = true;
  }

  return (
    <div style={{ minHeight: '100vh', background: tokens.background, color: tokens.textPrimary, padding: '2rem clamp(1.25rem, 3vw, 2.5rem)' }}>
      <main style={{ maxWidth: 1120, margin: '0 auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
          <h1 style={{ margin: 0, fontSize: 22, color: tokens.accent }}>
            {tExplorer('explorer.title', 'en')} — {tExplorer('explorer.nav.transactions', 'en')}
          </h1>
          <Link href="/?section=transactions" style={{ color: tokens.accent, fontWeight: 600, textDecoration: 'none', fontSize: 14 }}>
            ← {tExplorer('explorer.back', 'en')}
          </Link>
        </div>

        <section style={{ padding: '1.5rem', borderRadius: 12, border: `1px solid ${tokens.border}`, background: tokens.surface, display: 'grid', gap: '0.75rem', fontSize: 14 }}>
          {fetchError ? (
            <div style={{ color: '#DC2626' }}>
              <strong>{tExplorer('explorer.error.title', 'en')}</strong>
              <p style={{ margin: '0.25rem 0 0' }}>{tExplorer('explorer.error.fix', 'en')}</p>
            </div>
          ) : !tx ? (
            <p style={{ margin: 0, color: tokens.textSecondary }}>{tExplorer('explorer.empty', 'en')}</p>
          ) : (
            <>
              <div><strong>{tExplorer('explorer.col.hash', 'en')}:</strong> <code>{String(tx.hash)}</code></div>
              <div>
                <strong>{tExplorer('explorer.col.actor', 'en')}:</strong>{' '}
                <Link href={`/?section=accounts&q=${encodeURIComponent(String(tx.actor ?? ''))}`} style={{ color: tokens.accent }}>
                  {String(tx.actor ?? 'system')}
                </Link>
              </div>
              <div><strong>{tExplorer('explorer.col.action', 'en')}:</strong> {String(tx.action ?? '')}</div>
              <div><strong>{tExplorer('explorer.col.class', 'en')}:</strong> {String(tx.class ?? 'routine')}</div>
              <div><strong>{tExplorer('explorer.col.domain', 'en')}:</strong> {String(tx.domain ?? 'system')}</div>
              <div><strong>{tExplorer('explorer.col.block', 'en')}:</strong> <Link href={`/blocks/${encodeURIComponent(String(tx.block ?? 0))}`} style={{ color: tokens.accent }}>#{String(tx.block ?? 0)}</Link></div>
              <div><strong>{tExplorer('explorer.col.status', 'en')}:</strong> {String(tx.status ?? 'finalized')}</div>
              <div><strong>{tExplorer('explorer.tx.inclusionProof', 'en')}:</strong> <code>{JSON.stringify(tx.inclusionProof ?? {})}</code></div>
              <div><strong>{tExplorer('explorer.tx.linkedEvents', 'en')}:</strong> <code>{JSON.stringify(tx.linkedEvents ?? [])}</code></div>
            </>
          )}
        </section>
      </main>
    </div>
  );
}
