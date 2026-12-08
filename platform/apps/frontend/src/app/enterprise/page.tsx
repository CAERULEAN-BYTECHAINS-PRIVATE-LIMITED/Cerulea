import { headers } from 'next/headers';
import StudioEntryClient from '@/app/_studio/StudioEntryClient';
import DivisionLanding from '@/components/division/DivisionLanding';
import { isStudioHostHeader } from '@/lib/division';

export const dynamic = 'force-dynamic';

export default async function EnterpriseDivisionPage() {
  const hdrs = await headers();
  const host = hdrs.get('host') ?? '';
  if (isStudioHostHeader(host)) {
    return <StudioEntryClient />;
  }
  return <DivisionLanding division="enterprise" />;
}
