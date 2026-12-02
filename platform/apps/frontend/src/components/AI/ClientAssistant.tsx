'use client';

import dynamic from 'next/dynamic';

const Assistant = dynamic(() => import('@/components/AI/Assistant'), { ssr: false });

export default function ClientAssistant() {
  return <Assistant />;
}
