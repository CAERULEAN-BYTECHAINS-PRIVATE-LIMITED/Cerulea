/**
 * Cerulea Dashboard APIs Client (DSH-002, DSH-003, EXT-012).
 * Talks exclusively to Cerulea APIs (:4000). Holds no DB, payment, mail, or model client.
 */
export const DASHBOARD_PANELS = [
  { id: 'overview', label: 'Overview', summary: 'Health, throughput, latency, and open items needing attention.' },
  { id: 'networks', label: 'Networks', summary: 'Every deployment, its status, height, peers, and region.' },
  { id: 'nodes', label: 'Nodes', summary: 'Per node process state, resources, version, and peering.' },
  { id: 'validators', label: 'Validators', summary: 'Set membership, standing, challenge history, and eligibility.' },
  { id: 'consensus', label: 'Consensus', summary: 'Active profile, class thresholds, and recent commit weights.' },
  { id: 'data', label: 'Data', summary: 'Collections, record counts, growth, and storage use.' },
  { id: 'workflows', label: 'Workflows', summary: 'Active, stalled, and deadline-breached instances.' },
  { id: 'governance', label: 'Governance', summary: 'Open proposals, voting status, and change history.' },
  { id: 'interfaces', label: 'Interfaces', summary: 'Generated endpoints, traffic, error rates, and latency percentiles.' },
  { id: 'keys', label: 'Keys', summary: 'Access keys, scopes, rotation status, and usage.' },
  { id: 'audit', label: 'Audit', summary: 'The event log with filtering, search, and export.' },
  { id: 'security', label: 'Security', summary: 'Authentication events, denied operations, and anomaly alerts.' },
  { id: 'versions', label: 'Versions', summary: 'Blueprint versions, migration history, and rollback windows.' },
  { id: 'billing', label: 'Billing', summary: 'Tier, add-ons, usage against quota, and invoices.' },
  { id: 'support', label: 'Support', summary: 'Open requests and diagnostics bundle generation.' },
] as const;

export function getApisBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_CERULEA_APIS_URL || process.env.CERULEA_APIS_URL || 'http://127.0.0.1:4000').replace(/\/+$/, '');
}

export async function fetchDashboardEndpoint<T>(path: string, accessToken?: string): Promise<{ ok: boolean; data?: T; error?: { message: string; fix: string } }> {
  try {
    const res = await fetch(`${getApisBaseUrl()}${path}`, {
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
      cache: 'no-store',
    });
    const json = await res.json();
    if (!res.ok) {
      return {
        ok: false,
        error: json?.error ?? { message: 'Request failed.', fix: 'Check Cerulea APIs connection and sign in again.' },
      };
    }
    return { ok: true, data: json as T };
  } catch {
    return {
      ok: false,
      error: {
        message: 'Cerulea APIs is unreachable.',
        fix: 'Start Cerulea APIs on port 4000 and click Read again.',
      },
    };
  }
}
