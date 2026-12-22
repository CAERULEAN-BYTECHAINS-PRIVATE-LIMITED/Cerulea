import React from 'react';
import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth';
import { SidebarAppShell, DASHBOARD_NAV_GROUPS } from '@/components/screens/StudioAppShell';

export const dynamic = 'force-dynamic';

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session?.accessToken) {
    redirect('/api/auth/force-signout?next=%2Fauth%2Flogin%3Fnext%3D%2Fdashboard');
  }

  return (
    <SidebarAppShell subtitle="Operations" groups={DASHBOARD_NAV_GROUPS} topbarTitle="Cerulea Dashboard">
      {children}
    </SidebarAppShell>
  );
}
