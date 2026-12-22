import React, { Suspense } from 'react';
import { StudioWorkspaceScreen } from '@/components/screens/StudioWorkspaceScreen';
import { LoadingState } from '@/components/screens/SharedStates';

export const dynamic = 'force-dynamic';

export default function StudioPage() {
  return (
    <Suspense fallback={<LoadingState message="Loading Cerulea Studio..." />}>
      <StudioWorkspaceScreen />
    </Suspense>
  );
}
