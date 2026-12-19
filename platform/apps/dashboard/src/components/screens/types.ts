import type { DashboardPanelId } from '../../lib/panels';

export interface DashboardScreenProps {
  data: Record<string, unknown>;
  token?: string;
  workspaceId?: string;
  deploymentId?: string;
  onRefresh: () => void;
}

export const PANEL_ICONS: Record<DashboardPanelId, string> = {
  overview: 'dashboard',
  networks: 'lan',
  nodes: 'dns',
  validators: 'verified_user',
  consensus: 'how_to_vote',
  data: 'database',
  workflows: 'account_tree',
  governance: 'gavel',
  interfaces: 'api',
  keys: 'key',
  audit: 'history',
  security: 'shield',
  versions: 'deployed_code_update',
  billing: 'receipt_long',
  support: 'support_agent',
};

export const PANEL_GROUPS: ReadonlyArray<{ label: string; ids: ReadonlyArray<DashboardPanelId> }> = [
  { label: 'Core Operations', ids: ['overview', 'networks', 'nodes', 'validators', 'consensus'] },
  { label: 'State & Logic', ids: ['data', 'workflows', 'governance', 'interfaces'] },
  { label: 'Access & Audit', ids: ['keys', 'audit', 'security', 'versions'] },
  { label: 'Commercial & Help', ids: ['billing', 'support'] },
];

export function displayValue(value: unknown, fallback = '-'): string {
  if (value === null || value === undefined || value === '') return fallback;
  return String(value);
}

export function statusTone(status: unknown): 'success' | 'warning' | 'error' | 'primary' | 'neutral' {
  const s = String(status ?? '').toLowerCase();
  if (['active', 'operational', 'running', 'healthy', 'finalized', 'settled', 'deployed', 'eligible', 'paid', 'ok', 'allowed'].includes(s)) {
    return 'success';
  }
  if (['pending', 'waiting', 'paused', 'degraded', 'building', 'draft', 'open', 'warning', 'high'].includes(s)) {
    return 'warning';
  }
  if (['failed', 'error', 'breached', 'revoked', 'demoted', 'critical', 'denied', 'suspended', 'inactive'].includes(s)) {
    return 'error';
  }
  if (['recorded', 'closed', 'private'].includes(s)) {
    return 'primary';
  }
  return 'neutral';
}
