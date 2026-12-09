import { canonicalHash } from '../security/crypto.js';

export type TransactionClass = 'routine' | 'financial' | 'structural' | 'constitutional';

export interface CompilerDiagnostic {
  stage: number;
  path: string;
  severity: 'error' | 'warning';
  code: string;
  message: string;
  fix: string;
}

export interface AccessManifestEntry {
  action: string;
  reads: Array<{ collection: string; span: 'exact' | 'prefix' | 'full' }>;
  writes: Array<{ collection: string; span: 'exact' | 'prefix' | 'full' }>;
  transactionClass: TransactionClass;
}

export interface CompileResult {
  ok: boolean;
  blueprintHash: string;
  diagnostics: CompilerDiagnostic[];
  accessManifests: AccessManifestEntry[];
  classTable: Record<TransactionClass, { thresholdPercent: number; delayBlocks: number }>;
  genesisState: {
    schemaCount: number;
    identityCount: number;
    permissionCount: number;
    validatorCount: number;
  };
  surfaceDescription: {
    openapi: '3.1.0';
    endpoints: Array<{ method: string; path: string; summary: string }>;
  };
  deploymentManifest: {
    summary: {
      collections: number;
      actions: number;
      workflows: number;
      rules: number;
      roles: number;
      views: number;
      integrations: number;
    };
    groups: {
      data: unknown[];
      actions: AccessManifestEntry[];
      workflows: unknown[];
      rules: unknown[];
      permissions: unknown[];
      interfaces: unknown[];
      integration: unknown[];
      chain: Record<string, unknown>;
      infrastructure: Record<string, unknown>;
      security: Record<string, unknown>;
      modules: unknown[];
      cost: Record<string, unknown>;
    };
  };
}

const CLASS_THRESHOLDS: Record<TransactionClass, { thresholdPercent: number; delayBlocks: number }> = {
  routine: { thresholdPercent: 51, delayBlocks: 0 },
  financial: { thresholdPercent: 67, delayBlocks: 0 },
  structural: { thresholdPercent: 80, delayBlocks: 0 },
  constitutional: { thresholdPercent: 90, delayBlocks: 100 },
};

/**
 * Pure 7-stage Blueprint compiler (API-028..036).
 */
export function compileBlueprint(rawBlueprint: unknown): CompileResult {
  const bp = (rawBlueprint && typeof rawBlueprint === 'object' ? rawBlueprint : {}) as Record<string, unknown>;
  const diagnostics: CompilerDiagnostic[] = [];

  const collections = Array.isArray(bp.collections) ? bp.collections : [];
  const identities = Array.isArray(bp.identities) ? bp.identities : [];
  const permissions = Array.isArray(bp.permissions) ? bp.permissions : [];
  const rules = Array.isArray(bp.rules) ? bp.rules : [];
  const actions = Array.isArray(bp.actions) ? bp.actions : [];
  const workflows = Array.isArray(bp.workflows) ? bp.workflows : [];
  const views = Array.isArray(bp.views) ? bp.views : [];
  const integrations = Array.isArray(bp.integrations) ? bp.integrations : [];
  const modules = Array.isArray(bp.modules) ? bp.modules : [];
  const governance = (bp.governance && typeof bp.governance === 'object' ? bp.governance : {}) as Record<string, unknown>;

  // Stage 1: Validate types, references, DPDP personal data rules, workflow reachability
  const collectionNames = new Set(
    collections.map((c) => String((c as Record<string, unknown>)?.name ?? '')).filter(Boolean)
  );
  const roleNames = new Set(
    identities.map((r) => String((r as Record<string, unknown>)?.name ?? r ?? '')).filter(Boolean)
  );

  for (let i = 0; i < collections.length; i++) {
    const col = collections[i] as Record<string, unknown>;
    if (col?.personalData && (!col.purpose || !col.retention || !col.consentTracking || (!col.erasureRule && !col.erasure_rule))) {
      diagnostics.push({
        stage: 1,
        path: `collections[${i}]`,
        severity: 'error',
        code: 'DPDP_METADATA_INCOMPLETE',
        message: `Collection "${String(col.name ?? i)}" holds personal data without purpose, retention, consent tracking, and erasureRule.`,
        fix: 'Add purpose, retention period, consentTracking, and erasureRule fields to the collection.',
      });
    }
  }

  for (let i = 0; i < permissions.length; i++) {
    const perm = permissions[i] as Record<string, unknown>;
    if (perm?.role && roleNames.size > 0 && !roleNames.has(String(perm.role))) {
      diagnostics.push({
        stage: 1,
        path: `permissions[${i}].role`,
        severity: 'error',
        code: 'UNKNOWN_PERMISSION_ROLE',
        message: `Permission references unknown role "${String(perm.role)}".`,
        fix: 'Add the role to the Identities section or pick an existing role.',
      });
    }
    if (perm?.collection && collectionNames.size > 0 && !collectionNames.has(String(perm.collection))) {
      diagnostics.push({
        stage: 1,
        path: `permissions[${i}].collection`,
        severity: 'error',
        code: 'UNKNOWN_PERMISSION_COLLECTION',
        message: `Permission references unknown collection "${String(perm.collection)}".`,
        fix: 'Select an existing collection from the Collections section.',
      });
    }
  }

  // Stage 1b: Rules must carry plainSentence (BLP-009)
  for (let i = 0; i < rules.length; i++) {
    const rule = rules[i] as Record<string, unknown>;
    if (!rule?.plainSentence || !String(rule.plainSentence).trim()) {
      diagnostics.push({
        stage: 1,
        path: `rules[${i}].plainSentence`,
        severity: 'error',
        code: 'RULE_MISSING_PLAIN_SENTENCE',
        message: `Rule "${String(rule?.name ?? i)}" is missing its plain-language sentence.`,
        fix: 'Write a plain sentence explaining what the rule enforces.',
      });
    }
  }

  // Stage 1c: Workflow reachability & dead-end check (BLP-011)
  for (let i = 0; i < workflows.length; i++) {
    const wf = workflows[i] as Record<string, unknown>;
    const states = Array.isArray(wf?.states) ? wf.states.map(String) : [];
    const transitions = Array.isArray(wf?.transitions) ? (wf.transitions as Array<Record<string, unknown>>) : [];
    if (states.length > 1 && transitions.length > 0) {
      const initial = String(wf.initialState ?? states[0]);
      const reachable = new Set<string>([initial]);
      let changed = true;
      while (changed) {
        changed = false;
        for (const tr of transitions) {
          if (reachable.has(String(tr.from ?? '')) && tr.to && !reachable.has(String(tr.to))) {
            reachable.add(String(tr.to));
            changed = true;
          }
        }
      }
      for (const st of states) {
        if (!reachable.has(st)) {
          diagnostics.push({
            stage: 1,
            path: `workflows[${i}].states`,
            severity: 'error',
            code: 'WORKFLOW_UNREACHABLE_STATE',
            message: `Workflow "${String(wf?.name ?? i)}" has unreachable state "${st}".`,
            fix: `Add a transition into "${st}" or remove the unused state.`,
          });
        }
      }
      const terminalSet = new Set(Array.isArray(wf?.terminalStates) ? wf.terminalStates.map(String) : []);
      const hasOutgoing = new Set(transitions.map((tr) => String(tr.from ?? '')));
      if (terminalSet.size > 0) {
        for (const st of states) {
          if (!terminalSet.has(st) && !hasOutgoing.has(st)) {
            diagnostics.push({
              stage: 1,
              path: `workflows[${i}].states`,
              severity: 'error',
              code: 'WORKFLOW_DEAD_END_STATE',
              message: `Workflow "${String(wf?.name ?? i)}" has dead-end state "${st}".`,
              fix: `Add an outgoing transition from "${st}" or mark it in terminalStates.`,
            });
          }
        }
      }
    }
  }

  // Stage 1c2: Composed block cycle detection (BLP-018)
  const composedBlocks = Array.isArray(bp.composedBlocks) ? (bp.composedBlocks as Array<Record<string, unknown>>) : [];
  if (composedBlocks.length > 0) {
    const graph = new Map<string, string[]>();
    for (const blk of composedBlocks) {
      if (blk?.id) graph.set(String(blk.id), Array.isArray(blk.uses) ? blk.uses.map(String) : []);
    }
    const visiting = new Set<string>();
    const visited = new Set<string>();
    const dfs = (id: string): boolean => {
      if (visiting.has(id)) return true;
      if (visited.has(id)) return false;
      visiting.add(id);
      for (const dep of graph.get(id) ?? []) {
        if (dfs(dep)) return true;
      }
      visiting.delete(id);
      visited.add(id);
      return false;
    };
    for (const id of graph.keys()) {
      if (dfs(id)) {
        diagnostics.push({
          stage: 1,
          path: 'composedBlocks',
          severity: 'error',
          code: 'COMPOSED_BLOCK_CYCLE',
          message: `Composed block "${id}" contains a composition cycle.`,
          fix: 'Remove the cyclic reference between composed blocks.',
        });
        break;
      }
    }
  }

  // Stage 1c3: Government multi-organisation agreement check (BLP-015)
  if ((governance.division === 'government' || governance.government === true) && (!Array.isArray(governance.organisations) || governance.organisations.length === 0)) {
    diagnostics.push({
      stage: 1,
      path: 'governance.organisations',
      severity: 'error',
      code: 'GOVERNMENT_ORGS_REQUIRED',
      message: 'Government deployment must name every organisation required for structural changes.',
      fix: 'Add at least one organisation to governance.organisations.',
    });
  }

  // Stage 1d: No-token & no-float checks (BLP-005, BLP-016, STU-075)
  const economics = (bp.economics && typeof bp.economics === 'object' ? bp.economics : null) as Record<string, unknown> | null;
  if (economics && (economics.tokenSymbol || economics.gasPrice || economics.staking)) {
    diagnostics.push({
      stage: 1,
      path: 'economics',
      severity: 'error',
      code: 'FORBIDDEN_TOKEN_ECONOMICS',
      message: 'Economics section cannot declare tokens, gas, or staking.',
      fix: 'Configure fiat revenue and billing fields only.',
    });
  }

const SPAN_RANK: Record<'exact' | 'prefix' | 'full', number> = {
  exact: 1,
  prefix: 2,
  full: 3,
};

function mergeAccessEntries(
  entries: Array<{ collection: string; span: 'exact' | 'prefix' | 'full' }>,
): Array<{ collection: string; span: 'exact' | 'prefix' | 'full' }> {
  const byCol = new Map<string, 'exact' | 'prefix' | 'full'>();
  for (const e of entries) {
    if (!e.collection) continue;
    const prev = byCol.get(e.collection);
    if (!prev || SPAN_RANK[e.span] > SPAN_RANK[prev]) {
      byCol.set(e.collection, e.span);
    }
  }
  return Array.from(byCol.entries()).map(([collection, span]) => ({ collection, span }));
}

function inferSpanFromExpr(raw: Record<string, unknown>): 'exact' | 'prefix' | 'full' {
  if (raw.span === 'exact' || raw.span === 'prefix' || raw.span === 'full') return raw.span;
  const kind = String(raw.kind ?? raw.op ?? '').toLowerCase();
  if (kind === 'scan' || kind === 'fold' || kind === 'clear' || raw.full === true) return 'full';
  if (kind === 'prefix_scan' || kind === 'prefix' || raw.prefix !== undefined) return 'prefix';
  const expr = String(raw.keyExpr ?? raw.key ?? '');
  if (expr === '*' || expr.includes('all(')) return 'full';
  if (expr.endsWith(':*') || expr.startsWith('prefix(') || expr.startsWith('startsWith(')) return 'prefix';
  return 'exact';
}

  // Stage 2 & 3: Derive Access Manifests & Resolve Transaction Classes (AMF-001..003)
  const accessManifests: AccessManifestEntry[] = actions.map((rawAct, idx) => {
    const act = (rawAct && typeof rawAct === 'object' ? rawAct : {}) as Record<string, unknown>;
    const name = String(act.name ?? `action_${idx}`);
    const rawClass = act.transactionClass !== undefined ? String(act.transactionClass) : 'routine';
    if (act.transactionClass !== undefined && !(rawClass in CLASS_THRESHOLDS)) {
      diagnostics.push({
        stage: 3,
        path: `actions[${idx}].transactionClass`,
        severity: 'error',
        code: 'INVALID_TRANSACTION_CLASS',
        message: `Action "${name}" declares invalid transactionClass "${rawClass}".`,
        fix: 'Set transactionClass to routine, financial, structural, or constitutional.',
      });
    }
    const transactionClass: TransactionClass =
      rawClass in CLASS_THRESHOLDS ? (rawClass as TransactionClass) : 'routine';

    const declaredParams = new Set(
      (Array.isArray(act.params) ? act.params : [])
        .map((p) => (typeof p === 'string' ? p : String((p as Record<string, unknown>)?.name ?? '')))
        .filter(Boolean),
    );

    const rawReads: Array<{ collection: string; span: 'exact' | 'prefix' | 'full' }> = [];
    const rawWrites: Array<{ collection: string; span: 'exact' | 'prefix' | 'full' }> = [];

    const validateKeyExpr = (expr: unknown, exprPath: string) => {
      if (typeof expr !== 'string') return;
      const m = expr.match(/^param:([a-zA-Z0-9_]+)$/);
      if (m && declaredParams.size > 0 && !declaredParams.has(m[1])) {
        diagnostics.push({
          stage: 2,
          path: exprPath,
          severity: 'error',
          code: 'AMF_DERIVATION_FAULT',
          message: `Action "${name}" references undeclared parameter "${m[1]}" in key expression.`,
          fix: `Add "${m[1]}" to actions[${idx}].params or reference an existing parameter.`,
        });
      }
    };

    if (Array.isArray(act.reads)) {
      act.reads.forEach((r, rIdx) => {
        if (typeof r === 'string') {
          rawReads.push({ collection: r, span: 'exact' });
        } else if (r && typeof r === 'object') {
          const obj = r as Record<string, unknown>;
          const col = String(obj.collection ?? '');
          if (!col) {
            diagnostics.push({
              stage: 2,
              path: `actions[${idx}].reads[${rIdx}]`,
              severity: 'error',
              code: 'AMF_DERIVATION_FAULT',
              message: `Action "${name}" has a read entry without a collection name.`,
              fix: 'Specify the target collection on the read entry.',
            });
          }
          validateKeyExpr(obj.keyExpr ?? obj.key, `actions[${idx}].reads[${rIdx}].keyExpr`);
          rawReads.push({ collection: col, span: inferSpanFromExpr(obj) });
        }
      });
    }

    if (Array.isArray(act.writes)) {
      act.writes.forEach((w, wIdx) => {
        if (typeof w === 'string') {
          rawWrites.push({ collection: w, span: 'exact' });
        } else if (w && typeof w === 'object') {
          const obj = w as Record<string, unknown>;
          const col = String(obj.collection ?? '');
          if (!col) {
            diagnostics.push({
              stage: 2,
              path: `actions[${idx}].writes[${wIdx}]`,
              severity: 'error',
              code: 'AMF_DERIVATION_FAULT',
              message: `Action "${name}" has a write entry without a collection name.`,
              fix: 'Specify the target collection on the write entry.',
            });
          }
          validateKeyExpr(obj.keyExpr ?? obj.key, `actions[${idx}].writes[${wIdx}].keyExpr`);
          rawWrites.push({ collection: col, span: inferSpanFromExpr(obj) });
        }
      });
    }

    // AST / effect-level span inference (AMF-002, AMF-003)
    if (Array.isArray(act.effects)) {
      act.effects.forEach((eff, eIdx) => {
        if (!eff || typeof eff !== 'object') return;
        const obj = eff as Record<string, unknown>;
        const col = String(obj.collection ?? '');
        const kind = String(obj.kind ?? obj.op ?? '').toLowerCase();
        if (!col) {
          diagnostics.push({
            stage: 2,
            path: `actions[${idx}].effects[${eIdx}]`,
            severity: 'error',
            code: 'AMF_DERIVATION_FAULT',
            message: `Effect in action "${name}" does not target a collection.`,
            fix: 'Set collection on every state effect.',
          });
          return;
        }
        if (collectionNames.size > 0 && !collectionNames.has(col)) {
          diagnostics.push({
            stage: 2,
            path: `actions[${idx}].effects[${eIdx}].collection`,
            severity: 'error',
            code: 'AMF_DERIVATION_FAULT',
            message: `Effect in action "${name}" references unknown collection "${col}".`,
            fix: 'Add the collection to the Collections section or fix the collection name.',
          });
        }
        validateKeyExpr(obj.keyExpr ?? obj.key, `actions[${idx}].effects[${eIdx}].keyExpr`);
        const span = inferSpanFromExpr(obj);
        if (kind === 'read' || kind === 'get' || kind === 'scan' || kind === 'prefix_scan' || kind === 'fold') {
          rawReads.push({ collection: col, span });
        } else {
          rawWrites.push({ collection: col, span });
        }
      });
    }

    const reads = mergeAccessEntries(rawReads);
    const writes = mergeAccessEntries(rawWrites);

    if (act.unboundedLoop) {
      diagnostics.push({
        stage: 2,
        path: `actions[${idx}]`,
        severity: 'error',
        code: 'UNBOUNDED_LOOP_BLOCKED',
        message: `Action "${name}" contains an unbounded loop.`,
        fix: 'Replace the loop with a bounded fold primitive over a collection or fixed list.',
      });
    }

    return { action: name, reads, writes, transactionClass };
  });

  // Stage 4: Genesis state summary
  const validatorCount = Number(governance.validatorCount ?? 3);
  const genesisState = {
    schemaCount: collections.length,
    identityCount: identities.length,
    permissionCount: permissions.length,
    validatorCount: Number.isFinite(validatorCount) && validatorCount > 0 ? validatorCount : 3,
  };

  // Stage 5: Generated surface OpenAPI description
  const endpoints: Array<{ method: string; path: string; summary: string }> = [
    ...collections.map((c) => {
      const cname = String((c as Record<string, unknown>)?.name ?? 'records');
      return {
        method: 'GET',
        path: `/api/v1/deployments/{deploymentId}/records?collection=${encodeURIComponent(cname)}`,
        summary: `Query records in ${cname}`,
      };
    }),
    ...accessManifests.map((m) => ({
      method: 'POST',
      path: `/api/v1/deployments/{deploymentId}/actions/${encodeURIComponent(m.action)}`,
      summary: `Execute ${m.action} (${m.transactionClass})`,
    })),
  ];

  const blueprintHash = canonicalHash(bp);
  const hasErrors = diagnostics.some((d) => d.severity === 'error');

  // Stage 6 & 7: Deployment Manifest & Diagnostics
  return {
    ok: !hasErrors,
    blueprintHash,
    diagnostics,
    accessManifests,
    classTable: CLASS_THRESHOLDS,
    genesisState,
    surfaceDescription: {
      openapi: '3.1.0',
      endpoints,
    },
    deploymentManifest: {
      summary: {
        collections: collections.length,
        actions: accessManifests.length,
        workflows: workflows.length,
        rules: rules.length,
        roles: identities.length,
        views: views.length,
        integrations: integrations.length,
      },
      groups: {
        data: collections,
        actions: accessManifests,
        workflows,
        rules,
        permissions,
        interfaces: views,
        integration: integrations,
        chain: {
          classTable: CLASS_THRESHOLDS,
          validatorCount: genesisState.validatorCount,
          governance,
        },
        infrastructure: {
          target: 'local',
          nodeCount: genesisState.validatorCount,
        },
        security: {
          privacyClasses: collections.map((c) => ({
            collection: (c as Record<string, unknown>)?.name,
            privacyClass: (c as Record<string, unknown>)?.privacyClass ?? 'open',
          })),
        },
        modules,
        cost: {
          note: 'Calculated from workspace tier and add-ons.',
        },
      },
    },
  };
}
