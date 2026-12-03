import Link from 'next/link';
import { DASHBOARD_PANELS } from '../lib/panels';

export default function DashboardIndexPage() {
  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', maxWidth: 1080, margin: '0 auto', padding: '2rem 1rem' }}>
      <header style={{ marginBottom: '2rem', borderBottom: '1px solid #D8E2EE', paddingBottom: '1rem' }}>
        <h1 style={{ color: '#004AAD', margin: 0 }}>Cerulea Dashboard</h1>
        <p style={{ color: '#475569', marginTop: '0.5rem' }}>
          Operational control surface for deployed systems. Every panel reads live data from Cerulea APIs.
        </p>
      </header>
      <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '1rem' }}>
        {DASHBOARD_PANELS.map((panel, idx) => (
          <Link
            key={panel.id}
            href={`/panels/${panel.id}`}
            style={{
              display: 'block',
              padding: '1rem',
              border: '1px solid #D8E2EE',
              borderRadius: 8,
              textDecoration: 'none',
              color: '#0B1220',
              background: '#FFFFFF',
            }}
          >
            <div style={{ fontSize: 12, color: '#004AAD', fontWeight: 600 }}>PANEL {idx + 1}</div>
            <div style={{ fontSize: 18, fontWeight: 600, marginTop: 4 }}>{panel.label}</div>
            <p style={{ fontSize: 13, color: '#475569', marginBottom: 0 }}>{panel.summary}</p>
          </Link>
        ))}
      </section>
    </main>
  );
}
