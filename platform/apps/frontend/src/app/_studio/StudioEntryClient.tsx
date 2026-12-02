'use client';

import dynamic from 'next/dynamic';

const StudioEntry = dynamic(() => import('./StudioEntry'), { ssr: false });

export default function StudioEntryClient() {
  return <StudioEntry />;
}
