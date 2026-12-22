'use client';

import React, { useState } from 'react';

export interface PostureAnswers {
  visibility: string;
  auditing: string;
  approvalModel: string;
  retention: string;
}

export function LevelOneQuestionsScreen({
  templateName,
  onComplete,
  onBack,
}: {
  templateName?: string;
  onComplete: (answers: PostureAnswers) => void;
  onBack?: () => void;
}) {
  const [answers, setAnswers] = useState<PostureAnswers>({
    visibility: 'public_portal',
    auditing: 'encrypted',
    approvalModel: 'dual',
    retention: 'permanent',
  });

  return (
    <div className="st-l1-shell">
      <aside className="st-l1-sidebar">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <button type="button" className="cs-nav-item" onClick={onBack}>
            <span className="material-symbols-outlined" style={{ fontSize: 18 }}>folder_open</span>
            <span>My Projects</span>
          </button>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span style={{ padding: '0 10px', fontSize: 11, fontWeight: 600, color: 'var(--on-surface-variant)' }}>
              Guided setup
            </span>
            <div style={{ padding: 12, borderRadius: 8, background: 'var(--primary)', color: 'var(--on-primary)', display: 'flex', flexDirection: 'column', gap: 2 }}>
              <span style={{ fontSize: 11, opacity: 0.9 }}>Level 1 · Template</span>
              <span style={{ fontSize: 12, fontWeight: 600 }}>Plain Questions</span>
            </div>
            <p style={{ padding: '4px 10px', fontSize: 12, color: 'var(--on-surface-variant)' }}>
              Technical steps are populated automatically from these answers.
            </p>
          </div>
        </div>
      </aside>

      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <section className="st-l1-topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <h1 className="st-h2">Quick Posture Questions</h1>
            <span className="st-status-pill" style={{ background: '#145D00', color: '#FFFFFF' }}>
              {templateName || 'Template Mode'}
            </span>
          </div>

          <div role="group" aria-label="Disclosure level" className="st-segmented">
            <span className="st-seg-btn active">1 Template</span>
            <span className="st-seg-btn">2 Outcomes</span>
            <span className="st-seg-btn">3 Designer</span>
            <span className="st-seg-btn">4 Blueprint</span>
          </div>
        </section>

        <div className="st-l1-body">
          <p className="st-lead">
            Answer three everyday questions about how the team works. When finished, continue directly into Studio or Deploy.
          </p>

          <fieldset className="st-card" style={{ gap: 12 }}>
            <legend className="st-title-lg" style={{ padding: '0 6px' }}>
              1. Who should be able to view the records?
            </legend>
            <label className={`st-radio-card${answers.visibility === 'public_portal' ? ' selected' : ''}`}>
              <input
                type="radio"
                name="q1"
                checked={answers.visibility === 'public_portal'}
                onChange={() => setAnswers((a) => ({ ...a, visibility: 'public_portal' }))}
                style={{ marginTop: 3 }}
              />
              <div>
                <div style={{ fontSize: 14, fontWeight: 600 }}>Public verification portal + staff workspace</div>
                <div style={{ fontSize: 12, color: 'var(--on-surface-variant)' }}>
                  Anyone can check whether a record is valid; only staff can edit or upload files.
                </div>
              </div>
            </label>
            <label className={`st-radio-card${answers.visibility === 'private' ? ' selected' : ''}`}>
              <input
                type="radio"
                name="q1"
                checked={answers.visibility === 'private'}
                onChange={() => setAnswers((a) => ({ ...a, visibility: 'private' }))}
                style={{ marginTop: 3 }}
              />
              <div>
                <div style={{ fontSize: 14, fontWeight: 600 }}>Only invited staff and partner organizations</div>
                <div style={{ fontSize: 12, color: 'var(--on-surface-variant)' }}>
                  All records stay private inside approved workspace members.
                </div>
              </div>
            </label>
          </fieldset>

          <fieldset className="st-card" style={{ gap: 12 }}>
            <legend className="st-title-lg" style={{ padding: '0 6px' }}>
              2. Do records include personal or confidential documents?
            </legend>
            <label className={`st-radio-card${answers.auditing === 'encrypted' ? ' selected' : ''}`}>
              <input
                type="radio"
                name="q2"
                checked={answers.auditing === 'encrypted'}
                onChange={() => setAnswers((a) => ({ ...a, auditing: 'encrypted' }))}
                style={{ marginTop: 3 }}
              />
              <div>
                <div style={{ fontSize: 14, fontWeight: 600 }}>Yes, keep files private and encrypted</div>
                <div style={{ fontSize: 12, color: 'var(--on-surface-variant)' }}>
                  Uploaded blueprints and applicant details are encrypted and hidden from public view.
                </div>
              </div>
            </label>
            <label className={`st-radio-card${answers.auditing === 'standard' ? ' selected' : ''}`}>
              <input
                type="radio"
                name="q2"
                checked={answers.auditing === 'standard'}
                onChange={() => setAnswers((a) => ({ ...a, auditing: 'standard' }))}
                style={{ marginTop: 3 }}
              />
              <div>
                <div style={{ fontSize: 14, fontWeight: 600 }}>No, standard public reference data</div>
                <div style={{ fontSize: 12, color: 'var(--on-surface-variant)' }}>
                  Only non-sensitive reference numbers and status dates are stored.
                </div>
              </div>
            </label>
          </fieldset>

          <fieldset className="st-card" style={{ gap: 12 }}>
            <legend className="st-title-lg" style={{ padding: '0 6px' }}>
              3. How should important changes be approved?
            </legend>
            <label className={`st-radio-card${answers.approvalModel === 'dual' ? ' selected' : ''}`}>
              <input
                type="radio"
                name="q3"
                checked={answers.approvalModel === 'dual'}
                onChange={() => setAnswers((a) => ({ ...a, approvalModel: 'dual' }))}
                style={{ marginTop: 3 }}
              />
              <div>
                <div style={{ fontSize: 14, fontWeight: 600 }}>Require two-person or department sign-off</div>
                <div style={{ fontSize: 12, color: 'var(--on-surface-variant)' }}>
                  Prevents accidental approvals by requiring a second reviewer.
                </div>
              </div>
            </label>
            <label className={`st-radio-card${answers.approvalModel === 'single' ? ' selected' : ''}`}>
              <input
                type="radio"
                name="q3"
                checked={answers.approvalModel === 'single'}
                onChange={() => setAnswers((a) => ({ ...a, approvalModel: 'single' }))}
                style={{ marginTop: 3 }}
              />
              <div>
                <div style={{ fontSize: 14, fontWeight: 600 }}>Single administrator approval</div>
                <div style={{ fontSize: 12, color: 'var(--on-surface-variant)' }}>
                  Fastest workflow for small teams with one designated lead.
                </div>
              </div>
            </label>
          </fieldset>
        </div>

        <footer className="st-l1-dock">
          <button type="button" className="st-btn-outline" onClick={onBack}>Back to Templates</button>
          <button type="button" className="st-btn-primary" onClick={() => onComplete(answers)}>
            <span>Review & Go to Deploy</span>
            <span className="material-symbols-outlined" style={{ fontSize: 18 }}>rocket_launch</span>
          </button>
        </footer>
      </div>
    </div>
  );
}
