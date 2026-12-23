import { redirect } from 'next/navigation';
import { getExplorerUrl } from '@/lib/division';

export const dynamic = 'force-dynamic';

/**
 * STU-012: The /explorer path on the main host sends the reader to the
 * standalone Cerulea Explorer application. Studio holds no second Explorer.
 */
export default async function ExplorerRedirectPage({
  searchParams,
}: {
  searchParams?: Promise<{ deploymentId?: string; section?: string; q?: string }>;
}) {
  const sp = searchParams ? await searchParams : {};
  const base = getExplorerUrl().replace(/\/+$/, '');
  const params = new URLSearchParams();
  if (sp.deploymentId) params.set('deploymentId', sp.deploymentId);
  if (sp.section) params.set('section', sp.section);
  if (sp.q) params.set('q', sp.q);
  const qs = params.toString();
  redirect(qs ? `${base}?${qs}` : base);
}
