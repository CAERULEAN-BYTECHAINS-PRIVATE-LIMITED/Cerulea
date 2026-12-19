'use client';

import React, { useEffect, useState } from 'react';
import { tExplorer, type ExplorerLocale } from '../../lib/i18n';
import { verifyContractSourceInBrowser, verifyInclusionProofInBrowser } from '../../lib/verify';

interface VerifyScreenProps {
  initialProofRoot?: string;
  initialProofRecord?: string;
  locale?: ExplorerLocale;
}

export default function VerifyScreen({
  initialProofRoot = '',
  initialProofRecord = '',
  locale = 'en',
}: VerifyScreenProps) {
  const [proofRoot, setProofRoot] = useState(initialProofRoot);
  const [proofSiblings, setProofSiblings] = useState('');
  const [proofRecord, setProofRecord] = useState(initialProofRecord);
  const [proofResult, setProofResult] = useState<{ valid: boolean; reason: string } | null>(null);

  const [contractHash, setContractHash] = useState('');
  const [contractSource, setContractSource] = useState('');
  const [contractResult, setContractResult] = useState<{ valid: boolean; reason: string } | null>(null);

  useEffect(() => {
    if (initialProofRoot) setProofRoot(initialProofRoot);
  }, [initialProofRoot]);

  useEffect(() => {
    if (initialProofRecord) setProofRecord(initialProofRecord);
  }, [initialProofRecord]);

  const runProofVerify = async () => {
    const siblings = proofSiblings.split(',').map((s) => s.trim()).filter(Boolean);
    const res = await verifyInclusionProofInBrowser(proofRecord, proofRoot, siblings);
    setProofResult({ valid: res.valid, reason: res.reason });
  };

  const runContractVerify = async () => {
    const res = await verifyContractSourceInBrowser(contractSource, contractHash);
    setContractResult({ valid: res.valid, reason: res.reason });
  };

  return (
    <>
      <section>
        <h1 className="exp-h1">{tExplorer('explorer.verify.title', locale)}</h1>
        <p className="exp-sub">{tExplorer('explorer.verify.subtitle', locale)}</p>
      </section>

      <section className="exp-grid-12">
        <div className="exp-col-6">
          <article className="exp-card exp-card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <h2 className="exp-h3">{tExplorer('explorer.verify.title', locale)}</h2>
            <p className="exp-sub" style={{ margin: 0 }}>{tExplorer('explorer.verify.subtitle', locale)}</p>
            <input className="exp-input mono" value={proofRoot} onChange={(e) => setProofRoot(e.target.value)} placeholder={tExplorer('explorer.verify.rootPlaceholder', locale)} />
            <input className="exp-input mono" value={proofSiblings} onChange={(e) => setProofSiblings(e.target.value)} placeholder={tExplorer('explorer.verify.siblingsPlaceholder', locale)} />
            <textarea rows={5} className="exp-textarea" value={proofRecord} onChange={(e) => setProofRecord(e.target.value)} placeholder={tExplorer('explorer.verify.recordPlaceholder', locale)} />
            <div>
              <button type="button" className="exp-btn-primary" onClick={runProofVerify}>{tExplorer('explorer.verify.button', locale)}</button>
            </div>
            {proofResult && (
              <div className="exp-tile" style={{ borderColor: proofResult.valid ? 'var(--c-success)' : 'var(--c-error)' }}>
                <span style={{ fontSize: 13, color: proofResult.valid ? 'var(--c-success)' : 'var(--c-error)' }}>{proofResult.reason}</span>
              </div>
            )}
          </article>
        </div>

        <div className="exp-col-6">
          <article className="exp-card exp-card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <h2 className="exp-h3">{tExplorer('explorer.verify.contractTitle', locale)}</h2>
            <p className="exp-sub" style={{ margin: 0 }}>{tExplorer('explorer.verify.contractSubtitle', locale)}</p>
            <input className="exp-input mono" value={contractHash} onChange={(e) => setContractHash(e.target.value)} placeholder={tExplorer('explorer.verify.contractHashPlaceholder', locale)} />
            <textarea rows={7} className="exp-textarea" value={contractSource} onChange={(e) => setContractSource(e.target.value)} placeholder={tExplorer('explorer.verify.contractSourcePlaceholder', locale)} />
            <div>
              <button type="button" className="exp-btn-primary" onClick={runContractVerify}>{tExplorer('explorer.verify.contractButton', locale)}</button>
            </div>
            {contractResult && (
              <div className="exp-tile" style={{ borderColor: contractResult.valid ? 'var(--c-success)' : 'var(--c-error)' }}>
                <span style={{ fontSize: 13, color: contractResult.valid ? 'var(--c-success)' : 'var(--c-error)' }}>{contractResult.reason}</span>
              </div>
            )}
          </article>
        </div>
      </section>
    </>
  );
}
