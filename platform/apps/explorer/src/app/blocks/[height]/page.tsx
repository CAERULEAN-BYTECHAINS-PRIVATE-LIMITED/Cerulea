import Link from 'next/link';
import { CERULEA_THEMES } from '../../../../../../packages/ui-tokens/src/index';
import { tExplorer } from '../../../lib/i18n';

export const dynamic = 'force-dynamic';

export default async function BlockDetailPage({ params }: { params: Promise<{ height: string }> }) {
  const { height } = await params;
  const apisUrl = (process.env.NEXT_PUBLIC_CERULEA_APIS_URL || process.env.CERULEA_APIS_URL || 'http://127.0.0.1:4000').replace(/\/+$/, '');
  const tokens = CERULEA_THEMES.light;

  let block: Record<string, unknown> | null = null;
  let fetchError = false;

  try {
    const res = await fetch(`${apisUrl}/api/explorer/blocks/${encodeURIComponent(height)}`, { cache: 'no-store' });
    if (res.ok) {
      const json = (await res.json()) as Record<string, unknown>;
      if (json.found !== false && (typeof json.height === 'number' || typeof json.hash === 'string')) {
        block = json;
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
            {tExplorer('explorer.title', 'en')} — {tExplorer('explorer.col.height', 'en')} #{height}
          </h1>
          <Link href="/?section=blocks" style={{ color: tokens.accent, fontWeight: 600, textDecoration: 'none', fontSize: 14 }}>
            ← {tExplorer('explorer.back', 'en')}
          </Link>
        </div>

        <section style={{ padding: '1.5rem', borderRadius: 12, border: `1px solid ${tokens.border}`, background: tokens.surface, display: 'grid', gap: '0.75rem', fontSize: 14 }}>
          {fetchError ? (
            <div style={{ color: '#DC2626' }}>
              <strong>{tExplorer('explorer.error.title', 'en')}</strong>
              <p style={{ margin: '0.25rem 0 0' }}>{tExplorer('explorer.error.fix', 'en')}</p>
            </div>
          ) : !block ? (
            <p style={{ margin: 0, color: tokens.textSecondary }}>{tExplorer('explorer.empty', 'en')}</p>
          ) : (
            <>
              <div><strong>{tExplorer('explorer.col.height', 'en')}:</strong> {String(block.height)}</div>
              <div><strong>{tExplorer('explorer.col.hash', 'en')}:</strong> <code>{String(block.hash ?? '')}</code></div>
              <div><strong>{tExplorer('explorer.col.author', 'en')}:</strong> {String(block.author ?? 'validator-1')}</div>
              <div><strong>{tExplorer('explorer.col.slotRank', 'en')}:</strong> {String(block.slotRank ?? 1)}</div>
              <div><strong>{tExplorer('explorer.col.txCount', 'en')}:</strong> {String(block.txCount ?? 0)}</div>
              <div><strong>{tExplorer('explorer.col.commitWeight', 'en')}:</strong> {String(block.commitWeight ?? 100)}%</div>
              <div><strong>{tExplorer('explorer.col.timestamp', 'en')}:</strong> {String(block.timestamp ?? '')}</div>
              <div><strong>{tExplorer('explorer.col.committee', 'en')}:</strong> {Array.isArray(block.committee) ? block.committee.join(', ') : ''}</div>
              <div><strong>{tExplorer('explorer.col.domainRoots', 'en')}:</strong> {Array.isArray(block.domainRoots) ? block.domainRoots.map((r) => String(r)).join(', ') : ''}</div>
            </>
          )}
        </section>
      </main>
    </div>
  );
}
