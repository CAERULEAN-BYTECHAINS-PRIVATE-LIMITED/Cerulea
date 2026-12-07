import Link from 'next/link';
import { CERULEA_THEMES } from '../../../../packages/ui-tokens/src/index';
import { tExplorer } from '../lib/i18n';

export default function ExplorerNotFound() {
  const theme = CERULEA_THEMES.light;
  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', maxWidth: 640, margin: '4rem auto', padding: '2rem', background: theme.surface, border: `1px solid ${theme.border}`, borderRadius: 10 }}>
      <h1 style={{ color: theme.accent, marginTop: 0 }}>{tExplorer('explorer.notFound.title')}</h1>
      <p style={{ color: theme.textSecondary }}>{tExplorer('explorer.notFound.body')}</p>
      <Link href="/" style={{ display: 'inline-block', padding: '0.5rem 1rem', borderRadius: 6, background: theme.accent, color: '#FFFFFF', textDecoration: 'none', fontWeight: 600 }}>
        {tExplorer('explorer.notFound.action')}
      </Link>
    </main>
  );
}
