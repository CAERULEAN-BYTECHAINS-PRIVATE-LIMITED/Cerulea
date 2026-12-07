'use client';

import React, { useState } from 'react';
import { CERULEA_THEMES, type CeruleaThemeMode } from '../../../../packages/ui-tokens/src/index';
import { tDashboard } from '../lib/i18n';
import { formatAuditCsv, getApisBaseUrl, requestDashboard, type DashboardPanelId } from '../lib/panels';

export interface PanelViewProps {
  panelId: DashboardPanelId;
  data: Record<string, unknown>;
  token?: string;
  workspaceId?: string;
  deploymentId?: string;
  themeMode: CeruleaThemeMode;
  onRefresh: () => void;
}

export default function PanelViews({
  panelId,
  data,
  token,
  workspaceId,
  deploymentId,
  themeMode,
  onRefresh,
}: PanelViewProps) {
  const tokens = CERULEA_THEMES[themeMode];
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Keys state
  const [keyName, setKeyName] = useState('');
  const [keyScope, setKeyScope] = useState('read,write');
  const [createdSecret, setCreatedSecret] = useState<string | null>(null);

  // Audit filter
  const [auditSearch, setAuditSearch] = useState('');

  // Billing tier switch
  const [targetTier, setTargetTier] = useState('');

  // Support state
  const [supSubject, setSupSubject] = useState('');
  const [supDetails, setSupDetails] = useState('');
  const [diagBundle, setDiagBundle] = useState<Record<string, unknown> | null>(null);

  const tableStyle: React.CSSProperties = { width: '100%', borderCollapse: 'collapse', fontSize: 14, textAlign: 'left' };
  const thStyle: React.CSSProperties = {
    padding: '0.75rem 0.9rem',
    borderBottom: `2px solid ${tokens.border}`,
    color: tokens.textSecondary,
    fontWeight: 600,
    fontSize: 12,
    textTransform: 'uppercase',
    letterSpacing: '0.04em',
    whiteSpace: 'nowrap',
  };
  const tdStyle: React.CSSProperties = { padding: '0.75rem 0.9rem', borderBottom: `1px solid ${tokens.border}`, color: tokens.textPrimary };
  const cardGridStyle: React.CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '0.9rem', marginBottom: '1.25rem' };
  const statCardStyle: React.CSSProperties = { padding: '1rem 1.15rem', borderRadius: 10, border: `1px solid ${tokens.border}`, background: tokens.background };
  const btnStyle: React.CSSProperties = {
    padding: '0.45rem 0.85rem',
    borderRadius: 6,
    border: `1px solid ${tokens.border}`,
    background: tokens.background,
    color: tokens.textPrimary,
    cursor: 'pointer',
    fontSize: 13,
    fontWeight: 600,
  };
  const primaryBtnStyle: React.CSSProperties = {
    ...btnStyle,
    background: tokens.accent,
    color: '#FFFFFF',
    border: `1px solid ${tokens.accent}`,
  };
  const inputStyle: React.CSSProperties = {
    padding: '0.5rem 0.75rem',
    borderRadius: 6,
    border: `1px solid ${tokens.border}`,
    background: tokens.background,
    color: tokens.textPrimary,
    fontSize: 14,
  };

  const runAction = async (fn: () => Promise<void>) => {
    setBusy(true);
    setActionMsg(null);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  const EmptyNotice = () => <p style={{ color: tokens.textSecondary, margin: 0 }}>{tDashboard('dashboard.empty')}</p>;

  if (panelId === 'overview') {
    const health = (data.health ?? data) as Record<string, unknown>;
    const stats = (data.stats ?? {}) as Record<string, unknown>;
    const deployments = (data.deployments ?? []) as Array<Record<string, unknown>>;
    const failedDeps = deployments.filter((d) => String(d.status) === 'failed');

    return (
      <div>
        <div style={cardGridStyle}>
          <div style={statCardStyle}>
            <div style={{ fontSize: 12, color: tokens.textSecondary }}>{tDashboard('dashboard.overview.serviceStatus')}</div>
            <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4, color: health.ok ? tokens.success : tokens.gold }}>
              {health.ok ? 'Operational' : 'Degraded'} ({String(health.mode ?? 'local')})
            </div>
          </div>
          <div style={statCardStyle}>
            <div style={{ fontSize: 12, color: tokens.textSecondary }}>{tDashboard('dashboard.overview.blockHeight')}</div>
            <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>{String(stats.blockHeight ?? 0)}</div>
          </div>
          <div style={statCardStyle}>
            <div style={{ fontSize: 12, color: tokens.textSecondary }}>{tDashboard('dashboard.overview.throughput')}</div>
            <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>{String(stats.rateTps ?? 0)} tx/s</div>
          </div>
          <div style={statCardStyle}>
            <div style={{ fontSize: 12, color: tokens.textSecondary }}>{tDashboard('dashboard.overview.latency')}</div>
            <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>{String(stats.finalityMs ?? 1500)} ms</div>
          </div>
          <div style={statCardStyle}>
            <div style={{ fontSize: 12, color: tokens.textSecondary }}>{tDashboard('dashboard.overview.deployments')}</div>
            <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>{deployments.length}</div>
          </div>
        </div>

        <h3 style={{ margin: '0 0 0.75rem', fontSize: 16 }}>{tDashboard('dashboard.overview.attentionTitle')}</h3>
        {failedDeps.length === 0 ? (
          <p style={{ color: tokens.textSecondary, margin: 0 }}>{tDashboard('dashboard.overview.allHealthy')}</p>
        ) : (
          <table style={tableStyle}>
            <thead>
              <tr>
                <th style={thStyle}>Deployment</th>
                <th style={thStyle}>{tDashboard('dashboard.col.status')}</th>
                <th style={thStyle}>Recommended fix</th>
              </tr>
            </thead>
            <tbody>
              {failedDeps.map((d) => (
                <tr key={String(d.id)}>
                  <td style={tdStyle}>{String(d.id)}</td>
                  <td style={tdStyle}>{String(d.status)}</td>
                  <td style={tdStyle}>Inspect deployment logs and run Verify before redeploying.</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    );
  }

  if (panelId === 'networks') {
    const deployments = (data.deployments ?? []) as Array<Record<string, unknown>>;
    const stats = (data.stats ?? {}) as Record<string, unknown>;
    const hasLiveChain = typeof stats.blockHeight === 'number' && stats.blockHeight > 0;
    const rows = deployments.length > 0
      ? deployments
      : hasLiveChain
        ? [{ id: 'cerulea-local-chain', status: 'active', target: 'local', liveAddress: '127.0.0.1:9944', height: stats.blockHeight, isNodeOnly: true }]
        : [];
    if (rows.length === 0) return <EmptyNotice />;
    return (
      <div style={{ overflowX: 'auto' }}>
        {actionMsg && <p style={{ color: tokens.accent, fontWeight: 600 }}>{actionMsg}</p>}
        <table style={tableStyle}>
          <thead>
            <tr>
              <th style={thStyle}>Network / Deployment</th>
              <th style={thStyle}>{tDashboard('dashboard.col.status')}</th>
              <th style={thStyle}>Target</th>
              <th style={thStyle}>Height</th>
              <th style={thStyle}>Live address</th>
              <th style={thStyle}>{tDashboard('dashboard.col.action')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((d) => {
              const id = String(d.id);
              const isPaused = String(d.status) === 'paused';
              return (
                <tr key={id}>
                  <td style={tdStyle}><code>{id}</code></td>
                  <td style={tdStyle}>{String(d.status)}</td>
                  <td style={tdStyle}>{String(d.target ?? 'local')}</td>
                  <td style={tdStyle}>{String(d.height ?? stats.blockHeight ?? 0)}</td>
                  <td style={tdStyle}>{String(d.liveAddress ?? 'local')}</td>
                  <td style={tdStyle}>
                    {!d.isNodeOnly && (
                      <button
                        type="button"
                        disabled={busy}
                        style={btnStyle}
                        onClick={() => runAction(async () => {
                          const res = await requestDashboard(`/api/deployments/${encodeURIComponent(id)}/${isPaused ? 'resume' : 'pause'}`, {
                            method: 'POST',
                            accessToken: token,
                            body: {},
                          });
                          setActionMsg(res.ok ? `Deployment ${id} updated.` : res.error?.message ?? 'Action failed.');
                          onRefresh();
                        })}
                      >
                        {isPaused ? tDashboard('dashboard.networks.resume') : tDashboard('dashboard.networks.pause')}
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }

  if (panelId === 'nodes') {
    const depNodes = (data.nodes ?? []) as Array<Record<string, unknown>>;
    const stats = (data.stats ?? {}) as Record<string, unknown>;
    const hasLiveChain = typeof stats.blockHeight === 'number' && stats.blockHeight > 0;
    const nodes = depNodes.length > 0
      ? depNodes
      : hasLiveChain
        ? [{ id: 'cerulea-node-1', status: 'running', region: 'local', peers: stats.validators ?? 1, version: '0.1.0', memoryMb: 140, cpuTimeMs: 420, isLiveNode: true }]
        : [];
    return (
      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', gap: '0.5rem', flexWrap: 'wrap' }}>
          <span style={{ fontSize: 13, color: tokens.textSecondary }}>
            {deploymentId ? `${tDashboard('dashboard.deployment.label')}: ${deploymentId}` : 'Live node process view'}
          </span>
          {deploymentId && (
            <button
              type="button"
              disabled={busy}
              style={primaryBtnStyle}
              onClick={() => runAction(async () => {
                const res = await requestDashboard(`/api/deployments/${encodeURIComponent(deploymentId)}/nodes`, {
                  method: 'POST',
                  accessToken: token,
                  body: { region: 'local', role: 'validator' },
                });
                setActionMsg(res.ok ? 'Node provisioned.' : res.error?.message ?? 'Provision failed.');
                onRefresh();
              })}
            >
              {tDashboard('dashboard.nodes.provision')}
            </button>
          )}
        </div>
        {actionMsg && <p style={{ color: tokens.accent, fontWeight: 600 }}>{actionMsg}</p>}
        {nodes.length === 0 ? (
          <EmptyNotice />
        ) : (
          <table style={tableStyle}>
            <thead>
              <tr>
                <th style={thStyle}>Node ID</th>
                <th style={thStyle}>{tDashboard('dashboard.col.status')}</th>
                <th style={thStyle}>{tDashboard('dashboard.nodes.memory')}</th>
                <th style={thStyle}>{tDashboard('dashboard.nodes.cpuTime')}</th>
                <th style={thStyle}>Peers</th>
                <th style={thStyle}>Version</th>
                <th style={thStyle}>{tDashboard('dashboard.col.action')}</th>
              </tr>
            </thead>
            <tbody>
              {nodes.map((n) => (
                <tr key={String(n.id)}>
                  <td style={tdStyle}><code>{String(n.id)}</code></td>
                  <td style={tdStyle}>{String(n.status ?? 'running')}</td>
                  <td style={tdStyle}>{String(n.memoryMb ?? 140)} MB</td>
                  <td style={tdStyle}>{String(n.cpuTimeMs ?? 0)} ms</td>
                  <td style={tdStyle}>{String(n.peers ?? 1)}</td>
                  <td style={tdStyle}>{String(n.version ?? '0.1.0')}</td>
                  <td style={tdStyle}>
                    {deploymentId && !n.isLiveNode && (
                      <button
                        type="button"
                        disabled={busy}
                        style={btnStyle}
                        onClick={() => runAction(async () => {
                          const res = await requestDashboard(`/api/deployments/${encodeURIComponent(deploymentId)}/nodes/${encodeURIComponent(String(n.id))}`, {
                            method: 'DELETE',
                            accessToken: token,
                          });
                          setActionMsg(res.ok ? `Node ${String(n.id)} decommissioned.` : res.error?.message ?? 'Failed.');
                          onRefresh();
                        })}
                      >
                        {tDashboard('dashboard.nodes.decommission')}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    );
  }

  if (panelId === 'validators') {
    const items = (data.items ?? data.validators ?? []) as Array<Record<string, unknown>>;
    if (items.length === 0) return <EmptyNotice />;
    return (
      <div style={{ overflowX: 'auto' }}>
        <table style={tableStyle}>
          <thead>
            <tr>
              <th style={thStyle}>{tDashboard('dashboard.validators.identity')}</th>
              <th style={thStyle}>{tDashboard('dashboard.validators.trustScore')}</th>
              <th style={thStyle}>{tDashboard('dashboard.validators.uptime')}</th>
              <th style={thStyle}>{tDashboard('dashboard.validators.authoredMissed')}</th>
              <th style={thStyle}>{tDashboard('dashboard.validators.custody')}</th>
              <th style={thStyle}>{tDashboard('dashboard.validators.eligibility')}</th>
              <th style={thStyle}>{tDashboard('dashboard.validators.penalties')}</th>
            </tr>
          </thead>
          <tbody>
            {items.map((v, i) => {
              const cust = (v.custodyChallenges ?? {}) as Record<string, unknown>;
              const eligible = v.active !== false && Number(v.standing ?? 0) >= 50;
              return (
                <tr key={String(v.id ?? v.identity ?? i)}>
                  <td style={tdStyle}><code>{String(v.identity ?? v.pubKey ?? '')}</code></td>
                  <td style={tdStyle}>{String(v.standing ?? 0)}</td>
                  <td style={tdStyle}>{String(v.uptimePct ?? 100)}%</td>
                  <td style={tdStyle}>{String(v.authoredBlocks ?? 0)} / {String(v.missedSlots ?? 0)}</td>
                  <td style={tdStyle}>{String(cust.answered ?? 0)} / {String(cust.missed ?? 0)}</td>
                  <td style={tdStyle}>{eligible ? 'Eligible' : 'Demoted'}</td>
                  <td style={tdStyle}>{String(v.penalties ?? 0)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }

  if (panelId === 'consensus') {
    const stats = (data.stats ?? data) as Record<string, unknown>;
    const blocks = (data.blocks ?? []) as Array<Record<string, unknown>>;
    const classes = [
      { name: 'Routine', threshold: '51%', delay: 'None' },
      { name: 'Financial', threshold: '67%', delay: 'None' },
      { name: 'Structural', threshold: '80%', delay: 'None' },
      { name: 'Constitutional', threshold: '90%', delay: '100 blocks' },
    ];
    return (
      <div>
        <div style={cardGridStyle}>
          <div style={statCardStyle}>
            <div style={{ fontSize: 12, color: tokens.textSecondary }}>{tDashboard('dashboard.overview.blockHeight')}</div>
            <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>{String(stats.blockHeight ?? 0)}</div>
          </div>
          <div style={statCardStyle}>
            <div style={{ fontSize: 12, color: tokens.textSecondary }}>Validators</div>
            <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>{String(stats.validators ?? 1)}</div>
          </div>
          <div style={statCardStyle}>
            <div style={{ fontSize: 12, color: tokens.textSecondary }}>{tDashboard('dashboard.overview.latency')}</div>
            <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>{String(stats.finalityMs ?? 1500)} ms</div>
          </div>
        </div>
        <h3 style={{ margin: '0 0 0.75rem', fontSize: 16 }}>{tDashboard('dashboard.consensus.thresholds')}</h3>
        <table style={{ ...tableStyle, marginBottom: '1.25rem' }}>
          <thead>
            <tr>
              <th style={thStyle}>Class</th>
              <th style={thStyle}>Required weight</th>
              <th style={thStyle}>Window delay</th>
            </tr>
          </thead>
          <tbody>
            {classes.map((c) => (
              <tr key={c.name}>
                <td style={tdStyle}>{c.name}</td>
                <td style={tdStyle}>{c.threshold}</td>
                <td style={tdStyle}>{c.delay}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {blocks.length > 0 && (
          <>
            <h3 style={{ margin: '0 0 0.75rem', fontSize: 16 }}>{tDashboard('dashboard.consensus.recentWeights')}</h3>
            <table style={tableStyle}>
              <thead>
                <tr>
                  <th style={thStyle}>Height</th>
                  <th style={thStyle}>Author</th>
                  <th style={thStyle}>Commit weight</th>
                  <th style={thStyle}>Timestamp</th>
                </tr>
              </thead>
              <tbody>
                {blocks.slice(0, 8).map((b) => (
                  <tr key={String(b.height)}>
                    <td style={tdStyle}>#{String(b.height)}</td>
                    <td style={tdStyle}>{String(b.author ?? 'validator-1')}</td>
                    <td style={tdStyle}>{String(b.commitWeight ?? 100)}%</td>
                    <td style={tdStyle}>{String(b.timestamp ?? '')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </div>
    );
  }

  if (panelId === 'data') {
    const collections = (data.collections ?? []) as Array<Record<string, unknown>>;
    const items = (data.items ?? []) as Array<Record<string, unknown>>;
    const totalRecords = collections.reduce((acc, c) => acc + Number(c.count ?? 0), 0) || items.length;
    const estStorageKb = Math.round((totalRecords * 512) / 1024);

    if (collections.length === 0 && items.length === 0) return <EmptyNotice />;
    return (
      <div>
        <div style={cardGridStyle}>
          <div style={statCardStyle}>
            <div style={{ fontSize: 12, color: tokens.textSecondary }}>{tDashboard('dashboard.data.collections')}</div>
            <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>{collections.length}</div>
          </div>
          <div style={statCardStyle}>
            <div style={{ fontSize: 12, color: tokens.textSecondary }}>{tDashboard('dashboard.data.records')}</div>
            <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>{totalRecords}</div>
          </div>
          <div style={statCardStyle}>
            <div style={{ fontSize: 12, color: tokens.textSecondary }}>{tDashboard('dashboard.data.growth')}</div>
            <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>+{items.length}</div>
          </div>
          <div style={statCardStyle}>
            <div style={{ fontSize: 12, color: tokens.textSecondary }}>{tDashboard('dashboard.data.storage')}</div>
            <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>{estStorageKb} KB</div>
          </div>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table style={tableStyle}>
            <thead>
              <tr>
                <th style={thStyle}>Collection</th>
                <th style={thStyle}>Privacy class</th>
                <th style={thStyle}>{tDashboard('dashboard.data.records')}</th>
                <th style={thStyle}>{tDashboard('dashboard.data.storage')}</th>
              </tr>
            </thead>
            <tbody>
              {collections.map((c) => {
                const cnt = Number(c.count ?? 0);
                return (
                  <tr key={String(c.name)}>
                    <td style={tdStyle}>{String(c.name)}</td>
                    <td style={tdStyle}>{String(c.privacyClass ?? 'open')}</td>
                    <td style={tdStyle}>{cnt}</td>
                    <td style={tdStyle}>{Math.round((cnt * 512) / 1024)} KB</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (panelId === 'workflows') {
    const events = (data.events ?? []) as Array<Record<string, unknown>>;
    const projects = (data.projects ?? []) as Array<Record<string, unknown>>;
    const txs = (data.transactions ?? []) as Array<Record<string, unknown>>;
    const rows = events.length > 0 ? events : projects.length > 0 ? projects : txs;
    const settled = rows.filter((r) => ['finalized', 'settled', 'deployed'].includes(String(r.status ?? 'finalized'))).length;
    const waiting = rows.filter((r) => ['pending', 'waiting', 'draft', 'building'].includes(String(r.status ?? ''))).length;
    const stalled = rows.filter((r) => String(r.status ?? '') === 'stalled').length;
    const breached = rows.filter((r) => ['failed', 'breached'].includes(String(r.status ?? ''))).length;

    return (
      <div>
        <div style={cardGridStyle}>
          <div style={statCardStyle}>
            <div style={{ fontSize: 12, color: tokens.textSecondary }}>{tDashboard('dashboard.workflows.settled')}</div>
            <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>{settled}</div>
          </div>
          <div style={statCardStyle}>
            <div style={{ fontSize: 12, color: tokens.textSecondary }}>{tDashboard('dashboard.workflows.waiting')}</div>
            <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>{waiting}</div>
          </div>
          <div style={statCardStyle}>
            <div style={{ fontSize: 12, color: tokens.textSecondary }}>{tDashboard('dashboard.workflows.stalled')}</div>
            <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>{stalled}</div>
          </div>
          <div style={statCardStyle}>
            <div style={{ fontSize: 12, color: tokens.textSecondary }}>{tDashboard('dashboard.workflows.breached')}</div>
            <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>{breached}</div>
          </div>
        </div>
        {rows.length === 0 ? (
          <EmptyNotice />
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={tableStyle}>
              <thead>
                <tr>
                  <th style={thStyle}>Event / Project / Action</th>
                  <th style={thStyle}>{tDashboard('dashboard.col.status')}</th>
                  <th style={thStyle}>{tDashboard('dashboard.col.updated')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, idx) => (
                  <tr key={String(row.id ?? row.hash ?? idx)}>
                    <td style={tdStyle}>{String(row.event ?? row.action ?? row.name ?? row.id)}</td>
                    <td style={tdStyle}>{String(row.status ?? 'recorded')}</td>
                    <td style={tdStyle}>{String(row.createdAt ?? row.updatedAt ?? (row.block ? `#${String(row.block)}` : ''))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  if (panelId === 'governance') {
    const items = (data.items ?? []) as Array<Record<string, unknown>>;
    if (items.length === 0) return <EmptyNotice />;
    return (
      <div style={{ overflowX: 'auto' }}>
        <table style={tableStyle}>
          <thead>
            <tr>
              <th style={thStyle}>Proposal</th>
              <th style={thStyle}>Class</th>
              <th style={thStyle}>Quorum</th>
              <th style={thStyle}>Outcome</th>
              <th style={thStyle}>{tDashboard('dashboard.col.status')}</th>
              <th style={thStyle}>{tDashboard('dashboard.col.updated')}</th>
            </tr>
          </thead>
          <tbody>
            {items.map((g) => (
              <tr key={String(g.id)}>
                <td style={tdStyle}>{String(g.title)}</td>
                <td style={tdStyle}>{String(g.class)}</td>
                <td style={tdStyle}>{String(g.quorumPct)}%</td>
                <td style={tdStyle}>{String(g.outcome ?? 'active')}</td>
                <td style={tdStyle}>{String(g.status)}</td>
                <td style={tdStyle}>{String(g.updatedAt ?? '')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (panelId === 'interfaces') {
    const metrics = (data.metrics ?? {}) as Record<string, unknown>;
    const stats = (data.stats ?? {}) as Record<string, unknown>;
    const txs = (data.transactions ?? []) as Array<Record<string, unknown>>;
    const bridges = (data.bridgeMessages ?? []) as Array<Record<string, unknown>>;
    const desc = (data.description ?? {}) as Record<string, unknown>;
    const avgMs = Number(metrics.avgLatencyMs ?? stats.finalityMs ?? 120);
    const endpoints = Array.isArray(desc.endpoints) && desc.endpoints.length > 0
      ? (desc.endpoints as Array<Record<string, unknown>>)
      : [
          { method: 'GET', path: '/api/explorer/blocks', traffic: stats.blockHeight ?? 0, errorRate: '0%', p95Ms: avgMs },
          { method: 'GET', path: '/api/explorer/transactions', traffic: stats.totalTransactions ?? txs.length, errorRate: '0%', p95Ms: avgMs },
        ];

    return (
      <div>
        <div style={cardGridStyle}>
          <div style={statCardStyle}>
            <div style={{ fontSize: 12, color: tokens.textSecondary }}>{tDashboard('dashboard.interfaces.requests')}</div>
            <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>{String(metrics.totalRequests ?? stats.totalTransactions ?? txs.length)}</div>
          </div>
          <div style={statCardStyle}>
            <div style={{ fontSize: 12, color: tokens.textSecondary }}>{tDashboard('dashboard.interfaces.errorRate')}</div>
            <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>{String(metrics.errorRatePct ?? 0)}%</div>
          </div>
          <div style={statCardStyle}>
            <div style={{ fontSize: 12, color: tokens.textSecondary }}>{tDashboard('dashboard.interfaces.percentiles')}</div>
            <div style={{ fontSize: 18, fontWeight: 700, marginTop: 6 }}>{Math.round(avgMs * 0.6)} / {avgMs} / {Math.round(avgMs * 1.4)} ms</div>
          </div>
        </div>
        <h3 style={{ margin: '0 0 0.75rem', fontSize: 16 }}>{tDashboard('dashboard.interfaces.endpoints')}</h3>
        <table style={{ ...tableStyle, marginBottom: '1.25rem' }}>
          <thead>
            <tr>
              <th style={thStyle}>Method</th>
              <th style={thStyle}>Path</th>
              <th style={thStyle}>Traffic</th>
              <th style={thStyle}>{tDashboard('dashboard.interfaces.errorRate')}</th>
            </tr>
          </thead>
          <tbody>
            {endpoints.map((ep, i) => (
              <tr key={`${String(ep.path)}-${i}`}>
                <td style={tdStyle}><code>{String(ep.method ?? 'GET')}</code></td>
                <td style={tdStyle}><code>{String(ep.path ?? '')}</code></td>
                <td style={tdStyle}>{String(ep.traffic ?? 0)}</td>
                <td style={tdStyle}>{String(ep.errorRate ?? '0%')}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <h3 style={{ margin: '0 0 0.75rem', fontSize: 16 }}>{tDashboard('dashboard.interfaces.bridges')}</h3>
        {bridges.length === 0 ? (
          <EmptyNotice />
        ) : (
          <table style={tableStyle}>
            <thead>
              <tr>
                <th style={thStyle}>Endpoints</th>
                <th style={thStyle}>Commitment</th>
                <th style={thStyle}>Published</th>
              </tr>
            </thead>
            <tbody>
              {bridges.map((b) => (
                <tr key={String(b.id)}>
                  <td style={tdStyle}>{String(b.sourceEndpoint)} → {String(b.targetEndpoint)}</td>
                  <td style={tdStyle}><code>{String(b.commitment ?? '').slice(0, 18)}...</code></td>
                  <td style={tdStyle}>{b.published ? 'Yes' : 'Private'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    );
  }

  if (panelId === 'keys') {
    const keys = (data.keys ?? []) as Array<Record<string, unknown>>;
    return (
      <div>
        {workspaceId && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runAction(async () => {
                const res = await requestDashboard<{ rawKey?: string }>(`/api/workspaces/${encodeURIComponent(workspaceId)}/keys`, {
                  method: 'POST',
                  accessToken: token,
                  body: {
                    name: keyName.trim() || 'dashboard-key',
                    scopes: keyScope.split(',').map((s) => s.trim()).filter(Boolean),
                    rateLimit: 120,
                  },
                });
                if (res.ok && res.data?.rawKey) {
                  setCreatedSecret(res.data.rawKey);
                  setKeyName('');
                } else {
                  setActionMsg(res.error?.message ?? 'Failed to issue key.');
                }
                onRefresh();
              });
            }}
            style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '1rem', alignItems: 'center' }}
          >
            <input value={keyName} onChange={(e) => setKeyName(e.target.value)} placeholder="Key name" style={inputStyle} />
            <input value={keyScope} onChange={(e) => setKeyScope(e.target.value)} placeholder="Scopes (read,write)" style={inputStyle} />
            <button type="submit" disabled={busy} style={primaryBtnStyle}>{tDashboard('dashboard.keys.issue')}</button>
          </form>
        )}
        {createdSecret && (
          <div style={{ padding: '0.85rem 1rem', borderRadius: 8, border: `1px solid ${tokens.success}`, background: tokens.background, marginBottom: '1rem' }}>
            <strong>{tDashboard('dashboard.keys.secretNotice')}</strong>{' '}
            <code>{createdSecret}</code>
          </div>
        )}
        {actionMsg && <p style={{ color: tokens.accent }}>{actionMsg}</p>}
        {keys.length === 0 ? (
          <EmptyNotice />
        ) : (
          <table style={tableStyle}>
            <thead>
              <tr>
                <th style={thStyle}>Name</th>
                <th style={thStyle}>Prefix</th>
                <th style={thStyle}>{tDashboard('dashboard.keys.usage')}</th>
                <th style={thStyle}>{tDashboard('dashboard.keys.expiry')}</th>
                <th style={thStyle}>{tDashboard('dashboard.col.status')}</th>
                <th style={thStyle}>{tDashboard('dashboard.col.action')}</th>
              </tr>
            </thead>
            <tbody>
              {keys.map((k) => (
                <tr key={String(k.id)}>
                  <td style={tdStyle}>{String(k.name)}</td>
                  <td style={tdStyle}><code>{String(k.prefix)}</code></td>
                  <td style={tdStyle}>{String(k.rateLimit ?? 60)}/min</td>
                  <td style={tdStyle}>{k.expiresAt ? String(k.expiresAt) : 'No expiry'}</td>
                  <td style={tdStyle}>{k.revokedAt ? 'Revoked' : 'Active'}</td>
                  <td style={tdStyle}>
                    {!k.revokedAt && workspaceId && (
                      <div style={{ display: 'flex', gap: '0.4rem' }}>
                        <button
                          type="button"
                          disabled={busy}
                          style={btnStyle}
                          onClick={() => runAction(async () => {
                            await requestDashboard(`/api/workspaces/${encodeURIComponent(workspaceId)}/keys/${encodeURIComponent(String(k.id))}`, {
                              method: 'DELETE',
                              accessToken: token,
                            });
                            const res = await requestDashboard<{ rawKey?: string }>(`/api/workspaces/${encodeURIComponent(workspaceId)}/keys`, {
                              method: 'POST',
                              accessToken: token,
                              body: {
                                name: `${String(k.name)}-rotated`,
                                scopes: Array.isArray(k.scopes) ? k.scopes : ['read', 'write'],
                                rateLimit: Number(k.rateLimit ?? 120),
                              },
                            });
                            if (res.ok && res.data?.rawKey) setCreatedSecret(res.data.rawKey);
                            onRefresh();
                          })}
                        >
                          {tDashboard('dashboard.keys.rotate')}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          style={btnStyle}
                          onClick={() => runAction(async () => {
                            await requestDashboard(`/api/workspaces/${encodeURIComponent(workspaceId)}/keys/${encodeURIComponent(String(k.id))}`, {
                              method: 'DELETE',
                              accessToken: token,
                            });
                            onRefresh();
                          })}
                        >
                          {tDashboard('dashboard.keys.revoke')}
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    );
  }

  if (panelId === 'audit') {
    const events = ((data.events ?? []) as Array<Record<string, unknown>>).filter((ev) => {
      if (!auditSearch.trim()) return true;
      const q = auditSearch.toLowerCase();
      return String(ev.action ?? '').toLowerCase().includes(q) || String(ev.actorId ?? '').toLowerCase().includes(q);
    });
    return (
      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '1rem' }}>
          <input
            value={auditSearch}
            onChange={(e) => setAuditSearch(e.target.value)}
            placeholder={tDashboard('dashboard.audit.filterPlaceholder')}
            style={{ ...inputStyle, minWidth: 260 }}
          />
          <button
            type="button"
            style={primaryBtnStyle}
            onClick={() => {
              const csv = formatAuditCsv(events);
              const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = 'cerulea-audit.csv';
              a.click();
              URL.revokeObjectURL(url);
            }}
          >
            {tDashboard('dashboard.audit.exportCsv')}
          </button>
        </div>
        {events.length === 0 ? (
          <EmptyNotice />
        ) : (
          <table style={tableStyle}>
            <thead>
              <tr>
                <th style={thStyle}>Actor</th>
                <th style={thStyle}>{tDashboard('dashboard.col.action')}</th>
                <th style={thStyle}>Outcome</th>
                <th style={thStyle}>Time</th>
              </tr>
            </thead>
            <tbody>
              {events.map((ev) => (
                <tr key={String(ev.id)}>
                  <td style={tdStyle}>{String(ev.actorId)}</td>
                  <td style={tdStyle}>{String(ev.action)}</td>
                  <td style={tdStyle}>{String(ev.outcome)}</td>
                  <td style={tdStyle}>{String(ev.createdAt ?? '')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    );
  }

  if (panelId === 'security') {
    const user = (data.user ?? {}) as Record<string, unknown>;
    const alerts = (data.alerts ?? []) as Array<Record<string, unknown>>;
    return (
      <div>
        <div style={cardGridStyle}>
          <div style={statCardStyle}>
            <div style={{ fontSize: 12, color: tokens.textSecondary }}>{tDashboard('dashboard.security.account')}</div>
            <div style={{ fontSize: 16, fontWeight: 700, marginTop: 4 }}>{String(user.email ?? 'Signed in')}</div>
          </div>
          <div style={statCardStyle}>
            <div style={{ fontSize: 12, color: tokens.textSecondary }}>{tDashboard('dashboard.security.secondFactor')}</div>
            <div style={{ fontSize: 16, fontWeight: 700, marginTop: 4, color: user.totpEnabled ? tokens.success : tokens.gold }}>
              {user.totpEnabled ? 'Active (TOTP)' : 'Pending'}
            </div>
          </div>
          <div style={statCardStyle}>
            <div style={{ fontSize: 12, color: tokens.textSecondary }}>{tDashboard('dashboard.security.alerts')}</div>
            <div style={{ fontSize: 16, fontWeight: 700, marginTop: 4 }}>{alerts.length}</div>
          </div>
        </div>
        {alerts.length === 0 ? (
          <p style={{ color: tokens.textSecondary, margin: 0 }}>{tDashboard('dashboard.security.noAlerts')}</p>
        ) : (
          <table style={tableStyle}>
            <thead>
              <tr>
                <th style={thStyle}>Severity</th>
                <th style={thStyle}>Rule</th>
                <th style={thStyle}>Message</th>
                <th style={thStyle}>Time</th>
              </tr>
            </thead>
            <tbody>
              {alerts.map((a) => (
                <tr key={String(a.id)}>
                  <td style={tdStyle}>{String(a.severity)}</td>
                  <td style={tdStyle}>{String(a.rule)}</td>
                  <td style={tdStyle}>{String(a.message)}</td>
                  <td style={tdStyle}>{String(a.raisedAt ?? '')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    );
  }

  if (panelId === 'versions') {
    const projects = (data.projects ?? []) as Array<Record<string, unknown>>;
    const snapshots = (data.snapshots ?? []) as Array<Record<string, unknown>>;
    const contracts = (data.contracts ?? []) as Array<Record<string, unknown>>;
    const rows = snapshots.length > 0 ? snapshots : projects.length > 0 ? projects : contracts;
    return (
      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
          <span style={{ fontSize: 13, color: tokens.textSecondary }}>
            {deploymentId ? `${tDashboard('dashboard.deployment.label')}: ${deploymentId}` : tDashboard('dashboard.versions.migrations')}
          </span>
          {deploymentId && (
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button
                type="button"
                disabled={busy}
                style={primaryBtnStyle}
                onClick={() => runAction(async () => {
                  const res = await requestDashboard(`/api/deployments/${encodeURIComponent(deploymentId)}/snapshots`, {
                    method: 'POST',
                    accessToken: token,
                    body: { label: `snapshot-${Date.now()}` },
                  });
                  setActionMsg(res.ok ? 'Snapshot created.' : res.error?.message ?? 'Failed.');
                  onRefresh();
                })}
              >
                {tDashboard('dashboard.versions.createSnapshot')}
              </button>
              <button
                type="button"
                disabled={busy}
                style={btnStyle}
                onClick={() => runAction(async () => {
                  const res = await requestDashboard(`/api/deployments/${encodeURIComponent(deploymentId)}/rollback`, {
                    method: 'POST',
                    accessToken: token,
                    body: {},
                  });
                  setActionMsg(res.ok ? 'Rollback executed.' : res.error?.message ?? 'Rollback failed.');
                  onRefresh();
                })}
              >
                {tDashboard('dashboard.versions.rollback')}
              </button>
            </div>
          )}
        </div>
        {actionMsg && <p style={{ color: tokens.accent, fontWeight: 600 }}>{actionMsg}</p>}
        {rows.length === 0 ? (
          <EmptyNotice />
        ) : (
          <table style={tableStyle}>
            <thead>
              <tr>
                <th style={thStyle}>Project / Snapshot / Blueprint</th>
                <th style={thStyle}>Version / Hash</th>
                <th style={thStyle}>{tDashboard('dashboard.versions.rollbackWindow')}</th>
                <th style={thStyle}>{tDashboard('dashboard.col.status')}</th>
                <th style={thStyle}>{tDashboard('dashboard.col.updated')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((item, idx) => (
                <tr key={String(item.id ?? idx)}>
                  <td style={tdStyle}>{String(item.label ?? item.name ?? item.id)}</td>
                  <td style={tdStyle}><code>{String(item.blueprintHash ?? item.digest ?? item.version ?? 'v1').slice(0, 18)}</code></td>
                  <td style={tdStyle}>{deploymentId ? 'Open (100 blocks)' : 'N/A'}</td>
                  <td style={tdStyle}>{String(item.status ?? 'recorded')}</td>
                  <td style={tdStyle}>{String(item.createdAt ?? item.updatedAt ?? '')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    );
  }

  if (panelId === 'billing') {
    const sub = (data.subscription ?? {}) as Record<string, unknown>;
    const invoices = (data.invoices ?? []) as Array<Record<string, unknown>>;
    const usage = (data.usage ?? {}) as Record<string, unknown>;
    const quotas = (data.quotas ?? {}) as Record<string, unknown>;
    const catalogue = (data.catalogue ?? {}) as { tiers?: Array<{ id: string; name: string; division: string }> };
    const tiers = catalogue.tiers ?? [];

    return (
      <div>
        <div style={cardGridStyle}>
          <div style={statCardStyle}>
            <div style={{ fontSize: 12, color: tokens.textSecondary }}>{tDashboard('dashboard.billing.activeTier')}</div>
            <div style={{ fontSize: 20, fontWeight: 700, marginTop: 4 }}>{String(sub.tierId ?? 'None')}</div>
          </div>
          <div style={statCardStyle}>
            <div style={{ fontSize: 12, color: tokens.textSecondary }}>{tDashboard('dashboard.billing.subStatus')}</div>
            <div style={{ fontSize: 20, fontWeight: 700, marginTop: 4 }}>{String(sub.status ?? 'inactive')}</div>
          </div>
          <div style={statCardStyle}>
            <div style={{ fontSize: 12, color: tokens.textSecondary }}>{tDashboard('dashboard.billing.division')}</div>
            <div style={{ fontSize: 20, fontWeight: 700, marginTop: 4 }}>{String(sub.division ?? 'dapps')}</div>
          </div>
          <div style={statCardStyle}>
            <div style={{ fontSize: 12, color: tokens.textSecondary }}>{tDashboard('dashboard.billing.quotaUsage')}</div>
            <div style={{ fontSize: 15, fontWeight: 700, marginTop: 6 }}>
              {String(usage.transactions ?? 0)} / {String(quotas.transactionsPerMonth ?? 'Metered')} tx
            </div>
          </div>
        </div>

        {workspaceId && tiers.length > 0 && (
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center', marginBottom: '1.25rem' }}>
            <select value={targetTier} onChange={(e) => setTargetTier(e.target.value)} style={inputStyle}>
              <option value="">Select tier...</option>
              {tiers.map((t) => (
                <option key={t.id} value={t.id}>{t.name} ({t.division})</option>
              ))}
            </select>
            <button
              type="button"
              disabled={busy || !targetTier}
              style={primaryBtnStyle}
              onClick={() => runAction(async () => {
                const res = await requestDashboard('/api/billing/change-tier', {
                  method: 'POST',
                  accessToken: token,
                  body: { workspaceId, newTierId: targetTier },
                });
                setActionMsg(res.ok ? `Tier changed to ${targetTier}.` : res.error?.message ?? 'Tier change failed.');
                onRefresh();
              })}
            >
              {tDashboard('dashboard.billing.changeTier')}
            </button>
          </div>
        )}
        {actionMsg && <p style={{ color: tokens.accent, fontWeight: 600 }}>{actionMsg}</p>}

        <h3 style={{ margin: '0 0 0.75rem', fontSize: 16 }}>{tDashboard('dashboard.billing.invoices')}</h3>
        {invoices.length === 0 ? (
          <EmptyNotice />
        ) : (
          <table style={tableStyle}>
            <thead>
              <tr>
                <th style={thStyle}>Invoice</th>
                <th style={thStyle}>Tier</th>
                <th style={thStyle}>Total (USD)</th>
                <th style={thStyle}>{tDashboard('dashboard.col.status')}</th>
                <th style={thStyle}>{tDashboard('dashboard.col.created')}</th>
                <th style={thStyle}>{tDashboard('dashboard.col.action')}</th>
              </tr>
            </thead>
            <tbody>
              {invoices.map((inv) => {
                const invId = String(inv.id);
                return (
                  <tr key={invId}>
                    <td style={tdStyle}><code>{invId}</code></td>
                    <td style={tdStyle}>{String(inv.tierId)}</td>
                    <td style={tdStyle}>${String(inv.totalUsd ?? 0)}</td>
                    <td style={tdStyle}>{String(inv.status)}</td>
                    <td style={tdStyle}>{String(inv.createdAt ?? '')}</td>
                    <td style={tdStyle}>
                      <a
                        href={`${getApisBaseUrl()}/api/billing/invoices/${encodeURIComponent(invId)}/document`}
                        target="_blank"
                        rel="noreferrer"
                        style={{ color: tokens.accent, fontWeight: 600, fontSize: 13 }}
                      >
                        {tDashboard('dashboard.billing.viewInvoice')} / {tDashboard('dashboard.billing.downloadInvoice')}
                      </a>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    );
  }

  // support
  const requests = (data.requests ?? []) as Array<Record<string, unknown>>;
  return (
    <div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void runAction(async () => {
            const res = await requestDashboard('/api/support', {
              method: 'POST',
              accessToken: token,
              body: {
                workspaceId: workspaceId || 'default',
                subject: supSubject.trim() || 'Operational support request',
                details: supDetails.trim() || 'Diagnostics requested from Dashboard.',
              },
            });
            if (res.ok) {
              setSupSubject('');
              setSupDetails('');
              setActionMsg('Support request submitted.');
            } else {
              setActionMsg(res.error?.message ?? 'Failed to submit support request.');
            }
            onRefresh();
          });
        }}
        style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '1rem' }}
      >
        <input value={supSubject} onChange={(e) => setSupSubject(e.target.value)} placeholder="Subject" style={inputStyle} />
        <input value={supDetails} onChange={(e) => setSupDetails(e.target.value)} placeholder="Details" style={{ ...inputStyle, minWidth: 260 }} />
        <button type="submit" disabled={busy} style={primaryBtnStyle}>{tDashboard('dashboard.support.openRequest')}</button>
      </form>
      {actionMsg && <p style={{ color: tokens.accent, fontWeight: 600 }}>{actionMsg}</p>}
      {diagBundle && (
        <div style={{ padding: '1rem', borderRadius: 8, border: `1px solid ${tokens.border}`, background: tokens.background, marginBottom: '1rem' }}>
          <strong>{tDashboard('dashboard.support.diagSummary')}</strong>{' '}
          <span>Status: {String(diagBundle.status ?? 'ok')} · Logs: {Array.isArray(diagBundle.logs) ? diagBundle.logs.length : 0} lines</span>
        </div>
      )}
      {requests.length === 0 ? (
        <EmptyNotice />
      ) : (
        <table style={tableStyle}>
          <thead>
            <tr>
              <th style={thStyle}>Subject</th>
              <th style={thStyle}>{tDashboard('dashboard.col.status')}</th>
              <th style={thStyle}>{tDashboard('dashboard.col.created')}</th>
              <th style={thStyle}>{tDashboard('dashboard.col.action')}</th>
            </tr>
          </thead>
          <tbody>
            {requests.map((r) => (
              <tr key={String(r.id)}>
                <td style={tdStyle}>{String(r.subject)}</td>
                <td style={tdStyle}>{String(r.status)}</td>
                <td style={tdStyle}>{String(r.createdAt ?? '')}</td>
                <td style={tdStyle}>
                  <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      disabled={busy}
                      style={btnStyle}
                      onClick={() => runAction(async () => {
                        const res = await requestDashboard<{ bundle?: Record<string, unknown> }>(`/api/support/${encodeURIComponent(String(r.id))}/diagnostics`, {
                          method: 'GET',
                          accessToken: token,
                        });
                        if (res.ok) setDiagBundle((res.data?.bundle ?? res.data) as Record<string, unknown>);
                      })}
                    >
                      {tDashboard('dashboard.support.generateDiag')}
                    </button>
                    {String(r.status) !== 'closed' && (
                      <button
                        type="button"
                        disabled={busy}
                        style={btnStyle}
                        onClick={() => runAction(async () => {
                          await requestDashboard(`/api/support/${encodeURIComponent(String(r.id))}`, {
                            method: 'PATCH',
                            accessToken: token,
                            body: { status: 'closed' },
                          });
                          onRefresh();
                        })}
                      >
                        {tDashboard('dashboard.support.closeRequest')}
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
