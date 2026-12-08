import { redirect } from 'next/navigation';
import { getExplorerUrl } from '@/lib/division';

export const dynamic = 'force-dynamic';

/**
 * STU-012: The /explorer path on the main host sends the reader to the
 * standalone Cerulea Explorer application. Studio holds no second Explorer.
 */
export default function ExplorerRedirectPage() {
  redirect(getExplorerUrl());
}
