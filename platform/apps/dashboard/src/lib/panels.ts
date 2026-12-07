/**
 * Cerulea Dashboard APIs Client (DSH-001..DSH-014, EXT-012).
 * Talks exclusively to Cerulea APIs (:4000). Holds no DB, payment, mail, or model client.
 */
export const DASHBOARD_PANELS = [
  { id: 'overview', label: 'Overview', endpoint: '/api/health', summary: 'Health, throughput, latency, and open items needing attention.' },
  { id: 'networks', label: 'Networks', endpoint: '/api/deployments', summary: 'Every deployment, its status, height, peers, and region.' },
  { id: 'nodes', label: 'Nodes', endpoint: '/api/deployments', summary: 'Per node process state, resources, version, and peering.' },
  { id: 'validators', label: 'Validators', endpoint: '/api/explorer/validators', summary: 'Set membership, standing, challenge history, and eligibility.' },
  { id: 'consensus', label: 'Consensus', endpoint: '/api/explorer/stats', summary: 'Active profile, class thresholds, and recent commit weights.' },
  { id: 'data', label: 'Data', endpoint: '/api/explorer/records', summary: 'Collections, record counts, growth, and storage use.' },
  { id: 'workflows', label: 'Workflows', endpoint: '/api/projects', summary: 'Active, stalled, and deadline-breached instances.' },
  { id: 'governance', label: 'Governance', endpoint: '/api/explorer/governance', summary: 'Open proposals, voting status, and change history.' },
  { id: 'interfaces', label: 'Interfaces', endpoint: '/api/deployments', summary: 'Generated endpoints, traffic, error rates, and latency percentiles.' },
  { id: 'keys', label: 'Keys', endpoint: '/api/workspaces', summary: 'Access keys, scopes, rotation status, and usage.' },
  { id: 'audit', label: 'Audit', endpoint: '/api/audit', summary: 'The event log with filtering, search, and export.' },
  { id: 'security', label: 'Security', endpoint: '/api/auth/me', summary: 'Authentication events, denied operations, and anomaly alerts.' },
  { id: 'versions', label: 'Versions', endpoint: '/api/projects', summary: 'Blueprint versions, migration history, and rollback windows.' },
  { id: 'billing', label: 'Billing', endpoint: '/api/billing/subscription', summary: 'Tier, add-ons, usage against quota, and invoices.' },
  { id: 'support', label: 'Support', endpoint: '/api/support', summary: 'Open requests and diagnostics bundle generation.' },
] as const;

export type DashboardPanelId = (typeof DASHBOARD_PANELS)[number]['id'];

export function getApisBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_CERULEA_APIS_URL || process.env.CERULEA_APIS_URL || 'http://127.0.0.1:4000').replace(/\/+$/, '');
}

export async function requestDashboard<T>(
  path: string,
  opts?: { method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'; accessToken?: string; body?: unknown },
): Promise<{ ok: boolean; status?: number; data?: T; error?: { message: string; fix: string } }> {
  try {
    const method = opts?.method ?? 'GET';
    const headers: Record<string, string> = {};
    if (opts?.accessToken) {
      headers.Authorization = `Bearer ${opts.accessToken}`;
      headers['X-Cerulea-Device'] = 'cerulea-dashboard-web';
    }
    if (opts?.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      headers['X-Cerulea-Device'] = 'cerulea-dashboard-web';
    }

    const res = await fetch(`${getApisBaseUrl()}${path}`, {
      method,
      headers,
      body: opts?.body !== undefined ? JSON.stringify(opts.body) : undefined,
      cache: 'no-store',
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        error: json?.error ?? { message: 'Request failed.', fix: 'Check Cerulea APIs connection and sign in again.' },
      };
    }
    return { ok: true, status: res.status, data: json as T };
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

export async function fetchDashboardEndpoint<T>(
  path: string,
  accessToken?: string,
): Promise<{ ok: boolean; status?: number; data?: T; error?: { message: string; fix: string } }> {
  return requestDashboard<T>(path, { method: 'GET', accessToken });
}

export async function signInDashboard(
  email: string,
  password: string,
  totpCode: string,
): Promise<{ ok: boolean; accessToken?: string; error?: { message: string; fix: string } }> {
  try {
    const res = await fetch(`${getApisBaseUrl()}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Cerulea-Device': 'cerulea-dashboard-web',
      },
      body: JSON.stringify({ email, password, totpCode }),
    });
    const json = await res.json();
    if (!res.ok || !json?.accessToken) {
      return {
        ok: false,
        error: json?.error ?? {
          message: 'Sign in failed.',
          fix: 'Verify email, password, and the six-digit authenticator code.',
        },
      };
    }
    return { ok: true, accessToken: json.accessToken as string };
  } catch {
    return {
      ok: false,
      error: {
        message: 'Cerulea APIs is unreachable.',
        fix: 'Start Cerulea APIs on port 4000 and try signing in again.',
      },
    };
  }
}

export function formatAuditCsv(rows: Array<Record<string, unknown>>): string {
  const header = ['id', 'actorId', 'action', 'outcome', 'ipAddress', 'createdAt'];
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  return [header.join(','), ...rows.map((r) => header.map((k) => esc(r[k])).join(','))].join('\n');
}
