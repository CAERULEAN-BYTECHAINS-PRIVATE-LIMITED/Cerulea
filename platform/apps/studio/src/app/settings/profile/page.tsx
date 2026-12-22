import { DashboardSettingsScreen, PublicAppShell } from '@/components/screens';

export default function ProfileSettingsPage() {
  return (
    <PublicAppShell subtitle="Profile">
      <div style={{ maxWidth: 1080, margin: '0 auto' }}>
        <DashboardSettingsScreen />
      </div>
    </PublicAppShell>
  );
}
