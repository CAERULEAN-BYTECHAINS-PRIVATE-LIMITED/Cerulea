'use client';

import React, { useState } from 'react';
import { ErrorBanner } from './SharedStates';
import { fetchJson } from './api';

export function SmartContractsScreen() {
  const [substrate, setSubstrate] = useState<'native' | 'wasm' | 'evm'>('wasm');
  const [source, setSource] = useState('');
  const [compiling, setCompiling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [output, setOutput] = useState<string | null>(null);

  async function handleCompile() {
    if (!source.trim()) {
      setError('Enter contract or Blueprint source before compiling.');
      return;
    }
    setCompiling(true);
    setError(null);
    setOutput(null);
    const res = await fetchJson<unknown>('/api/compiler/compile', {
      method: 'POST',
      body: JSON.stringify({ substrate, source }),
    });
    setCompiling(false);
    if (!res.ok) {
      setError(res.error || 'Compilation failed.');
      return;
    }
    setOutput(JSON.stringify(res.data, null, 2));
  }

  return (
    <div className="st-studio-main">
      <section className="st-studio-bar">
        <div className="st-studio-bar-row">
          <div>
            <h1 className="st-h2">Execution Substrate & Artefacts</h1>
            <p className="cs-help">Compile Native Cerulea Runtime, WebAssembly (Wasm), or EVM sources.</p>
          </div>
          <button type="button" className="st-btn-primary" disabled={compiling} onClick={handleCompile}>
            {compiling ? 'Compiling...' : 'Compile Source'}
          </button>
        </div>
      </section>

      <div className="st-studio-content">
        {error ? <ErrorBanner message={error} /> : null}

        <section className="st-grid-3" style={{ gap: 16 }}>
          {[
            { k: 'native', label: 'Substrate 1', title: 'Native Cerulea Runtime', desc: 'Deterministic state transitions compiled directly from Step 3 rules.' },
            { k: 'wasm', label: 'Substrate 2', title: 'WebAssembly (Wasm)', desc: 'Sandboxed deterministic contract execution with verifiable digests.' },
            { k: 'evm', label: 'Substrate 3', title: 'EVM Compatible', desc: 'Solidity bytecode target for public dApp interoperability.' },
          ].map((item) => {
            const active = substrate === item.k;
            return (
              <button
                key={item.k}
                type="button"
                className={`st-card${active ? ' st-card-selected' : ''}`}
                style={{ textAlign: 'left', cursor: 'pointer', gap: 6 }}
                onClick={() => setSubstrate(item.k as 'native' | 'wasm' | 'evm')}
              >
                <div className="cs-between" style={{ width: '100%' }}>
                  <span className="cs-help" style={{ fontWeight: 600, color: active ? 'var(--primary)' : 'var(--on-surface-variant)' }}>
                    {active ? 'Active Substrate' : item.label}
                  </span>
                  {active ? <span className="st-status-pill" style={{ background: '#145D00', color: '#FFFFFF' }}>Selected</span> : null}
                </div>
                <h2 className="st-title-lg">{item.title}</h2>
                <p className="cs-help">{item.desc}</p>
              </button>
            );
          })}
        </section>

        <section className="st-grid-12">
          <div className="st-col-8" style={{ padding: 20, borderRadius: 12, background: '#000F1D', color: '#CDE5FF', border: '1px solid #434653', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="cs-between" style={{ borderBottom: '1px solid #434653', paddingBottom: 8 }}>
              <span className="font-mono" style={{ fontSize: 13, color: '#B0C6FF' }}>
                blueprint.{substrate === 'evm' ? 'sol' : 'cerulea.yaml'} (Level 4 Editor)
              </span>
              <span className="st-status-pill" style={{ background: 'var(--surface-container)', color: 'var(--on-surface)' }}>
                {substrate.toUpperCase()}
              </span>
            </div>
            <textarea
              className="font-mono"
              value={source}
              onChange={(e) => setSource(e.target.value)}
              placeholder="Paste Blueprint YAML/JSON or Solidity source here..."
              style={{
                width: '100%',
                minHeight: 240,
                background: 'transparent',
                color: '#CDE5FF',
                border: 'none',
                outline: 'none',
                fontSize: 12,
                lineHeight: 1.6,
                resize: 'vertical',
              }}
            />
          </div>

          <aside className="st-card st-col-4" style={{ gap: 12 }}>
            <h2 className="st-title-lg">Generated Artefacts</h2>
            {output ? (
              <pre className="cs-code-box" style={{ margin: 0 }}>{output}</pre>
            ) : (
              <p className="cs-help">Compile output, bytecode digests, and schema diagnostics appear here.</p>
            )}
          </aside>
        </section>
      </div>
    </div>
  );
}
