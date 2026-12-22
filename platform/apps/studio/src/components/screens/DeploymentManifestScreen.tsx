'use client';

import React, { useMemo, useState } from 'react';
import { buildUnifiedManifest } from '@/lib/deployment-manifest-engine';

export function DeploymentManifestScreen({
  projectName = 'Untitled Project',
  blueprintHash,
  blueprint,
  compiledManifest,
  onBack,
}: {
  projectName?: string;
  blueprintHash?: string;
  blueprint?: Parameters<typeof buildUnifiedManifest>[0]['blueprint'];
  compiledManifest?: Parameters<typeof buildUnifiedManifest>[0]['compiledManifest'];
  onBack?: () => void;
}) {
  const [view, setView] = useState<'summary' | 'atomic' | 'comparison'>('summary');

  const manifest = useMemo(
    () => buildUnifiedManifest({ projectName, blueprintHash, blueprint, compiledManifest }),
    [projectName, blueprintHash, blueprint, compiledManifest],
  );

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(manifest, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${projectName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-manifest.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="st-studio-main">
      <section className="st-studio-bar">
        <div className="st-studio-bar-row">
          <div>
            <h1 className="st-h2">Deployment Manifest</h1>
            <p className="cs-help">Complete auditable specification across 12 canonical groups.</p>
          </div>
          <div className="cs-row">
            <div role="group" aria-label="Manifest view" className="st-segmented">
              <button type="button" className={`st-seg-btn${view === 'summary' ? ' active' : ''}`} onClick={() => setView('summary')}>Summary</button>
              <button type="button" className={`st-seg-btn${view === 'atomic' ? ' active' : ''}`} onClick={() => setView('atomic')}>Atomic</button>
              <button type="button" className={`st-seg-btn${view === 'comparison' ? ' active' : ''}`} onClick={() => setView('comparison')}>Comparison</button>
            </div>
            <button type="button" className="st-btn-primary" onClick={exportJson}>Export JSON</button>
            {onBack ? <button type="button" className="st-btn-outline" onClick={onBack}>Back</button> : null}
          </div>
        </div>
      </section>

      <div className="st-studio-content">
        <section className="st-grid-3" style={{ gap: 16 }}>
          {manifest.groups.map((g, i) => (
            <article key={g.key} className="st-card" style={{ padding: 18, gap: 10 }}>
              <div>
                <span className="st-eyebrow">{String(i + 1).padStart(2, '0')} - {g.label}</span>
                <h2 className="st-title-lg" style={{ fontSize: 16, marginTop: 2 }}>
                  {g.items.length} derived {g.items.length === 1 ? 'item' : 'items'}
                </h2>
              </div>
              {view === 'atomic' && g.items.length > 0 ? (
                <div className="cs-stack-sm">
                  {g.items.map((item, idx) => (
                    <div key={`${item.title}-${idx}`} className="st-card-inner" style={{ padding: 8 }}>
                      <span style={{ fontSize: 12, fontWeight: 600 }}>{item.title}</span>
                      {item.detail ? <span className="font-mono" style={{ fontSize: 11, color: 'var(--on-surface-variant)' }}>{item.detail}</span> : null}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="cs-help">
                  {g.items.length === 0 ? 'No derived items yet.' : g.items.map((x) => x.title).slice(0, 3).join(', ')}
                </p>
              )}
            </article>
          ))}
        </section>
      </div>
    </div>
  );
}
