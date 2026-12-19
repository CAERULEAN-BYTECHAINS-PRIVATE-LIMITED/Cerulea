import { getTierRecoveryTargets } from '../drivers/payments.js';
import { blueprintContentAddress } from '../security/crypto.js';

export type TransactionClass = 'routine' | 'financial' | 'structural' | 'constitutional';
export type SubstrateTarget = 'native' | 'wasm' | 'evm';

export interface SubstrateSelection {
  target?: SubstrateTarget;
  modules?: Record<string, SubstrateTarget>;
}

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
  return Array.from(byCol.entries())
    .map(([collection, span]) => ({ collection, span }))
    .sort((a, b) => a.collection.localeCompare(b.collection));
}

const KNOWN_EFFECT_KINDS = new Set([
  'read', 'get', 'scan', 'prefix_scan', 'prefix', 'fold',
  'insert', 'write', 'update', 'delete', 'clear', 'emit', 'transition',
  'run_block', 'runblock',
]);

function extractSelectorExpr(raw: Record<string, unknown>): { expr: unknown; field: string } | null {
  if (raw.keySelector !== undefined) return { expr: raw.keySelector, field: 'keySelector' };
  if (raw.keyExpr !== undefined) return { expr: raw.keyExpr, field: 'keyExpr' };
  if (raw.key !== undefined) return { expr: raw.key, field: 'key' };
  return null;
}

function inferSpanFromExpr(raw: Record<string, unknown>): 'exact' | 'prefix' | 'full' {
  if (raw.span === 'exact' || raw.span === 'prefix' || raw.span === 'full') return raw.span;
  const kind = String(raw.kind ?? raw.op ?? '').toLowerCase();
  if (kind === 'scan' || kind === 'fold' || kind === 'clear' || raw.full === true) return 'full';
  if (kind === 'prefix_scan' || kind === 'prefix' || raw.prefix !== undefined) return 'prefix';
  const sel = extractSelectorExpr(raw)?.expr;
  if (sel && typeof sel === 'object') {
    const selector = sel as Record<string, unknown>;
    if ('Full' in selector) return 'full';
    if ('Prefix' in selector) return 'prefix';
    if ('Exact' in selector) return 'exact';
    const k = String(selector.kind ?? '').toLowerCase();
    if (k === 'full') return 'full';
    if (k === 'prefix') return 'prefix';
    return 'exact';
  }
  const expr = String(sel ?? '');
  if (expr === '*' || expr.includes('all(')) return 'full';
  if (expr.endsWith(':*') || expr.startsWith('prefix(') || expr.startsWith('startsWith(')) return 'prefix';
  return 'exact';
}

/**
 * Pure canonical per-action Access Manifest derivation (AMF-001, AMF-002, AMF-003).
 * Produces one `AccessManifestEntry` per action and records exact-path Stage 2/3 diagnostics.
 */
export function deriveActionManifest(
  rawAct: unknown,
  idx: number,
  collectionNames: Set<string>,
  diagnostics: CompilerDiagnostic[],
  composedBlocksById: Map<string, { index: number; block: Record<string, unknown> }> = new Map(),
): AccessManifestEntry {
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

  const validateKeyExpr = (
    expr: unknown,
    exprPath: string,
    activeParams: Set<string> = declaredParams,
  ) => {
    if (expr && typeof expr === 'object') {
      const sel = expr as Record<string, unknown>;
      if ('Bound' in sel) {
        if (!activeParams.has(String(sel.Bound))) diagnostics.push({
          stage: 2, path: exprPath, severity: 'error', code: 'AMF_DERIVATION_FAULT',
          message: `Action "${name}" references undeclared parameter "${String(sel.Bound)}".`,
          fix: 'Declare the parameter on the action or enclosing block.',
        });
        return;
      }
      if ('Full' in sel) return;
      if ('Exact' in sel || 'Prefix' in sel) {
        validateKeyExpr(sel.Exact ?? sel.Prefix, exprPath, activeParams);
        return;
      }
      if (Object.keys(sel).length === 1 && ['Literal', 'Field', 'Unary', 'Binary', 'If', 'Match', 'Let'].some((variant) => variant in sel)) return;
      const selKind = String(sel.kind ?? '').toLowerCase();
      if (selKind !== 'exact' && selKind !== 'prefix' && selKind !== 'full') {
        diagnostics.push({
          stage: 2,
          path: `${exprPath}.kind`,
          severity: 'error',
          code: 'AMF_DERIVATION_FAULT',
          message: `Action "${name}" has invalid KeySelector kind "${String(sel.kind ?? '')}".`,
          fix: 'Use Exact, Prefix, or Full.',
        });
        return;
      }
      if (selKind !== 'full') {
        const inner = sel.expr ?? sel.value ?? sel.param;
        if (inner === undefined) {
          diagnostics.push({
            stage: 2,
            path: exprPath,
            severity: 'error',
            code: 'AMF_DERIVATION_FAULT',
            message: `Action "${name}" ${selKind} selector is missing its key expression.`,
            fix: 'Provide expr, value, or param on the KeySelector.',
          });
        } else {
          validateKeyExpr(inner, `${exprPath}.expr`, activeParams);
        }
      }
      return;
    }
    if (typeof expr !== 'string') {
      diagnostics.push({
        stage: 2,
        path: exprPath,
        severity: 'error',
        code: 'AMF_DERIVATION_FAULT',
        message: `Action "${name}" has a non-string key expression.`,
        fix: 'Provide a key expression string or KeySelector object.',
      });
      return;
    }
    const trimmed = expr.trim();
    if (!trimmed) {
      diagnostics.push({
        stage: 2,
        path: exprPath,
        severity: 'error',
        code: 'AMF_DERIVATION_FAULT',
        message: `Action "${name}" has an empty key expression.`,
        fix: 'Provide a valid key expression, parameter reference (param:<name>), prefix, or *.',
      });
      return;
    }
    // Check all `param:<name>` references inside expressions (including `prefix(param:x)`, `startsWith(param:x)`, etc.)
    const paramRefs = trimmed.matchAll(/param:([a-zA-Z0-9_]+)/g);
    for (const match of paramRefs) {
      if (!activeParams.has(match[1])) {
        diagnostics.push({
          stage: 2,
          path: exprPath,
          severity: 'error',
          code: 'AMF_DERIVATION_FAULT',
          message: `Action "${name}" references undeclared parameter "${match[1]}" in key expression.`,
          fix: `Add "${match[1]}" to actions[${idx}].params or reference an existing parameter.`,
        });
      }
    }
  };

  const checkCollection = (col: string, colPath: string) => {
    if (collectionNames.size > 0 && !collectionNames.has(col)) {
      diagnostics.push({
        stage: 2,
        path: colPath,
        severity: 'error',
        code: 'AMF_DERIVATION_FAULT',
        message: `Action "${name}" references unknown collection "${col}".`,
        fix: 'Add the collection to the Collections section or fix the collection name.',
      });
    }
  };

  const collectExplicitList = (
    list: unknown,
    field: 'reads' | 'writes',
    target: Array<{ collection: string; span: 'exact' | 'prefix' | 'full' }>,
  ) => {
    if (!Array.isArray(list)) return;
    list.forEach((item, itemIdx) => {
      const basePath = `actions[${idx}].${field}[${itemIdx}]`;
      if (typeof item === 'string') {
        checkCollection(item, basePath);
        target.push({ collection: item, span: 'exact' });
        return;
      }
      if (!item || typeof item !== 'object') {
        diagnostics.push({
          stage: 2,
          path: basePath,
          severity: 'error',
          code: 'AMF_DERIVATION_FAULT',
          message: `Action "${name}" has a malformed ${field.slice(0, -1)} entry.`,
          fix: 'Specify a collection name or { collection, keyExpr } object.',
        });
        return;
      }
      const obj = item as Record<string, unknown>;
      const col = String(obj.collection ?? '');
      if (!col) {
        diagnostics.push({
          stage: 2,
          path: basePath,
          severity: 'error',
          code: 'AMF_DERIVATION_FAULT',
          message: `Action "${name}" has a ${field.slice(0, -1)} entry without a collection name.`,
          fix: `Specify the target collection on the ${field.slice(0, -1)} entry.`,
        });
      } else {
        checkCollection(col, `${basePath}.collection`);
      }
      const exprField = obj.keySelector !== undefined ? 'keySelector' : obj.keyExpr !== undefined ? 'keyExpr' : 'key';
      if (obj[exprField] !== undefined) {
        validateKeyExpr(obj[exprField], `${basePath}.${exprField}`);
      }
      target.push({ collection: col, span: inferSpanFromExpr(obj) });
    });
  };

  collectExplicitList(act.reads, 'reads', rawReads);
  collectExplicitList(act.writes, 'writes', rawWrites);

  const substituteExpr = (val: unknown, subs: Map<string, unknown>): unknown => {
    if (typeof val === 'string') {
      return val.replace(/param:([a-zA-Z0-9_]+)/g, (full, pName) =>
        subs.has(pName) ? String(subs.get(pName)) : full,
      );
    }
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      const copy: Record<string, unknown> = { ...(val as Record<string, unknown>) };
      for (const k of ['expr', 'value', 'param']) {
        if (copy[k] !== undefined) copy[k] = substituteExpr(copy[k], subs);
      }
      return copy;
    }
    return val;
  };

  const collectEffectsList = (
    list: unknown,
    pathPrefix: string,
    depth = 0,
    subs: Map<string, unknown> = new Map(),
    activeParams: Set<string> = declaredParams,
  ) => {
    if (!Array.isArray(list)) return;
    if (depth > 8) {
      diagnostics.push({
        stage: 2,
        path: pathPrefix,
        severity: 'error',
        code: 'AMF_DERIVATION_FAULT',
        message: `Action "${name}" nests composed blocks deeper than 8 levels.`,
        fix: 'Flatten nested run_block references to stay within 8 levels.',
      });
      return;
    }
    list.forEach((eff, eIdx) => {
      const basePath = `${pathPrefix}[${eIdx}]`;
      if (!eff || typeof eff !== 'object') {
        diagnostics.push({
          stage: 2,
          path: basePath,
          severity: 'error',
          code: 'AMF_DERIVATION_FAULT',
          message: `Effect in action "${name}" must be an object.`,
          fix: 'Provide an effect object with kind and collection.',
        });
        return;
      }
      const rawObj = eff as Record<string, unknown>;
      const typedVariant = Object.keys(rawObj).length === 1
        ? ['Insert', 'Update', 'Delete', 'Read', 'Emit', 'Transition', 'RunBlock'].find((variant) => variant in rawObj)
        : undefined;
      const obj: Record<string, unknown> = typedVariant
        ? { ...((rawObj[typedVariant] && typeof rawObj[typedVariant] === 'object') ? rawObj[typedVariant] as Record<string, unknown> : {}), kind: typedVariant.toLowerCase() }
        : { ...rawObj };
      const kind = String(obj.kind ?? obj.op ?? '').toLowerCase();
      if (kind && !KNOWN_EFFECT_KINDS.has(kind)) {
        diagnostics.push({
          stage: 2,
          path: `${basePath}.kind`,
          severity: 'error',
          code: 'AMF_DERIVATION_FAULT',
          message: `Effect in action "${name}" has unknown kind "${kind}".`,
          fix: 'Use a valid Blueprint effect kind (read, insert, update, delete, prefix_scan, scan, fold, transition, emit, run_block).',
        });
        return;
      }

      // Nested composed block traversal with argument substitution & exact nested path (AMF-003)
      if (kind === 'run_block' || kind === 'runblock') {
        const blockId = String(obj.block ?? obj.blockId ?? '');
        const found = composedBlocksById.get(blockId);
        if (!found) {
          diagnostics.push({
            stage: 2,
            path: `${basePath}.block`,
            severity: 'error',
            code: 'AMF_DERIVATION_FAULT',
            message: `Action "${name}" references unknown block "${blockId}".`,
            fix: 'Define the referenced block in composedBlocks.',
          });
          return;
        }
        const nextSubs = new Map(subs);
        const callArgs = obj.arguments ?? obj.args;
        if (callArgs && typeof callArgs === 'object' && !Array.isArray(callArgs)) {
          for (const [k, v] of Object.entries(callArgs as Record<string, unknown>)) {
            nextSubs.set(k, substituteExpr(v, subs));
          }
        } else if (Array.isArray(callArgs)) {
          for (const pair of callArgs) {
            if (Array.isArray(pair) && pair.length >= 2) {
              nextSubs.set(String(pair[0]), substituteExpr(pair[1], subs));
            } else if (pair && typeof pair === 'object') {
              const pObj = pair as Record<string, unknown>;
              if (pObj.name !== undefined) {
                nextSubs.set(String(pObj.name), substituteExpr(pObj.value ?? pObj.expr, subs));
              }
            }
          }
        }
        const blockParams = new Set(activeParams);
        for (const p of Array.isArray(found.block.inputs) ? found.block.inputs : Array.isArray(found.block.params) ? found.block.params : []) {
          const pName = typeof p === 'string' ? p : String((p as Record<string, unknown>)?.name ?? '');
          if (pName && nextSubs.has(pName)) blockParams.add(pName);
        }
        collectEffectsList(
          found.block.effects,
          `composedBlocks[${found.index}].effects`,
          depth + 1,
          nextSubs,
          blockParams,
        );
        return;
      }

      if (kind === 'emit') return;
      for (const f of ['keySelector', 'keyExpr', 'key', 'prefix']) {
        if (obj[f] !== undefined) obj[f] = substituteExpr(obj[f], subs);
      }

      const col = String(obj.collection ?? '');
      if (!col) {
        diagnostics.push({
          stage: 2,
          path: basePath,
          severity: 'error',
          code: 'AMF_DERIVATION_FAULT',
          message: `Effect in action "${name}" does not target a collection.`,
          fix: 'Set collection on every state effect.',
        });
        return;
      }
      checkCollection(col, `${basePath}.collection`);
      const exprField = obj.keySelector !== undefined ? 'keySelector' : obj.keyExpr !== undefined ? 'keyExpr' : 'key';
      if (obj[exprField] !== undefined) {
        validateKeyExpr(obj[exprField], `${basePath}.${exprField}`, activeParams);
      }
      if ((kind === 'prefix_scan' || kind === 'prefix') && obj.prefix !== undefined && !String(obj.prefix).trim()) {
        diagnostics.push({
          stage: 2,
          path: `${basePath}.prefix`,
          severity: 'error',
          code: 'AMF_DERIVATION_FAULT',
          message: `Prefix effect in action "${name}" has an empty prefix.`,
          fix: 'Provide a non-empty prefix string.',
        });
      }
      const span = inferSpanFromExpr(obj);
      if (kind === 'read' || kind === 'get' || kind === 'scan' || kind === 'prefix_scan' || kind === 'fold') {
        rawReads.push({ collection: col, span });
      } else {
        rawWrites.push({ collection: col, span });
      }
      // Also capture fold source reads embedded inside write/emit expressions
      if (obj.foldSource && typeof obj.foldSource === 'object') {
        const fs = obj.foldSource as Record<string, unknown>;
        const fCol = String(fs.collection ?? '');
        if (fCol) {
          checkCollection(fCol, `${basePath}.foldSource.collection`);
          rawReads.push({ collection: fCol, span: inferSpanFromExpr(fs) });
        }
      }
    });
  };

  // AST / effect-level span inference across effects and compensation (AMF-002, AMF-003)
  collectEffectsList(act.effects, `actions[${idx}].effects`);
  collectEffectsList(act.compensation, `actions[${idx}].compensation`);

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

  // API-035: Block privilege escalation paths (e.g. routine/public writes to privileged collections)
  const privilegedTargets = writes.filter((w) =>
    /^(roles|permissions|identities|governance|delegations|admins)$/i.test(w.collection),
  );
  const actionRoles = Array.isArray(act.permittedRoles)
    ? act.permittedRoles.map((r) => String(r).toLowerCase())
    : Array.isArray(act.roles)
      ? act.roles.map((r) => String(r).toLowerCase())
      : [];
  const hasPublicRole = actionRoles.some((r) => r === 'public' || r === 'anonymous' || r === 'guest' || r === '*');
  if (
    act.privilegeEscalation ||
    (privilegedTargets.length > 0 && (transactionClass === 'routine' || hasPublicRole))
  ) {
    diagnostics.push({
      stage: 2,
      path: `actions[${idx}]`,
      severity: 'error',
      code: 'PRIVILEGE_ESCALATION_BLOCKED',
      message: `Action "${name}" introduces a privilege escalation path.`,
      fix: 'Restrict privileged identity, permission, or governance writes to administrative roles under structural or constitutional class.',
    });
  }

  return { action: name, reads, writes, transactionClass };
}

export interface CompileOptions {
  division?: 'dapps' | 'enterprise' | 'govt' | string;
  residency?: string;
  tierId?: string;
}

/**
 * Pure 7-stage Blueprint compiler (API-028..036).
 */
export function compileBlueprint(
  rawBlueprint: unknown,
  substrateOptions?: SubstrateSelection,
  compileOptions?: CompileOptions
): CompileResult {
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
      if (!blk?.id) continue;
      const dependencies = Array.isArray(blk.uses) ? blk.uses.map(String) : [];
      for (const rawEffect of Array.isArray(blk.effects) ? blk.effects : []) {
        if (!rawEffect || typeof rawEffect !== 'object') continue;
        const effect = rawEffect as Record<string, unknown>;
        if (effect.RunBlock && typeof effect.RunBlock === 'object') {
          const call = effect.RunBlock as Record<string, unknown>;
          if (typeof call.block === 'string') dependencies.push(call.block);
        } else if (String(effect.kind ?? effect.op ?? '').toLowerCase().replace('_', '') === 'runblock') {
          if (typeof effect.block === 'string') dependencies.push(effect.block);
        }
      }
      graph.set(String(blk.id), dependencies);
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
      fix: 'Use fiat revenue and billing fields only.',
    });
  }

  // Stage 2 & 3: Derive Access Manifests & Resolve Transaction Classes (AMF-001..003)
  const composedBlocksById = new Map<string, { index: number; block: Record<string, unknown> }>();
  const rawBlocks = Array.isArray(bp.composedBlocks) ? bp.composedBlocks : [];
  for (let bIdx = 0; bIdx < rawBlocks.length; bIdx++) {
    const rawBlock = rawBlocks[bIdx];
    if (rawBlock && typeof rawBlock === 'object') {
      const b = rawBlock as Record<string, unknown>;
      const id = String(b.id ?? b.name ?? '');
      if (id) composedBlocksById.set(id, { index: bIdx, block: b });
    }
  }
  const accessManifests: AccessManifestEntry[] = actions.map((rawAct, idx) =>
    deriveActionManifest(rawAct, idx, collectionNames, diagnostics, composedBlocksById),
  );

  // API-035: Block unguarded state writes when access-control context exists (or explicitly flagged)
  const hasAccessModel = identities.length > 0 || permissions.length > 0;
  for (let idx = 0; idx < actions.length; idx++) {
    const act = (actions[idx] && typeof actions[idx] === 'object' ? actions[idx] : {}) as Record<string, unknown>;
    const manifest = accessManifests[idx];
    if (!manifest || manifest.writes.length === 0) continue;
    const roles = Array.isArray(act.permittedRoles)
      ? act.permittedRoles
      : Array.isArray(act.roles)
        ? act.roles
        : [];
    const preconds = Array.isArray(act.preconditions) ? act.preconditions : [];
    const permCoversAction =
      permissions.some((p) => {
        if (!p || typeof p !== 'object') return false;
        const rec = p as Record<string, unknown>;
        return rec.action === manifest.action || rec.allow === true;
      }) ||
      manifest.writes.every((w) =>
        permissions.some((p) => {
          if (!p || typeof p !== 'object') return false;
          const rec = p as Record<string, unknown>;
          return rec.collection === w.collection && Boolean(rec.role);
        }),
      );
    if (act.unguardedWrite || (hasAccessModel && roles.length === 0 && preconds.length === 0 && !permCoversAction)) {
      diagnostics.push({
        stage: 2,
        path: `actions[${idx}]`,
        severity: 'error',
        code: 'UNGUARDED_STATE_WRITE_BLOCKED',
        message: `Action "${manifest.action}" writes state without any role or precondition guard.`,
        fix: 'Add permitted roles or a precondition guard to the action before deployment.',
      });
    }
  }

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

  const blueprintHash = blueprintContentAddress(bp);
  const hasErrors = diagnostics.some((d) => d.severity === 'error');
  const projectSubstrate: SubstrateTarget =
    substrateOptions?.target === 'wasm' || substrateOptions?.target === 'evm'
      ? substrateOptions.target
      : 'native';
  const moduleSubstrates: Record<string, SubstrateTarget> = {};
  if (substrateOptions?.modules) {
    for (const [modId, target] of Object.entries(substrateOptions.modules)) {
      if (target === 'native' || target === 'wasm' || target === 'evm') {
        moduleSubstrates[modId] = target;
      }
    }
  }
  const resolvedModules = modules.map((m) => {
    const rec = (m && typeof m === 'object' ? m : {}) as Record<string, unknown>;
    const modId = String(rec.id ?? rec.name ?? '');
    return {
      ...rec,
      substrate: (modId && moduleSubstrates[modId]) ? moduleSubstrates[modId] : projectSubstrate,
    };
  });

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
          governance:
            compileOptions?.division === 'govt'
              ? {
                  multiOrganisation: true,
                  ...(typeof governance === 'object' && governance ? governance : {}),
                  classThresholds: { routine: 51, financial: 67, structural: 80, constitutional: 90 },
                }
              : governance,
          substrate: projectSubstrate,
          moduleSubstrates,
        },
        infrastructure: {
          target: 'local',
          substrate: projectSubstrate,
          nodeCount: genesisState.validatorCount,
          recovery: getTierRecoveryTargets(compileOptions?.tierId, compileOptions?.division),
        },
        security: {
          residency: compileOptions?.residency ?? 'local',
          residencyLocked: compileOptions?.division === 'govt',
          ...(compileOptions?.division === 'govt'
            ? {
                retentionDefaults: {
                  standardDays: 3650,
                  grievanceDays: 3650,
                  legalAuditDays: 10950,
                },
              }
            : {}),
          privacyClasses: collections.map((c) => ({
            collection: (c as Record<string, unknown>)?.name,
            privacyClass: (c as Record<string, unknown>)?.privacyClass ?? 'open',
          })),
        },
        modules: resolvedModules,
        cost: {
          note: 'Calculated from workspace tier and add-ons.',
        },
      },
    },
  };
}
