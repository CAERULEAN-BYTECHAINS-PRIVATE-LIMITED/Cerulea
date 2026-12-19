import Link from 'next/link';
import { tExplorer } from '../../../lib/i18n';
import BlocksScreen from '../../../components/screens/BlocksScreen';
import SystemStatesScreen from '../../../components/screens/SystemStatesScreen';

export const dynamic = 'force-dynamic';

export default async function BlockDetailPage({ params }: { params: Promise<{ height: string }> }) {
  const { height } = await params;
  const apisUrl = (process.env.NEXT_PUBLIC_CERULEA_APIS_URL || process.env.CERULEA_APIS_URL || 'http://127.0.0.1:4000').replace(/\/+$/, '');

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
    <div className="exp-shell">
      <main className="exp-main">
        <div>
          <Link href="/?section=blocks" className="exp-link">
            ← {tExplorer('explorer.back', 'en')}
          </Link>
        </div>
        {fetchError ? (
          <SystemStatesScreen mode="error" />
        ) : !block ? (
          <SystemStatesScreen mode="not-found" />
        ) : (
          <BlocksScreen blocks={[block]} selectedBlock={block} />
        )}
      </main>
    </div>
  );
}
