// apps/frontend/src/app/page.tsx
import { headers } from 'next/headers';
import StudioEntryClient from '@/app/_studio/StudioEntryClient';
import DivisionChooser from '@/components/studio/DivisionChooser';

// Your existing landing component:
import Landing from '@/components/landing/Hero';

type SearchParams = { [key: string]: string | string[] | undefined };

export default async function Home({
  searchParams,
}: {
  searchParams?: Promise<SearchParams> | SearchParams;
}) {
  const hdrs = await headers();
  const host = hdrs.get('host') ?? '';
  const divisionHeader = hdrs.get('x-cerulea-division');
  const isStudioHost =
    host.startsWith('studio.') ||
    host.includes('studio.localhost') ||
    host.includes('studio.lvh.me');

  const resolvedSearchParams = searchParams ? await searchParams : undefined;
  const forceStudio = !!(resolvedSearchParams && 'studio' in resolvedSearchParams);
  const divisionParam =
    typeof resolvedSearchParams?.division === 'string' ? resolvedSearchParams.division : undefined;
  const hasProject =
    typeof resolvedSearchParams?.project === 'string' && resolvedSearchParams.project.length > 0;

  if (isStudioHost || forceStudio) {
    if (!divisionHeader && !divisionParam && !hasProject && !forceStudio) {
      return <DivisionChooser />;
    }
    return <StudioEntryClient />;
  }

  return <Landing />;
}
