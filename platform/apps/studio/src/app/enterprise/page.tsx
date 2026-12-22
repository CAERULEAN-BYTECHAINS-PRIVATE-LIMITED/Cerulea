import React, { Suspense } from 'react';
import { StudioWorkspaceScreen } from '@/components/screens/StudioWorkspaceScreen';
import { LoadingState } from '@/components/screens/SharedStates';

export const dynamic = 'force-dynamic';

export default function EnterprisePage() {
  return (
    <Suspense fallback={<LoadingState message="Loading Enterprise Studio..." />}>
      <StudioWorkspaceScreen />
    </Suspense>
  );
}
