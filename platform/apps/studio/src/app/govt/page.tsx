import React, { Suspense } from 'react';
import { StudioWorkspaceScreen } from '@/components/screens/StudioWorkspaceScreen';
import { LoadingState } from '@/components/screens/SharedStates';

export const dynamic = 'force-dynamic';

export default function GovtPage() {
  return (
    <Suspense fallback={<LoadingState message="Loading Government Studio..." />}>
      <StudioWorkspaceScreen />
    </Suspense>
  );
}
