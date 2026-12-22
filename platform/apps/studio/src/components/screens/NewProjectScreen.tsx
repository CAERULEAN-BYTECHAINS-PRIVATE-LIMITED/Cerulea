'use client';

import React, { useState } from 'react';
import { ErrorBanner } from './SharedStates';
import { fetchJson } from './api';
import type { DivisionKey, ProjectSummary } from './types';

export function NewProjectScreen({
  division = 'dapps',
  onCreated,
  onBrowseTemplates,
  onCancel,
}: {
  division?: DivisionKey;
  onCreated: (project: ProjectSummary) => void;
  onBrowseTemplates: () => void;
  onCancel?: () => void;
}) {
  const [door, setDoor] = useState<'describe' | 'fresh'>('describe');
  const [description, setDescription] = useState('');
  const [name, setName] = useState('');
  const [selectedDivision, setSelectedDivision] = useState<DivisionKey>(division);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const projectName = name.trim() || description.trim().slice(0, 48);
    if (!projectName) {
      setError('Enter a project name or short application description.');
      return;
    }
    setBusy(true);
    setError(null);
    const res = await fetchJson<{ project?: ProjectSummary } & ProjectSummary>('/api/projects', {
      method: 'POST',
      body: JSON.stringify({
        name: projectName,
        description: description.trim() || undefined,
        division: selectedDivision,
      }),
    });
    setBusy(false);
    if (!res.ok || !res.data) {
      setError(res.error || 'Could not create project.');
      return;
    }
    onCreated(res.data.project || res.data);
  }

  return (
    <main className="st-main">
      <section style={{ maxWidth: 672, display: 'flex', flexDirection: 'column', gap: 6 }}>
        <span className="st-eyebrow">New Project</span>
        <h1 className="st-h1">How would you like to start?</h1>
        <p style={{ fontSize: 14, color: 'var(--on-surface-variant)' }}>
          Pick one of the three entry doors below. Paths can be switched before creating the project.
        </p>
      </section>

      {error ? <ErrorBanner message={error} /> : null}

      <section aria-label="Three entry doors" className="st-grid-3">
        <button
          type="button"
          className={`st-card${door === 'describe' ? ' st-card-selected' : ''}`}
          style={{ textAlign: 'left', cursor: 'pointer' }}
          onClick={() => setDoor('describe')}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span className="st-icon-box st-icon-box-sm" style={{ background: '#004AAD', color: '#FFFFFF' }}>
                <span className="material-symbols-outlined" style={{ fontSize: 20 }}>edit_note</span>
              </span>
              {door === 'describe' ? (
                <span className="st-status-pill" style={{ background: 'var(--primary)', color: 'var(--on-primary)' }}>Selected</span>
              ) : null}
            </div>
            <h2 className="st-title-lg">Describe it</h2>
            <p style={{ fontSize: 12, color: 'var(--on-surface-variant)' }}>
              Write what the application needs in plain language to initialize the project Blueprint.
            </p>
          </div>
        </button>

        <button
          type="button"
          className="st-card"
          style={{ textAlign: 'left', cursor: 'pointer' }}
          onClick={onBrowseTemplates}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <span className="st-icon-box st-icon-box-sm" style={{ background: 'var(--surface-container)', color: 'var(--primary)' }}>
              <span className="material-symbols-outlined" style={{ fontSize: 20 }}>grid_view</span>
            </span>
            <h2 className="st-title-lg">Browse it</h2>
            <p style={{ fontSize: 12, color: 'var(--on-surface-variant)' }}>
              Search verified templates by category, division, and network type, and compare side by side.
            </p>
          </div>
          <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--primary)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <span>Open Template Gallery</span>
            <span className="material-symbols-outlined" style={{ fontSize: 16 }}>arrow_forward</span>
          </span>
        </button>

        <button
          type="button"
          className={`st-card${door === 'fresh' ? ' st-card-selected' : ''}`}
          style={{ textAlign: 'left', cursor: 'pointer' }}
          onClick={() => setDoor('fresh')}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <span className="st-icon-box st-icon-box-sm" style={{ background: 'var(--surface-container)', color: 'var(--on-surface-variant)' }}>
              <span className="material-symbols-outlined" style={{ fontSize: 20 }}>edit_square</span>
            </span>
            <h2 className="st-title-lg">Start fresh</h2>
            <p style={{ fontSize: 12, color: 'var(--on-surface-variant)' }}>
              Open a blank Studio workspace at Step 1 (Foundation) and define every rule manually.
            </p>
          </div>
          <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--primary)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <span>Go to Step 1</span>
            <span className="material-symbols-outlined" style={{ fontSize: 16 }}>arrow_forward</span>
          </span>
        </button>
      </section>

      <section className="st-grid-12">
        <form onSubmit={handleCreate} className="st-card st-col-5" style={{ gap: 14 }}>
          <h2 className="st-title-lg">{door === 'describe' ? 'Describe your application' : 'Blank project details'}</h2>

          <label className="cs-field">
            <span className="cs-label">Project name</span>
            <input
              type="text"
              className="cs-input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Municipal Permit Portal"
              required
            />
          </label>

          <label className="cs-field">
            <span className="cs-label">Division</span>
            <select
              className="cs-select"
              value={selectedDivision}
              onChange={(e) => setSelectedDivision(e.target.value as DivisionKey)}
            >
              <option value="dapps">dApps</option>
              <option value="enterprise">Enterprise</option>
              <option value="govt">Government</option>
            </select>
          </label>

          <label className="cs-field">
            <span className="cs-label">What should it do and who uses it?</span>
            <textarea
              rows={5}
              className="cs-textarea"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe collections, approval workflows, and participant roles."
            />
          </label>

          <button type="submit" className="st-btn-full st-btn-blue" disabled={busy}>
            <span className="material-symbols-outlined" style={{ fontSize: 18 }}>add</span>
            <span>{busy ? 'Creating project...' : 'Create & Open Studio'}</span>
          </button>
        </form>

        <div className="st-card st-col-7">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <h2 className="st-title-lg">Selected Studio Setup</h2>
            <span className="st-status-pill" style={{ background: '#145D00', color: '#FFFFFF' }}>Ready</span>
          </div>

          <div className="st-grid-2" style={{ gap: 12 }}>
            <div className="st-card-inner">
              <span style={{ fontSize: 11, color: 'var(--on-surface-variant)' }}>Selected Track</span>
              <span className="st-title-lg" style={{ fontSize: 16, textTransform: 'capitalize' }}>
                {selectedDivision}
              </span>
              <p style={{ fontSize: 12, color: 'var(--on-surface-variant)' }}>
                Controls default visibility posture and governance rules in Step 1.
              </p>
            </div>
            <div className="st-card-inner">
              <span style={{ fontSize: 11, color: 'var(--on-surface-variant)' }}>Next Step</span>
              <span className="st-title-lg" style={{ fontSize: 16 }}>
                Step 1: Foundation
              </span>
              <p style={{ fontSize: 12, color: 'var(--on-surface-variant)' }}>
                Creates a versioned Blueprint record inside Cerulea APIs.
              </p>
            </div>
          </div>

          <div className="st-card-footer" style={{ justifyContent: 'flex-end' }}>
            {onCancel ? (
              <button type="button" className="st-btn-outline" onClick={onCancel}>Back to Projects</button>
            ) : null}
            <button type="button" className="st-btn-outline" onClick={onBrowseTemplates}>Switch to Template Gallery</button>
          </div>
        </div>
      </section>
    </main>
  );
}
