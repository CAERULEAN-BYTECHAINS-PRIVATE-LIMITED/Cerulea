'use client';

import React, { useState } from 'react';
import { EmptyState, Modal } from './SharedStates';

export interface RolePermissionMatrix {
  roles: string[];
  permissions: Record<string, Record<string, { read: boolean; write: boolean; delete: boolean }>>;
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

  const togglePerm = (role: string, col: string, key: 'read' | 'write' | 'delete') => {
    const roleMap = value.permissions[role] || {};
    const cur = roleMap[col] || { read: false, write: false, delete: false };
    onChange({
      ...value,
      permissions: {
        ...value.permissions,
        [role]: {
          ...roleMap,
          [col]: { ...cur, [key]: !cur[key] },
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
                        const cell = value.permissions[r]?.[c] || { read: false, write: false, delete: false };
                        return (
                          <td key={r}>
                            <div className="cs-row" style={{ gap: 8 }}>
                              {(['read', 'write', 'delete'] as const).map((k) => (
                                <label key={k} style={{ fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                  <input type="checkbox" checked={cell[k]} onChange={() => togglePerm(r, c, k)} />
                                  {k[0].toUpperCase()}
                                </label>
                              ))}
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
