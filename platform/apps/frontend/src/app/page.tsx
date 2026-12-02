// apps/frontend/src/app/page.tsx
import { headers } from 'next/headers';
import StudioEntryClient from '@/app/_studio/StudioEntryClient';

// Your existing landing component:
import Landing from '@/components/landing/Hero'; // <- adjust if your landing uses a different entry

type SearchParams = { [key: string]: string | string[] | undefined };

export default async function Home({
  searchParams,
}: {
  searchParams?: Promise<SearchParams> | SearchParams;
}) {
  const hdrs = await headers();
  const host = hdrs.get('host') ?? '';
  const isStudioHost =
    host.startsWith('studio.') ||
    host.includes('studio.localhost') ||
    host.includes('studio.lvh.me');

  const resolvedSearchParams = searchParams ? await searchParams : undefined;
  // Dev override: http://localhost:3000/?studio=1
  const forceStudio = !!(resolvedSearchParams && ('studio' in resolvedSearchParams));

  if (isStudioHost || forceStudio) {
    return <StudioEntryClient />; // mounts the full Studio Shell
  }

  // Regular marketing / landing page for everything else
  return <Landing />;
}
