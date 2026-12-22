'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { BrandMark, ThemeToggle } from './SharedStates';
import { PrimaryTopNav, ProfileMenu } from './StudioAppShell';
import { extractArray, fetchJson, formatDate } from './api';
import type { ProjectSummary } from './types';

function StatusPill({ status }: { status?: string | null }) {
  const s = (status || 'draft').toLowerCase();
  if (s === 'live' || s === 'active' || s === 'deployed') {
    return (
      <span className="st-status-pill" style={{ background: '#145D00', color: '#FFFFFF' }}>
        <span className="st-status-dot" style={{ background: '#30B700' }} />
        <span>Live</span>
      </span>
    );
  }
  if (s === 'deploying' || s === 'pending' || s === 'running') {
    return (
      <span className="st-status-pill" style={{ background: '#FFCF20', color: '#231A00' }}>
        <span className="st-status-dot" style={{ background: '#735C00' }} />
        <span>Deploying</span>
      </span>
    );
  }
  if (s === 'failed' || s === 'error' || s === 'closed') {
    return (
      <span className="st-status-pill" style={{ background: 'var(--error-container)', color: 'var(--on-error-container)' }}>
        <span>{s === 'closed' ? 'Closed' : 'Failed'}</span>
      </span>
    );
  }
  return (
    <span className="st-status-pill" style={{ background: 'var(--surface-high)', color: 'var(--on-surface)' }}>
      <span>Draft</span>
    </span>
  );
}

export function ProjectPickerScreen({
  division,
  onSelectProject,
  onNewProject,
}: {
  division?: string;
  onSelectProject?: (project: ProjectSummary) => void;
  onNewProject?: () => void;
}) {
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [previewState, setPreviewState] = useState<'auto' | 'empty' | 'loading' | 'error'>('auto');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const qs = division ? `?division=${encodeURIComponent(division)}` : '';
    const res = await fetchJson<unknown>(`/api/projects${qs}`);
    if (!res.ok) {
      setError(res.error || 'Unable to load workspace projects.');
      setProjects([]);
    } else {
      setProjects(
        extractArray<ProjectSummary>(res.data, ['projects', 'items', 'data']).filter(
          (p) => (p.status || '').toLowerCase() !== 'closed',
        ),
      );
    }
    setLoading(false);
  }, [division]);

  useEffect(() => {
    void load();
  }, [load]);

  const effectiveView =
    previewState !== 'auto'
      ? previewState
      : loading
      ? 'loading'
      : error
      ? 'error'
      : projects.length === 0
      ? 'empty'
      : 'populated';

  const content = (
    <main className="st-main">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 16 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, fontWeight: 600 }}>
            <Link href="/" style={{ color: 'var(--primary)', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <span className="material-symbols-outlined" style={{ fontSize: 16 }}>arrow_back</span>
              <span>Divisions</span>
            </Link>
            <span style={{ color: 'var(--outline)' }}>/</span>
            <span style={{ color: 'var(--on-surface-variant)' }}>{division || 'All Workspaces'}</span>
          </div>
          <h1 className="st-h1">Your Projects</h1>
          <p style={{ fontSize: 14, color: 'var(--on-surface-variant)' }}>
            Resume an existing build in Studio or start a new dApp or private blockchain.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div role="group" aria-label="View state" className="st-segmented">
            <button type="button" className={`st-seg-btn${previewState === 'auto' ? ' active' : ''}`} onClick={() => setPreviewState('auto')}>
              Projects ({projects.length})
            </button>
            <button type="button" className={`st-seg-btn${previewState === 'empty' ? ' active' : ''}`} onClick={() => setPreviewState('empty')}>
              Empty
            </button>
            <button type="button" className={`st-seg-btn${previewState === 'loading' ? ' active' : ''}`} onClick={() => setPreviewState('loading')}>
              Loading
            </button>
            <button type="button" className={`st-seg-btn${previewState === 'error' ? ' active' : ''}`} onClick={() => setPreviewState('error')}>
              Error
            </button>
          </div>

          {onNewProject ? (
            <button type="button" className="st-btn-primary" onClick={onNewProject}>
              <span className="material-symbols-outlined" style={{ fontSize: 18 }}>add</span>
              <span>New Project</span>
            </button>
          ) : (
            <Link href="/studio?new=1" className="st-btn-primary">
              <span className="material-symbols-outlined" style={{ fontSize: 18 }}>add</span>
              <span>New Project</span>
            </Link>
          )}
        </div>
      </div>

      {effectiveView === 'populated' ? (
        <section className="st-grid-3">
          {projects.map((p) => (
            <article key={p.id} className="st-card">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <StatusPill status={p.status} />
                  <span className="st-status-pill" style={{ background: 'var(--surface-container)', color: 'var(--on-surface-variant)' }}>
                    {p.division === 'govt' ? 'Private Blockchain' : p.division === 'enterprise' ? 'Consortium' : 'dApp'}
                  </span>
                </div>
                <div>
                  <h2 className="st-title-lg">{p.name}</h2>
                  <p style={{ fontSize: 12, color: 'var(--on-surface-variant)' }} className="tabular-nums">
                    Updated {formatDate(p.updatedAt || p.createdAt)}
                  </p>
                </div>
                <p style={{ fontSize: 14, color: 'var(--on-surface-variant)' }}>
                  {p.description || 'No description provided yet.'}
                </p>
              </div>
              <footer className="st-card-footer">
                <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--primary)', textTransform: 'capitalize' }}>
                  {p.division || '-'}
                </span>
                {onSelectProject ? (
                  <button type="button" className="st-btn-primary" onClick={() => onSelectProject(p)}>
                    Open in Studio
                  </button>
                ) : (
                  <Link href={`/studio?project=${encodeURIComponent(p.id)}`} className="st-btn-primary">
                    Open in Studio
                  </Link>
                )}
              </footer>
            </article>
          ))}

          {onNewProject ? (
            <button type="button" className="st-new-tile" onClick={onNewProject}>
              <span className="st-icon-box" style={{ borderRadius: '9999px', background: 'var(--primary)', color: 'var(--on-primary)' }}>
                <span className="material-symbols-outlined" style={{ fontSize: 24 }}>add</span>
              </span>
              <span className="st-title-lg" style={{ fontSize: 16 }}>New Project</span>
              <span style={{ fontSize: 12, color: 'var(--on-surface-variant)' }}>
                Describe it, browse templates, or start fresh
              </span>
            </button>
          ) : (
            <Link href="/studio?new=1" className="st-new-tile">
              <span className="st-icon-box" style={{ borderRadius: '9999px', background: 'var(--primary)', color: 'var(--on-primary)' }}>
                <span className="material-symbols-outlined" style={{ fontSize: 24 }}>add</span>
              </span>
              <span className="st-title-lg" style={{ fontSize: 16 }}>New Project</span>
              <span style={{ fontSize: 12, color: 'var(--on-surface-variant)' }}>
                Describe it, browse templates, or start fresh
              </span>
            </Link>
          )}
        </section>
      ) : null}

      {effectiveView === 'empty' ? (
        <section style={{ padding: 32, borderRadius: 16, background: 'var(--surface-low)', border: '1px solid var(--outline-variant)', display: 'flex', flexDirection: 'column', gap: 24 }}>
          <div style={{ maxWidth: 560, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <h2 className="st-h2">No projects in this workspace yet</h2>
            <p style={{ fontSize: 14, color: 'var(--on-surface-variant)' }}>
              Choose what to build first. Both options open the guided six-step Studio workflow.
            </p>
          </div>
          <div className="st-grid-2">
            <article className="st-card">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <span className="st-icon-box st-icon-box-sm" style={{ background: '#004AAD', color: '#FFFFFF' }}>
                  <span className="material-symbols-outlined" style={{ fontSize: 20 }}>apps</span>
                </span>
                <h3 className="st-title-lg">Start a dApp</h3>
                <p style={{ fontSize: 14, color: 'var(--on-surface-variant)' }}>
                  Connect to an existing public or consortium network with auto-generated screens and APIs.
                </p>
              </div>
              {onNewProject ? (
                <button type="button" className="st-btn-full st-btn-blue" onClick={onNewProject}>Create dApp</button>
              ) : (
                <Link href="/studio?division=dapps&new=1" className="st-btn-full st-btn-blue">Create dApp</Link>
              )}
            </article>

            <article className="st-card">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <span className="st-icon-box st-icon-box-sm" style={{ background: '#30B700', color: '#FFFFFF' }}>
                  <span className="material-symbols-outlined" style={{ fontSize: 20 }}>hub</span>
                </span>
                <h3 className="st-title-lg">Launch a Private Blockchain</h3>
                <p style={{ fontSize: 14, color: 'var(--on-surface-variant)' }}>
                  Provision dedicated validators, custom block intervals, and organization-level access control.
                </p>
              </div>
              {onNewProject ? (
                <button type="button" className="st-btn-full st-btn-blue" onClick={onNewProject}>Create Private Blockchain</button>
              ) : (
                <Link href="/studio?division=enterprise&new=1" className="st-btn-full st-btn-blue">Create Private Blockchain</Link>
              )}
            </article>
          </div>
        </section>
      ) : null}

      {effectiveView === 'loading' ? (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div style={{ fontSize: 14, color: 'var(--on-surface-variant)' }}>Loading projects from workspace...</div>
          <div className="st-grid-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="st-card" style={{ height: 224, background: 'var(--surface-container)' }} />
            ))}
          </div>
        </section>
      ) : null}

      {effectiveView === 'error' ? (
        <div role="alert" className="cs-alert cs-alert-error" style={{ padding: 24, justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
            <span className="material-symbols-outlined" style={{ fontSize: 24 }}>error</span>
            <div>
              <h2 className="st-title-lg" style={{ fontSize: 16 }}>Unable to load workspace projects</h2>
              <p style={{ fontSize: 14 }}>{error || 'Check the workspace network connection or refresh the session, then retry.'}</p>
            </div>
          </div>
          <button type="button" className="cs-btn cs-btn-danger" onClick={() => { setPreviewState('auto'); void load(); }}>
            Retry
          </button>
        </div>
      ) : null}
    </main>
  );

  if (onSelectProject || onNewProject) {
    return content;
  }

  return (
    <div className="st-page">
      <header className="cs-public-header">
        <Link href="/" style={{ textDecoration: 'none' }}>
          <BrandMark subtitle="Workspace Projects" />
        </Link>
        <PrimaryTopNav />
        <div className="cs-row">
          <ThemeToggle />
          <ProfileMenu />
        </div>
      </header>
      {content}
    </div>
  );
}
