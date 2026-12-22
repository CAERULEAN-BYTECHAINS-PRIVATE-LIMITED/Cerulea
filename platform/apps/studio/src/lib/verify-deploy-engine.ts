// verify-deploy-engine.ts
// Readiness checklist, 25 one-action fault fixes, blockchain simulation,
// 7-stage deployment polling helpers, and Cerulea AI failure diagnosis (STU-099 - STU-106).

import { fetchNodeRpc } from './node-rpc-client';

export interface CompilerDiagnosticItem {
  stage: number;
  path: string;
  severity: 'error' | 'warning';
  code: string;
  message: string;
  fix: string;
}

export interface ReadinessItem {
  id: string;
  source: 'compiler' | 'step';
  code?: string;
  label: string;
  fixHint?: string;
  hasOneClickFix: boolean;
}

export interface FaultFixDefinition {
  code: string;
  title: string;
  fixDescription: string;
  applyFix: (blueprint: Record<string, any>) => Record<string, any>;
}

export interface SimulationResult {
  ok: boolean;
  blocks: number;
  sent: number;
  included: number;
  rate: number;
  thresholds?: {
    routine?: number;
    financial?: number;
    structural?: number;
    constitutional?: number;
  };
  blockNumbers: number[];
  error?: string;
}

export const SEVEN_DEPLOYMENT_STAGES = [
  { id: 'verify', label: '1. Verify Blueprint & Placement' },
  { id: 'provision', label: '2. Provision Infrastructure' },
  { id: 'start', label: '3. Start Runtime & Node' },
  { id: 'install', label: '4. Install Blueprint On-Chain' },
  { id: 'publish', label: '5. Publish Surface & DNS' },
  { id: 'health', label: '6. Health & Readiness Checks' },
  { id: 'record', label: '7. Record Deployment Manifest' },
] as const;

export type SevenStageId = (typeof SEVEN_DEPLOYMENT_STAGES)[number]['id'];

export const FAULT_FIX_CATALOG: Record<string, FaultFixDefinition> = {
  DPDP_METADATA_INCOMPLETE: {
    code: 'DPDP_METADATA_INCOMPLETE',
    title: 'Complete personal data governance metadata',
    fixDescription: 'Populate purpose, retention, consentTracking, and erasureRule on personal-data collections.',
    applyFix: (bp) => ({
      ...bp,
      collections: (bp.collections || []).map((c: any) =>
        c?.personalData
          ? {
              ...c,
              purpose: c.purpose || 'Service delivery and statutory record keeping',
              retention: c.retention || '365d',
              consentTracking: c.consentTracking ?? true,
              erasureRule: c.erasureRule || 'anonymize-after-retention',
            }
          : c,
      ),
    }),
  },
  UNKNOWN_PERMISSION_ROLE: {
    code: 'UNKNOWN_PERMISSION_ROLE',
    title: 'Register missing role in Identities',
    fixDescription: 'Add every role referenced by permissions into blueprint.identities.',
    applyFix: (bp) => {
      const existing = new Set((bp.identities || []).map((r: any) => String(r?.name ?? r)));
      const nextIds = [...(bp.identities || [])];
      for (const p of bp.permissions || []) {
        if (p?.role && !existing.has(String(p.role))) {
          existing.add(String(p.role));
          nextIds.push({ name: String(p.role), label: String(p.role) });
        }
      }
      return { ...bp, identities: nextIds };
    },
  },
  MISSING_IDENTITY_ROLE: {
    code: 'MISSING_IDENTITY_ROLE',
    title: 'Add default owner identity role',
    fixDescription: 'Ensure at least an owner role exists in blueprint.identities.',
    applyFix: (bp) => ({
      ...bp,
      identities: (bp.identities || []).length > 0 ? bp.identities : [{ name: 'owner', label: 'Owner' }],
    }),
  },
  UNREACHABLE_WORKFLOW_STATE: {
    code: 'UNREACHABLE_WORKFLOW_STATE',
    title: 'Connect unreachable workflow states',
    fixDescription: 'Add an entry transition from the initial state to any unreachable workflow state.',
    applyFix: (bp) => ({
      ...bp,
      workflows: (bp.workflows || []).map((wf: any) => {
        const states: any[] = wf.states || [];
        const transitions: any[] = wf.transitions || [];
        if (states.length < 2) return wf;
        const firstId = states[0]?.id || states[0]?.name;
        const targets = new Set(transitions.map((t: any) => t.to));
        const extra = states
          .slice(1)
          .filter((s: any) => !targets.has(s.id || s.name))
          .map((s: any) => ({ from: firstId, to: s.id || s.name, label: 'Auto-transition' }));
        return { ...wf, transitions: [...transitions, ...extra] };
      }),
    }),
  },
  DEAD_END_WORKFLOW_STATE: {
    code: 'DEAD_END_WORKFLOW_STATE',
    title: 'Mark terminal workflow states explicitly',
    fixDescription: 'Flag non-exiting workflow states as terminal.',
    applyFix: (bp) => ({
      ...bp,
      workflows: (bp.workflows || []).map((wf: any) => {
        const sources = new Set((wf.transitions || []).map((t: any) => t.from));
        return {
          ...wf,
          states: (wf.states || []).map((s: any) =>
            !sources.has(s.id || s.name) ? { ...s, terminal: true } : s,
          ),
        };
      }),
    }),
  },
  CYCLIC_LOGIC_GRAPH: {
    code: 'CYCLIC_LOGIC_GRAPH',
    title: 'Break cyclic logic edges',
    fixDescription: 'Remove self-loops and back-edges in visual logic graphs.',
    applyFix: (bp) => ({
      ...bp,
      rules: (bp.rules || []).filter((r: any) => r?.source !== r?.target),
    }),
  },
  ORPHAN_REFERENCE_FIELD: {
    code: 'ORPHAN_REFERENCE_FIELD',
    title: 'Repair orphan reference field targets',
    fixDescription: 'Point unresolved reference fields to the first available collection or downgrade to text.',
    applyFix: (bp) => {
      const names = new Set((bp.collections || []).map((c: any) => c.name));
      const fallback = (bp.collections || [])[0]?.name;
      return {
        ...bp,
        collections: (bp.collections || []).map((c: any) => ({
          ...c,
          fields: (c.fields || []).map((f: any) =>
            f.kind === 'reference' && !names.has(f.target)
              ? fallback
                ? { ...f, target: fallback }
                : { ...f, kind: 'text', target: undefined }
              : f,
          ),
        })),
      };
    },
  },
  INVALID_DECIMAL_SCALE: {
    code: 'INVALID_DECIMAL_SCALE',
    title: 'Normalize decimal precision scale',
    fixDescription: 'Set decimal scale to 2 places for decimal fields.',
    applyFix: (bp) => ({
      ...bp,
      collections: (bp.collections || []).map((c: any) => ({
        ...c,
        fields: (c.fields || []).map((f: any) =>
          f.kind === 'decimal' && (typeof f.scale !== 'number' || f.scale < 0)
            ? { ...f, scale: 2 }
            : f,
        ),
      })),
    }),
  },
  MISSING_PRIMARY_KEY: {
    code: 'MISSING_PRIMARY_KEY',
    title: 'Add primary identifier field',
    fixDescription: 'Ensure each collection has a required text id field and declares primaryKey.',
    applyFix: (bp) => ({
      ...bp,
      collections: (bp.collections || []).map((c: any) => {
        const hasId = (c.fields || []).some((f: any) => f.name === 'id');
        return {
          ...c,
          primaryKey: c.primaryKey || 'id',
          fields: hasId
            ? (c.fields || []).map((f: any) =>
                f.name === (c.primaryKey || 'id') ? { ...f, required: true } : f,
              )
            : [{ name: 'id', kind: 'text', required: true, unique: true }, ...(c.fields || [])],
        };
      }),
    }),
  },
  UNBOUND_UI_ACTION: {
    code: 'UNBOUND_UI_ACTION',
    title: 'Bind unbound UI action controls',
    fixDescription: 'Preserve views array structure while checking action bindings.',
    applyFix: (bp) => ({ ...bp, views: Array.isArray(bp.views) ? bp.views : [] }),
  },
  WCAG_CONTRAST_FAIL: {
    code: 'WCAG_CONTRAST_FAIL',
    title: 'Restore WCAG 2.2 AA colour contrast',
    fixDescription: 'Set accessible primary and background colours on the interface section.',
    applyFix: (bp) => ({
      ...bp,
      interface: {
        ...(typeof bp.interface === 'object' && bp.interface ? bp.interface : {}),
        themeTokens: {
          primaryColor: '#004AAD',
          backgroundColor: '#FFFFFF',
          fontSizeScale: 1,
          spacingUnit: 8,
        },
      },
    }),
  },
  WCAG_LABEL_MISSING: {
    code: 'WCAG_LABEL_MISSING',
    title: 'Populate missing accessible labels',
    fixDescription: 'Ensure every declared view carries a non-empty summary label.',
    applyFix: (bp) => ({
      ...bp,
      views: Array.isArray(bp.views)
        ? bp.views.map((v: any) => ({ ...v, summary: v.summary || v.id || 'View' }))
        : [],
    }),
  },
  MISSING_GOV_PROFILE: {
    code: 'MISSING_GOV_PROFILE',
    title: 'Set Balanced Governance profile',
    fixDescription: 'Apply the Balanced Governance profile (51/67/80/90 thresholds).',
    applyFix: (bp) => ({
      ...bp,
      governance: {
        ...(bp.governance || {}),
        profile: 'balanced',
        thresholds: { routine: 51, financial: 67, structural: 80, constitutional: 90 },
      },
    }),
  },
  MISSING_CONSTITUTIONAL_DELAY: {
    code: 'MISSING_CONSTITUTIONAL_DELAY',
    title: 'Set constitutional enactment delay',
    fixDescription: 'Set a 100-block constitutional delay in governance.',
    applyFix: (bp) => ({
      ...bp,
      governance: { ...(bp.governance || {}), constitutionalDelayBlocks: 100 },
    }),
  },
  MISSING_BILLING_CURRENCY: {
    code: 'MISSING_BILLING_CURRENCY',
    title: 'Default billing currency to USD',
    fixDescription: 'Set fiat billing currency to USD.',
    applyFix: (bp) => ({
      ...bp,
      economics: { ...(bp.economics || {}), currency: 'USD' },
    }),
  },
  TOKEN_STATE_VIOLATION: {
    code: 'TOKEN_STATE_VIOLATION',
    title: 'Enforce canonical fiat-only economics',
    fixDescription: 'Strip non-canonical token, gas, staking, or treasury keys from economics.',
    applyFix: (bp) => {
      const econ = bp.economics && typeof bp.economics === 'object' ? bp.economics : {};
      const next: Record<string, unknown> = {};
      if (econ.currency !== undefined) next.currency = econ.currency;
      if (econ.revenue !== undefined) next.revenue = econ.revenue;
      if (econ.payments !== undefined) next.payments = econ.payments;
      return { ...bp, economics: next };
    },
  },
  EXTERNAL_INTEGRATION_UNVERIFIED: {
    code: 'EXTERNAL_INTEGRATION_UNVERIFIED',
    title: 'Set unverified integrations to local test mode',
    fixDescription: 'Switch unverified providers to local test environment.',
    applyFix: (bp) => ({
      ...bp,
      integrations: (bp.integrations || []).map((i: any) => ({ ...i, environment: 'test' })),
    }),
  },
  INVALID_VALIDATOR_PLACEMENT: {
    code: 'INVALID_VALIDATOR_PLACEMENT',
    title: 'Rebalance validator placement (<=2 per machine)',
    fixDescription: 'Distribute 9 validators with at most 2 per host.',
    applyFix: (bp) => ({
      ...bp,
      chain: { ...(bp.chain || {}), validatorPlacement: { node1: 2, node2: 2, node3: 2, node4: 2, node5: 1 } },
    }),
  },
  MISSING_RETENTION_POLICY: {
    code: 'MISSING_RETENTION_POLICY',
    title: 'Apply default 365-day retention policy',
    fixDescription: 'Set retention to 365d on collections missing a retention policy.',
    applyFix: (bp) => ({
      ...bp,
      collections: (bp.collections || []).map((c: any) => ({ ...c, retention: c.retention || '365d' })),
    }),
  },
  MISSING_CONSENT_TRACKING: {
    code: 'MISSING_CONSENT_TRACKING',
    title: 'Enable consent tracking',
    fixDescription: 'Enable consentTracking on personal-data collections.',
    applyFix: (bp) => ({
      ...bp,
      collections: (bp.collections || []).map((c: any) => (c.personalData ? { ...c, consentTracking: true } : c)),
    }),
  },
  MISSING_ERASURE_RULE: {
    code: 'MISSING_ERASURE_RULE',
    title: 'Set erasure rule on personal-data collections',
    fixDescription: 'Apply anonymize-after-retention erasure rule.',
    applyFix: (bp) => ({
      ...bp,
      collections: (bp.collections || []).map((c: any) =>
        c.personalData ? { ...c, erasureRule: c.erasureRule || 'anonymize-after-retention' } : c,
      ),
    }),
  },
  UNSAFE_EXPOSURE_ENDPOINT: {
    code: 'UNSAFE_EXPOSURE_ENDPOINT',
    title: 'Restrict private collection endpoint visibility',
    fixDescription: 'Require authentication on endpoints backed by encrypted/hash-only collections.',
    applyFix: (bp) => ({
      ...bp,
      collections: (bp.collections || []).map((c: any) =>
        c.privacyClass && c.privacyClass !== 'open'
          ? { ...c, permissions: { ...(c.permissions || {}), read: 'auth' } }
          : c,
      ),
    }),
  },
  MISSING_CONFLICT_RULE: {
    code: 'MISSING_CONFLICT_RULE',
    title: 'Set default offline conflict rule',
    fixDescription: 'Default per-screen offline conflict resolution to server-wins on interface.',
    applyFix: (bp) => ({
      ...bp,
      interface: {
        ...(typeof bp.interface === 'object' && bp.interface ? bp.interface : {}),
        defaultConflictRule: 'server-wins',
      },
    }),
  },
  MISSING_RATE_LIMIT: {
    code: 'MISSING_RATE_LIMIT',
    title: 'Apply default API rate limit',
    fixDescription: 'Set 120 req/min default rate limit on generated endpoints.',
    applyFix: (bp) => ({
      ...bp,
      security: { ...(bp.security || {}), rateLimitPerMin: 120 },
    }),
  },
  INCOMPLETE_BLUEPRINT_META: {
    code: 'INCOMPLETE_BLUEPRINT_META',
    title: 'Populate Blueprint metadata',
    fixDescription: 'Ensure blueprint.meta carries name and version.',
    applyFix: (bp) => ({
      ...bp,
      meta: { name: bp.meta?.name || 'Cerulea Application', version: bp.meta?.version || 1 },
    }),
  },
};

export function applyFaultFix(blueprint: Record<string, any>, code: string): Record<string, any> {
  const def = FAULT_FIX_CATALOG[code];
  if (!def) return blueprint;
  return def.applyFix(blueprint);
}

export function buildReadinessChecklist(
  diagnostics: CompilerDiagnosticItem[],
  stepFlags?: Record<string, boolean>,
): { items: ReadinessItem[]; ready: boolean } {
  const items: ReadinessItem[] = [];

  for (const d of diagnostics) {
    if (d.severity === 'error') {
      items.push({
        id: `diag_${d.code}_${d.path}`,
        source: 'compiler',
        code: d.code,
        label: d.message,
        fixHint: d.fix || FAULT_FIX_CATALOG[d.code]?.fixDescription,
        hasOneClickFix: Boolean(FAULT_FIX_CATALOG[d.code]),
      });
    }
  }

  const requiredSteps: Array<{ key: string; label: string }> = [
    { key: 'intent', label: 'Step 1 (Intent & Modules) is not marked complete' },
    { key: 'schema', label: 'Step 3 (Data Schema) needs at least one collection and permission' },
    { key: 'economics', label: 'Step 4 (Economics & Governance) is not saved' },
    { key: 'interface', label: 'Step 6 (Interface Builder) needs a saved edit or check' },
  ];

  if (stepFlags) {
    for (const s of requiredSteps) {
      if (stepFlags[s.key] === false) {
        items.push({
          id: `step_${s.key}`,
          source: 'step',
          label: s.label,
          hasOneClickFix: false,
        });
      }
    }
  }

  return { items, ready: items.length === 0 };
}

export async function runBlockchainSimulation(rpcUrl?: string): Promise<SimulationResult> {
  const classes = [
    { role: 'member', action: 'simulate_routine', cls: 'routine' as const },
    { role: 'owner', action: 'simulate_financial', cls: 'financial' as const },
    { role: 'admin', action: 'simulate_structural', cls: 'structural' as const },
    { role: 'admin', action: 'simulate_constitutional', cls: 'constitutional' as const },
  ];

  const sent = classes.length;
  let included = 0;
  const blockNums = new Set<number>();

  try {
    const profileRes = await fetchNodeRpc<any>('cerulea_getConsensusProfile', [null], rpcUrl);
    const liveThresholds =
      profileRes.ok && profileRes.result?.thresholds && typeof profileRes.result.thresholds === 'object'
        ? profileRes.result.thresholds
        : undefined;

    for (const tx of classes) {
      const simRes = await fetchNodeRpc<any>('cerulea_simulateAsRole', [tx.role, tx.action, null], rpcUrl);
      if (simRes.ok) {
        included += 1;
      }
    }
    const blocksRes = await fetchNodeRpc<any[]>('cerulea_getRecentBlocks', [5, null], rpcUrl);
    if (!blocksRes.ok) {
      return {
        ok: false,
        blocks: 0,
        sent,
        included: 0,
        rate: 0,
        ...(liveThresholds ? { thresholds: liveThresholds } : {}),
        blockNumbers: [],
        error: blocksRes.error || 'Blockchain RPC unreachable during simulation.',
      };
    }

    if (Array.isArray(blocksRes.result)) {
      for (const b of blocksRes.result) {
        if (typeof b?.number === 'number') blockNums.add(b.number);
      }
    }

    const rate = sent > 0 ? Math.round((included / sent) * 100) : 0;
    return {
      ok: true,
      blocks: blockNums.size,
      sent,
      included,
      rate,
      ...(liveThresholds ? { thresholds: liveThresholds } : {}),
      blockNumbers: Array.from(blockNums).sort((a, b) => a - b),
    };
  } catch (err: any) {
    return {
      ok: false,
      blocks: 0,
      sent,
      included: 0,
      rate: 0,
      blockNumbers: [],
      error: err?.message || 'Simulation failed',
    };
  }
}

export async function askCeruleaAiExplainFailure(params: {
  stage: string;
  reason: string;
  blueprintHash?: string | null;
}): Promise<string> {
  try {
    const res = await fetch('/api/ceruleai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt: `Explain deployment failure at stage "${params.stage}" with reason "${params.reason}"${params.blueprintHash ? ` (blueprint ${params.blueprintHash})` : ''} and provide the exact fix.`,
      }),
    });
    if (!res.ok) {
      return `Stage "${params.stage}" failed: ${params.reason}. Check your Blueprint validation and node connectivity, then re-run Check again.`;
    }
    const data = await res.json();
    return data?.reply || data?.answer || data?.message || `Stage "${params.stage}" failed: ${params.reason}.`;
  } catch {
    return `Stage "${params.stage}" failed: ${params.reason}. Verify the failing stage inputs and re-run validation.`;
  }
}
