'use client';

import React from 'react';
import { tDashboard } from '../lib/i18n';
import { DashboardSignInView, useDashboardAuth } from './DashboardAuthProvider';
import DashboardShell from './DashboardShell';
import PanelIndexScreen from './screens/PanelIndexScreen';

export default function DashboardIndexClient() {
  const { token } = useDashboardAuth();

  if (!token) {
    return <DashboardSignInView />;
  }

  return (
    <DashboardShell
      activePanelId="index"
      title={tDashboard('dashboard.title')}
      subtitle={tDashboard('dashboard.subtitle')}
    >
      <PanelIndexScreen />
    </DashboardShell>
  );
}
