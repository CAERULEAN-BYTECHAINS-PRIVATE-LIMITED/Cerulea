import { redirect } from 'next/navigation';
import { getExplorerUrl } from '@/lib/division';

export const dynamic = 'force-dynamic';

/**
 * STU-012: Forwards any /explorer/* subpath on Studio to the standalone
 * Cerulea Explorer application without hosting a second Explorer.
 */
export default async function ExplorerSubpathRedirect({
  params,
}: {
  params: Promise<{ slug: string[] }>;
}) {
  const { slug } = await params;
  const base = getExplorerUrl().replace(/\/+$/, '');
  const subpath = Array.isArray(slug) ? slug.map(encodeURIComponent).join('/') : '';
  redirect(subpath ? `${base}/${subpath}` : base);
}
