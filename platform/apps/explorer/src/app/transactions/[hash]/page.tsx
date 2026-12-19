import Link from 'next/link';
import { tExplorer } from '../../../lib/i18n';
import TransactionsScreen from '../../../components/screens/TransactionsScreen';
import SystemStatesScreen from '../../../components/screens/SystemStatesScreen';

export const dynamic = 'force-dynamic';

export default async function TransactionDetailPage({ params }: { params: Promise<{ hash: string }> }) {
  const { hash } = await params;
  const apisUrl = (process.env.NEXT_PUBLIC_CERULEA_APIS_URL || process.env.CERULEA_APIS_URL || 'http://127.0.0.1:4000').replace(/\/+$/, '');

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
    <div className="exp-shell">
      <main className="exp-main">
        <div>
          <Link href="/?section=transactions" className="exp-link">
            ← {tExplorer('explorer.back', 'en')}
          </Link>
        </div>
        {fetchError ? (
          <SystemStatesScreen mode="error" />
        ) : !tx ? (
          <SystemStatesScreen mode="not-found" />
        ) : (
          <TransactionsScreen
            transactions={[tx]}
            bridgeMessages={[]}
            selectedTx={tx}
          />
        )}
      </main>
    </div>
  );
}
