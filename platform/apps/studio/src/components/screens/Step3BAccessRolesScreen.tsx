'use client';

import React, { useState } from 'react';
import { EmptyState, Modal } from './SharedStates';

export interface OrgUnitModel {
  id: string;
  name: string;
  parent?: string;
}

export interface CredentialModel {
  id: string;
  issuerKind: 'issuerUnit' | 'issuerRole' | 'externalAuthority';
  issuerValue: string;
  untilRevoked: boolean;
  validityMillis?: number;
  attests: string;
}

export interface DelegationModel {
  id: string;
  from: string;
  to: string;
  scope: string[];
  maximumMillis: number;
}

export interface PermissionCell {
  read: boolean;
  /** Legacy draft alias mapped to create/update on export. */
  write?: boolean;
  create?: boolean;
  update?: boolean;
  delete: boolean;
  /** Optional field-level allowlist (empty = every field). */
  fields?: string[];
  /** Optional row-level JSON predicate expression (e.g. {"Field":"owner"}). */
  rowFilter?: string;
}

export interface RolePermissionMatrix {
  roles: string[];
  permissions: Record<string, Record<string, PermissionCell>>;
  units?: OrgUnitModel[];
  roleUnits?: Record<string, string>;
  credentials?: CredentialModel[];
  roleCredentials?: Record<string, string[]>;
  delegations?: DelegationModel[];
}

export function Step3BAccessRolesScreen({
  collections = [],
  value,
  onChange,
  onSwitchSubtab,
  onNext,
  onPrev,
}: {
  collections?: string[];
  value: RolePermissionMatrix;
  onChange: (next: RolePermissionMatrix) => void;
  onSwitchSubtab?: (tab: 'step3a' | 'step3b' | 'step3c') => void;
  onNext?: () => void;
  onPrev?: () => void;
}) {
  const [showRoleModal, setShowRoleModal] = useState(false);
  const [roleName, setRoleName] = useState('');
  const [unitId, setUnitId] = useState('');
  const [unitParent, setUnitParent] = useState('');
  const [credId, setCredId] = useState('');
  const [credIssuerKind, setCredIssuerKind] = useState<CredentialModel['issuerKind']>('externalAuthority');
  const [credIssuerValue, setCredIssuerValue] = useState('');
  const [credUntilRevoked, setCredUntilRevoked] = useState(true);
  const [credValidityMs, setCredValidityMs] = useState('86400000');
  const [credAttests, setCredAttests] = useState('');
  const [delId, setDelId] = useState('');
  const [delFrom, setDelFrom] = useState('');
  const [delTo, setDelTo] = useState('');
  const [delScope, setDelScope] = useState('');
  const [delMaxMs, setDelMaxMs] = useState('3600000');

  const units = value.units || [];
  const credentials = value.credentials || [];
  const delegations = value.delegations || [];
  const roleUnits = value.roleUnits || {};
  const roleCredentials = value.roleCredentials || {};

  const toSlug = (raw: string) => raw.trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '');

  const addUnit = (e: React.FormEvent) => {
    e.preventDefault();
    const id = toSlug(unitId);
    if (!id || units.some((u) => u.id === id)) return;
    onChange({
      ...value,
      units: [...units, { id, name: unitId.trim(), ...(unitParent ? { parent: unitParent } : {}) }],
    });
    setUnitId('');
    setUnitParent('');
  };

  const addCredential = (e: React.FormEvent) => {
    e.preventDefault();
    const id = toSlug(credId);
    const issuerVal = toSlug(credIssuerValue);
    if (!id || !issuerVal || !credAttests.trim() || credentials.some((c) => c.id === id)) return;
    const ms = Math.floor(Number(credValidityMs) || 0);
    if (!credUntilRevoked && ms <= 0) return;
    onChange({
      ...value,
      credentials: [
        ...credentials,
        {
          id,
          issuerKind: credIssuerKind,
          issuerValue: issuerVal,
          untilRevoked: credUntilRevoked,
          ...(!credUntilRevoked ? { validityMillis: ms } : {}),
          attests: credAttests.trim(),
        },
      ],
    });
    setCredId('');
    setCredIssuerValue('');
    setCredAttests('');
  };

  const addDelegation = (e: React.FormEvent) => {
    e.preventDefault();
    const id = toSlug(delId);
    const maxMs = Math.floor(Number(delMaxMs) || 0);
    const scopeList = delScope.split(',').map(toSlug).filter(Boolean);
    if (!id || !delFrom || !delTo || delFrom === delTo || maxMs <= 0 || scopeList.length === 0) return;
    if (delegations.some((d) => d.id === id)) return;
    onChange({
      ...value,
      delegations: [...delegations, { id, from: delFrom, to: delTo, scope: scopeList, maximumMillis: maxMs }],
    });
    setDelId('');
    setDelScope('');
  };

  const addRole = (e: React.FormEvent) => {
    e.preventDefault();
    const r = roleName.trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_');
    if (!r || value.roles.includes(r)) return;
    onChange({
      roles: [...value.roles, r],
      permissions: { ...value.permissions, [r]: {} },
    });
    setRoleName('');
    setShowRoleModal(false);
  };

  const togglePerm = (role: string, col: string, key: 'read' | 'create' | 'update' | 'delete') => {
    const roleMap = value.permissions[role] || {};
    const cur = roleMap[col] || { read: false, create: false, update: false, delete: false };
    const currentVal =
      key === 'create' || key === 'update'
        ? Boolean(cur[key] ?? cur.write)
        : Boolean(cur[key]);
    onChange({
      ...value,
      permissions: {
        ...value.permissions,
        [role]: {
          ...roleMap,
          [col]: {
            ...cur,
            create: cur.create ?? Boolean(cur.write),
            update: cur.update ?? Boolean(cur.write),
            [key]: !currentVal,
            write: undefined,
          },
        },
      },
    });
  };

  const updateCellMeta = (role: string, col: string, patch: Pick<PermissionCell, 'fields' | 'rowFilter'>) => {
    const roleMap = value.permissions[role] || {};
    const cur = roleMap[col] || { read: false, create: false, update: false, delete: false };
    onChange({
      ...value,
      permissions: {
        ...value.permissions,
        [role]: {
          ...roleMap,
          [col]: { ...cur, ...patch },
        },
      },
    });
  };

  return (
    <div className="st-studio-main">
      <section className="st-studio-bar" style={{ paddingBottom: 0 }}>
        <div className="st-studio-bar-row">
          <h1 className="st-h2">Step 3: Access & Roles + API Schema</h1>
          <button type="button" className="st-btn-primary" onClick={() => setShowRoleModal(true)}>
            <span className="material-symbols-outlined" style={{ fontSize: 18 }}>person_add</span>
            <span>Add Role</span>
          </button>
        </div>
        <nav aria-label="Data schema tabs" className="st-step3-tabs">
          <button type="button" className="st-step3-tab" onClick={() => onSwitchSubtab?.('step3a')}>Data Model</button>
          <button type="button" className="st-step3-tab active">Access & Roles</button>
          <button type="button" className="st-step3-tab" onClick={() => onSwitchSubtab?.('step3c')}>Logic</button>
          <button type="button" className="st-step3-tab active">API Schema</button>
          <button type="button" className="st-step3-tab" onClick={() => onSwitchSubtab?.('step3c')}>Workflows</button>
        </nav>
      </section>

      <div className="st-studio-content">
        <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="cs-between">
            <h2 className="st-title-lg">Role-vs-Collection Permission Matrix</h2>
            <div className="cs-row" style={{ gap: 6 }}>
              {value.roles.map((r) => (
                <span key={r} className="st-status-pill" style={{ background: 'var(--surface-container)', color: 'var(--on-surface)' }}>
                  {r}
                </span>
              ))}
            </div>
          </div>

          {value.roles.length === 0 || collections.length === 0 ? (
            <EmptyState
              icon="admin_panel_settings"
              title="Add roles and collections to build the matrix"
              description="Define at least one collection in Step 3A and click Add Role above."
              action={<button type="button" className="st-btn-primary" onClick={() => setShowRoleModal(true)}>Add Role</button>}
            />
          ) : (
            <div className="cs-table-wrap">
              <table className="cs-table">
                <thead>
                  <tr>
                    <th>Collection</th>
                    {value.roles.map((r) => <th key={r} className="font-mono">{r}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {collections.map((c) => (
                    <tr key={c}>
                      <td className="font-mono" style={{ fontWeight: 600 }}>{c}</td>
                      {value.roles.map((r) => {
                        const cell = value.permissions[r]?.[c] || { read: false, create: false, update: false, delete: false };
                        const flags: Array<{ k: 'read' | 'create' | 'update' | 'delete'; label: string; checked: boolean }> = [
                          { k: 'read', label: 'R', checked: Boolean(cell.read) },
                          { k: 'create', label: 'C', checked: Boolean(cell.create ?? cell.write) },
                          { k: 'update', label: 'U', checked: Boolean(cell.update ?? cell.write) },
                          { k: 'delete', label: 'D', checked: Boolean(cell.delete) },
                        ];
                        return (
                          <td key={r}>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                              <div className="cs-row" style={{ gap: 8 }}>
                                {flags.map((f) => (
                                  <label key={f.k} style={{ fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                    <input type="checkbox" checked={f.checked} onChange={() => togglePerm(r, c, f.k)} />
                                    {f.label}
                                  </label>
                                ))}
                              </div>
                              <input
                                className="cs-input font-mono"
                                style={{ fontSize: 11, padding: '3px 6px' }}
                                placeholder="Fields (blank=all)"
                                title="Field-level allowlist (comma-separated)"
                                value={(cell.fields || []).join(', ')}
                                onChange={(e) => {
                                  const nextFields = e.target.value
                                    .split(',')
                                    .map((s) => s.trim().toLowerCase().replace(/[^a-z0-9_.]+/g, '_'))
                                    .filter(Boolean);
                                  updateCellMeta(r, c, { fields: nextFields.length > 0 ? nextFields : undefined });
                                }}
                              />
                              <input
                                className="cs-input font-mono"
                                style={{ fontSize: 11, padding: '3px 6px' }}
                                placeholder='Row filter JSON'
                                title='Optional typed predicate JSON with 1 key'
                                value={cell.rowFilter || ''}
                                onChange={(e) => updateCellMeta(r, c, { rowFilter: e.target.value.trim() ? e.target.value : undefined })}
                              />
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h2 className="st-title-lg">Organisational Units & Role Assignment</h2>
          <form onSubmit={addUnit} className="cs-row" style={{ flexWrap: 'wrap', gap: 8 }}>
            <input className="cs-input font-mono" style={{ width: 200 }} placeholder="Unit name (e.g. finance_ops)" value={unitId} onChange={(e) => setUnitId(e.target.value)} />
            <select className="cs-select" style={{ width: 180 }} value={unitParent} onChange={(e) => setUnitParent(e.target.value)}>
              <option value="">Root unit (no parent)</option>
              {units.map((u) => <option key={u.id} value={u.id}>{u.id}</option>)}
            </select>
            <button type="submit" className="st-btn-outline">Add Unit</button>
          </form>
          {units.length > 0 ? (
            <div className="cs-row" style={{ flexWrap: 'wrap', gap: 6 }}>
              {units.map((u) => (
                <span key={u.id} className="st-chip font-mono" style={{ fontSize: 12 }}>
                  {u.id}{u.parent ? ` (parent: ${u.parent})` : ''}
                </span>
              ))}
            </div>
          ) : (
            <p className="cs-help">No organisational units defined yet.</p>
          )}
          {value.roles.length > 0 && units.length > 0 ? (
            <div className="st-grid-3" style={{ gap: 10 }}>
              {value.roles.map((r) => (
                <label key={r} className="cs-field">
                  <span className="cs-label font-mono">{r} unit</span>
                  <select
                    className="cs-select"
                    value={roleUnits[r] || ''}
                    onChange={(e) => {
                      const nextUnits = { ...roleUnits };
                      if (e.target.value) nextUnits[r] = e.target.value;
                      else delete nextUnits[r];
                      onChange({ ...value, roleUnits: nextUnits });
                    }}
                  >
                    <option value="">Deployment-wide</option>
                    {units.map((u) => <option key={u.id} value={u.id}>{u.id}</option>)}
                  </select>
                </label>
              ))}
            </div>
          ) : null}
        </section>

        <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h2 className="st-title-lg">Credential Requirements</h2>
          <form onSubmit={addCredential} className="cs-row" style={{ flexWrap: 'wrap', gap: 8 }}>
            <input className="cs-input font-mono" style={{ width: 160 }} placeholder="Credential ID" value={credId} onChange={(e) => setCredId(e.target.value)} />
            <select className="cs-select" style={{ width: 170 }} value={credIssuerKind} onChange={(e) => setCredIssuerKind(e.target.value as CredentialModel['issuerKind'])}>
              <option value="externalAuthority">External Authority</option>
              <option value="issuerUnit">Issuer Unit</option>
              <option value="issuerRole">Issuer Role</option>
            </select>
            <input className="cs-input font-mono" style={{ width: 160 }} placeholder="Issuer name" value={credIssuerValue} onChange={(e) => setCredIssuerValue(e.target.value)} />
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
              <input type="checkbox" checked={credUntilRevoked} onChange={(e) => setCredUntilRevoked(e.target.checked)} />
              Until revoked
            </label>
            {!credUntilRevoked ? (
              <input type="number" min={1} className="cs-input" style={{ width: 130 }} placeholder="Validity (ms)" value={credValidityMs} onChange={(e) => setCredValidityMs(e.target.value)} />
            ) : null}
            <input className="cs-input" style={{ flex: 1, minWidth: 160 }} placeholder="What this credential attests" value={credAttests} onChange={(e) => setCredAttests(e.target.value)} />
            <button type="submit" className="st-btn-outline">Add Credential</button>
          </form>
          {credentials.length > 0 ? (
            <div className="cs-table-wrap">
              <table className="cs-table">
                <thead>
                  <tr><th>Credential</th><th>Issuer</th><th>Validity</th><th>Attests</th><th>Required By Roles</th></tr>
                </thead>
                <tbody>
                  {credentials.map((cred) => (
                    <tr key={cred.id}>
                      <td className="font-mono">{cred.id}</td>
                      <td className="font-mono">{cred.issuerKind}: {cred.issuerValue}</td>
                      <td>{cred.untilRevoked ? 'Until revoked' : `${cred.validityMillis} ms`}</td>
                      <td>{cred.attests}</td>
                      <td>
                        <div className="cs-row" style={{ flexWrap: 'wrap', gap: 8 }}>
                          {value.roles.map((r) => {
                            const list = roleCredentials[r] || [];
                            const checked = list.includes(cred.id);
                            return (
                              <label key={r} style={{ fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => {
                                    const nextList = checked ? list.filter((x) => x !== cred.id) : [...list, cred.id];
                                    onChange({ ...value, roleCredentials: { ...roleCredentials, [r]: nextList } });
                                  }}
                                />
                                {r}
                              </label>
                            );
                          })}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="cs-help">No credential requirements declared yet.</p>
          )}
        </section>

        <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h2 className="st-title-lg">Delegation Chains (Scope & Expiry)</h2>
          <form onSubmit={addDelegation} className="cs-row" style={{ flexWrap: 'wrap', gap: 8 }}>
            <input className="cs-input font-mono" style={{ width: 150 }} placeholder="Rule ID" value={delId} onChange={(e) => setDelId(e.target.value)} />
            <select className="cs-select" style={{ width: 140 }} value={delFrom} onChange={(e) => setDelFrom(e.target.value)}>
              <option value="">From role...</option>
              {value.roles.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
            <select className="cs-select" style={{ width: 140 }} value={delTo} onChange={(e) => setDelTo(e.target.value)}>
              <option value="">To role...</option>
              {value.roles.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
            <input className="cs-input font-mono" style={{ flex: 1, minWidth: 160 }} placeholder="Scoped actions (comma-separated)" value={delScope} onChange={(e) => setDelScope(e.target.value)} />
            <input type="number" min={1} className="cs-input" style={{ width: 140 }} placeholder="Max expiry (ms)" value={delMaxMs} onChange={(e) => setDelMaxMs(e.target.value)} />
            <button type="submit" className="st-btn-outline">Add Delegation</button>
          </form>
          {delegations.length > 0 ? (
            <div className="cs-table-wrap">
              <table className="cs-table">
                <thead>
                  <tr><th>Rule ID</th><th>From</th><th>To</th><th>Scope (Actions)</th><th>Max Expiry</th></tr>
                </thead>
                <tbody>
                  {delegations.map((d) => (
                    <tr key={d.id}>
                      <td className="font-mono">{d.id}</td>
                      <td className="font-mono">{d.from}</td>
                      <td className="font-mono">{d.to}</td>
                      <td className="font-mono">{d.scope.join(', ')}</td>
                      <td className="tabular-nums">{d.maximumMillis} ms</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="cs-help">No delegation rules defined yet.</p>
          )}
        </section>

        <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h2 className="st-title-lg">API Schema & Endpoint Exposure</h2>
          {collections.length === 0 ? (
            <p className="cs-help">Add collections in Step 3A to preview derived API endpoints and finality quorum classes.</p>
          ) : (
            <div className="st-grid-2" style={{ gap: 16 }}>
              {collections.map((col) => (
                <article key={col} className="st-card" style={{ padding: 18, gap: 12 }}>
                  <div className="cs-between">
                    <span className="font-mono" style={{ fontSize: 13, fontWeight: 600 }}>POST /api/{col}/submit</span>
                    <span className="st-status-pill" style={{ background: '#145D00', color: '#FFFFFF' }}>Exposed</span>
                  </div>
                  <div className="cs-row" style={{ gap: 6 }}>
                    <span className="st-status-pill" style={{ background: 'var(--surface-container)', color: 'var(--on-surface)' }}>Writes: {col}</span>
                  </div>
                  <div className="st-card-footer" style={{ paddingTop: 10 }}>
                    <span style={{ fontSize: 12, fontWeight: 600 }}>Transaction Class</span>
                    <select className="cs-select" style={{ width: 'auto' }} defaultValue="routine">
                      <option value="routine">Routine (51% Quorum)</option>
                      <option value="financial">Financial (67% Quorum)</option>
                      <option value="structural">Structural (80% Quorum)</option>
                      <option value="constitutional">Constitutional (90% Quorum)</option>
                    </select>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>

      <footer className="st-l1-dock">
        {onPrev ? <button type="button" className="st-btn-outline" onClick={onPrev}>Back</button> : <span />}
        {onNext ? <button type="button" className="st-btn-primary" onClick={onNext}>Next: Logic & Workflows</button> : null}
      </footer>

      {showRoleModal ? (
        <Modal title="Add Role" onClose={() => setShowRoleModal(false)}>
          <form onSubmit={addRole} className="cs-stack-sm">
            <label className="cs-field">
              <span className="cs-label">Role Name</span>
              <input className="cs-input" value={roleName} onChange={(e) => setRoleName(e.target.value)} placeholder="e.g. CityInspector" required />
            </label>
            <div className="cs-row" style={{ justifyContent: 'flex-end', marginTop: 8 }}>
              <button type="button" className="st-btn-outline" onClick={() => setShowRoleModal(false)}>Cancel</button>
              <button type="submit" className="st-btn-primary">Create Role</button>
            </div>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}
