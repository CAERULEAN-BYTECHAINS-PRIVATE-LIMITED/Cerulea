import { notFound } from 'next/navigation';
import type { ChainSlug } from '@cerulea/types';
import { getChainConfig, isValidChain } from '@/lib/chains';
import ChainProviders from './ChainProviders';
import ExplorerNav from '@/components/ExplorerNav';

interface ChainLayoutProps {
  children: React.ReactNode;
  params: { chain: string };
}

export async function generateStaticParams() {
  return [{ chain: 'public' }, { chain: 'private' }];
}

export default function ChainLayout({ children, params }: ChainLayoutProps) {
  if (!isValidChain(params.chain)) notFound();
  // Ensure dynamic chain config resolves cleanly
  getChainConfig(params.chain);

  return (
    <ChainProviders chain={params.chain as ChainSlug}>
      <ExplorerNav />
      <main style={{ minHeight: 'calc(100vh - 64px)' }}>
        {children}
      </main>
    </ChainProviders>
  );
}
