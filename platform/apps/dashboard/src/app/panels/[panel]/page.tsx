import Link from 'next/link';
import { DASHBOARD_PANELS, fetchDashboardEndpoint } from '../../../lib/panels';

export const dynamic = 'force-dynamic';

export default async function PanelPage({ params }: { params: Promise<{ panel: string }> }) {
  const { panel: panelId } = await params;
  const panel = DASHBOARD_PANELS.find((p) => p.id === panelId) ?? DASHBOARD_PANELS[0];
  const health = await fetchDashboardEndpoint<{ ok: boolean; service: string; mode: string; database: string }>('/api/health');

  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', maxWidth: 1080, margin: '0 auto', padding: '2rem 1rem' }}>
      <nav style={{ marginBottom: '1.5rem' }}>
        <Link href="/" style={{ color: '#004AAD', textDecoration: 'none', fontWeight: 600 }}>
          ← All 15 Dashboard Panels
        </Link>
      </nav>
      <h1 style={{ color: '#004AAD', marginBottom: '0.25rem' }}>{panel.label}</h1>
      <p style={{ color: '#475569', marginTop: 0 }}>{panel.summary}</p>

      {!health.ok ? (
        <div style={{ padding: '1rem', border: '1px solid #DC2626', borderRadius: 8, background: '#FEF2F2', color: '#991B1B' }}>
          <strong>{health.error?.message}</strong>
          <p style={{ marginBottom: 0 }}>{health.error?.fix}</p>
        </div>
      ) : (
        <div style={{ padding: '1rem', border: '1px solid #D8E2EE', borderRadius: 8, background: '#F6F9FC' }}>
          <div>Service: {health.data?.service} ({health.data?.mode} mode)</div>
          <div>Database: {health.data?.database}</div>
        </div>
      )}
    </main>
  );
}
