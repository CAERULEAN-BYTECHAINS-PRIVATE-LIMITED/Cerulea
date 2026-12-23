'use client';

import React, { useMemo, useState } from 'react';
import {
  buildFormulaSuggestions,
  checkAndEvaluateFormula,
  type FormulaCollectionDef,
  type FormulaSchemaContext,
} from '@/lib/blueprint-formula';
import { EmptyState, Modal, StatusBadge } from './SharedStates';

export interface RuleInputModel {
  name: string;
  kind: string;
  scale?: number;
  target?: string;
}

export interface LogicRule {
  id: string;
  name: string;
  kind?: 'invariant' | 'precondition';
  collection?: string;
  inputs?: RuleInputModel[];
  plainSentence?: string;
  fix?: string;
  formal?: string;
  when: string;
  then: string;
  why: string;
  transactionClass: 'Routine' | 'Financial' | 'Structural' | 'Constitutional';
}

export interface ActionParamModel {
  name: string;
  kind: string;
  scale?: number;
  target?: string;
}

export interface ActionModel {
  id: string;
  name: string;
  summary: string;
  transactionClass: 'routine' | 'financial' | 'structural' | 'constitutional';
  parameters: ActionParamModel[];
  preconditions: string[];
  effectsJson: string;
  emittedEvents: string[];
  permittedRoles: string[];
}

export interface WorkflowModel {
  id: string;
  name: string;
  collection: string;
  stateField: string;
  initialState: string;
  states: string[];
  terminalStates: string[];
  transitionsJson: string;
  deadlinesJson: string;
}

function keySpanLabel(key: unknown): string {
  if (key === 'Full') return 'full';
  if (key && typeof key === 'object' && !Array.isArray(key)) {
    const obj = key as Record<string, unknown>;
    if ('Exact' in obj) return 'exact';
    if ('Prefix' in obj) return 'prefix';
    if ('Full' in obj) return 'full';
  }
  return 'full';
}

function deriveActionAccessChips(action: ActionModel): { reads: string[]; writes: string[] } {
  const reads = new Set<string>();
  const writes = new Set<string>();
  let effects: unknown[] = [];
  try {
    const parsed = JSON.parse(action.effectsJson || '[]');
    if (Array.isArray(parsed)) effects = parsed;
  } catch {
    return { reads: [], writes: [] };
  }
  for (const eff of effects) {
    if (!eff || typeof eff !== 'object' || Array.isArray(eff)) continue;
    const obj = eff as Record<string, unknown>;
    const readObj = obj.Read as Record<string, unknown> | undefined;
    if (readObj && typeof readObj.collection === 'string') {
      reads.add(`${readObj.collection} (${keySpanLabel(readObj.key)})`);
    }
    for (const writeKind of ['Insert', 'Update', 'Delete', 'Transition'] as const) {
      const wObj = obj[writeKind] as Record<string, unknown> | undefined;
      if (wObj && typeof wObj.collection === 'string') {
        writes.add(`${wObj.collection} (${keySpanLabel(wObj.key)})`);
      }
    }
  }
  return { reads: Array.from(reads), writes: Array.from(writes) };
}

function checkWorkflowHealth(wf: WorkflowModel): { unreachable: string[]; deadEnds: string[] } {
  let transitions: Array<{ from?: string; to?: string }> = [];
  let deadlines: Array<{ from?: string; to?: string }> = [];
  try {
    const t = JSON.parse(wf.transitionsJson || '[]');
    if (Array.isArray(t)) transitions = t;
  } catch { /* ignore */ }
  try {
    const d = JSON.parse(wf.deadlinesJson || '[]');
    if (Array.isArray(d)) deadlines = d;
  } catch { /* ignore */ }

  const edges = [...transitions, ...deadlines];
  const reachable = new Set<string>(wf.initialState ? [wf.initialState] : []);
  let changed = true;
  while (changed) {
    changed = false;
    for (const e of edges) {
      if (e.from && e.to && reachable.has(e.from) && !reachable.has(e.to)) {
        reachable.add(e.to);
        changed = true;
      }
    }
  }
  const unreachable = wf.states.filter((s) => !reachable.has(s));
  const terminal = new Set(wf.terminalStates);
  const deadEnds = wf.states.filter((s) => {
    if (terminal.has(s)) return false;
    return !edges.some((e) => e.from === s && e.to && e.to !== s);
  });
  return { unreachable, deadEnds };
}

export interface EventSubscriberModel {
  targetKind: 'Workflow' | 'View' | 'Integration';
  targetId: string;
  summary: string;
}

export interface EventModel {
  id: string;
  name: string;
  summary: string;
  audit: 'Keep' | 'Expire';
  fields: Array<{ name: string; kind: string }>;
  subscribers: EventSubscriberModel[];
}

export interface ViewModel {
  id: string;
  name: string;
  collection: string;
  summary: string;
  projection: string[];
  filterJson: string;
  sortJson: string;
  aggregateJson: string;
  joinJson: string;
  groupBy: string[];
  limit?: number;
}

export interface ComposedBlockModel {
  id: string;
  summary: string;
  inputs: Array<{ name: string; kind: string; scale?: number; target?: string }>;
  outputs: Array<{ name: string; kind: string; valueJson: string }>;
  effectsJson: string;
}

function detectBlockCycles(blocks: ComposedBlockModel[]): string[] {
  const adj = new Map<string, string[]>();
  for (const b of blocks) {
    const callees: string[] = [];
    try {
      const effs = JSON.parse(b.effectsJson || '[]');
      if (Array.isArray(effs)) {
        for (const e of effs) {
          const target = e?.RunBlock?.block ?? e?.runBlock?.block;
          if (typeof target === 'string' && target.trim()) callees.push(target.trim());
        }
      }
    } catch { /* ignore invalid JSON here */ }
    adj.set(b.id, callees);
  }
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const cycles: string[] = [];
  const stack: string[] = [];
  const dfs = (node: string) => {
    if (visiting.has(node)) {
      const idx = stack.indexOf(node);
      cycles.push([...stack.slice(idx), node].join(' -> '));
      return;
    }
    if (visited.has(node)) return;
    visiting.add(node);
    stack.push(node);
    for (const next of adj.get(node) || []) {
      if (adj.has(next)) dfs(next);
    }
    stack.pop();
    visiting.delete(node);
    visited.add(node);
  };
  for (const b of blocks) dfs(b.id);
  return cycles;
}

export function Step3CLogicWorkflowsScreen({
  collections = [],
  schemaCollections = [],
  rules = [],
  actions = [],
  workflows = [],
  events = [],
  views = [],
  blocks = [],
  onChange,
  onActionsChange,
  onWorkflowsChange,
  onEventsChange,
  onViewsChange,
  onBlocksChange,
  onSwitchSubtab,
  onNext,
  onPrev,
}: {
  collections?: string[];
  schemaCollections?: FormulaCollectionDef[];
  rules?: LogicRule[];
  actions?: ActionModel[];
  workflows?: WorkflowModel[];
  events?: EventModel[];
  views?: ViewModel[];
  blocks?: ComposedBlockModel[];
  onChange: (next: LogicRule[]) => void;
  onActionsChange?: (next: ActionModel[]) => void;
  onWorkflowsChange?: (next: WorkflowModel[]) => void;
  onEventsChange?: (next: EventModel[]) => void;
  onViewsChange?: (next: ViewModel[]) => void;
  onBlocksChange?: (next: ComposedBlockModel[]) => void;
  onSwitchSubtab?: (tab: 'step3a' | 'step3b' | 'step3c') => void;
  onNext?: () => void;
  onPrev?: () => void;
}) {
  const [showModal, setShowModal] = useState(false);
  const [showActionModal, setShowActionModal] = useState(false);
  const [showWorkflowModal, setShowWorkflowModal] = useState(false);
  const [showEventModal, setShowEventModal] = useState(false);
  const [showViewModal, setShowViewModal] = useState(false);
  const [showBlockModal, setShowBlockModal] = useState(false);
  const [blkId, setBlkId] = useState('');
  const [blkSummary, setBlkSummary] = useState('');
  const [blkInputs, setBlkInputs] = useState('');
  const [blkOutputs, setBlkOutputs] = useState('[]');
  const [blkEffects, setBlkEffects] = useState('[]');
  const [blkError, setBlkError] = useState<string | null>(null);
  const [formulaInput, setFormulaInput] = useState('');

  const formulaSchema = useMemo<FormulaSchemaContext>(
    () => ({ collections: schemaCollections, types: [] }),
    [schemaCollections],
  );
  const formulaSuggestions = useMemo(
    () => buildFormulaSuggestions(formulaSchema),
    [formulaSchema],
  );
  const formulaResult = useMemo(
    () => checkAndEvaluateFormula(formulaInput, formulaSchema),
    [formulaInput, formulaSchema],
  );

  const blockCycles = detectBlockCycles(blocks);

  const saveBlock = (e: React.FormEvent) => {
    e.preventDefault();
    setBlkError(null);
    const toSnake = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '');
    const id = toSnake(blkId);
    if (!id || !blkSummary.trim()) {
      setBlkError('Block ID and summary are required.');
      return;
    }
    if (blocks.some((b) => b.id === id)) {
      setBlkError(`A reusable block named "${id}" already exists.`);
      return;
    }
    let parsedOutputs: Array<{ name: string; kind: string; valueJson: string }> = [];
    try {
      const rawOut = JSON.parse(blkOutputs || '[]');
      if (!Array.isArray(rawOut)) throw new Error('Outputs must be a JSON array.');
      parsedOutputs = rawOut.map((o: Record<string, unknown>) => ({
        name: toSnake(String(o?.name || '')),
        kind: String(o?.kind || 'text'),
        valueJson: JSON.stringify(o?.value ?? { Literal: { Bool: true } }),
      })).filter((o) => Boolean(o.name));
      if (!Array.isArray(JSON.parse(blkEffects || '[]'))) throw new Error('Effects must be a JSON array.');
    } catch (err) {
      setBlkError(err instanceof Error ? err.message : 'Invalid JSON in block definition.');
      return;
    }
    const parsedInputs = blkInputs
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean)
      .map((pair) => {
        const [rawName, rawKind] = pair.split(':').map((s) => s.trim());
        return { name: toSnake(rawName), kind: rawKind || 'text' };
      })
      .filter((p) => Boolean(p.name));
    onBlocksChange?.([
      ...blocks,
      {
        id,
        summary: blkSummary.trim(),
        inputs: parsedInputs,
        outputs: parsedOutputs,
        effectsJson: blkEffects.trim() || '[]',
      },
    ]);
    setBlkId('');
    setBlkSummary('');
    setBlkInputs('');
    setBlkOutputs('[]');
    setBlkEffects('[]');
    setShowBlockModal(false);
  };
  const [vwName, setVwName] = useState('');
  const [vwCollection, setVwCollection] = useState('');
  const [vwSummary, setVwSummary] = useState('');
  const [vwProjection, setVwProjection] = useState('');
  const [vwFilter, setVwFilter] = useState('');
  const [vwSort, setVwSort] = useState('[]');
  const [vwAggregate, setVwAggregate] = useState('[]');
  const [vwJoin, setVwJoin] = useState('[]');
  const [vwGroupBy, setVwGroupBy] = useState('');
  const [vwLimit, setVwLimit] = useState('');
  const [vwError, setVwError] = useState<string | null>(null);

  const saveView = (e: React.FormEvent) => {
    e.preventDefault();
    setVwError(null);
    const toSnake = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '');
    const id = toSnake(vwName);
    if (!id || !vwCollection) {
      setVwError('View name and source collection are required.');
      return;
    }
    try {
      if (vwFilter.trim()) {
        const f = JSON.parse(vwFilter);
        if (!f || typeof f !== 'object' || Array.isArray(f) || Object.keys(f).length !== 1) {
          throw new Error('Filter must be a single-key JSON typed expression.');
        }
      }
      if (!Array.isArray(JSON.parse(vwSort || '[]'))) throw new Error('Sort must be a JSON array.');
      if (!Array.isArray(JSON.parse(vwAggregate || '[]'))) throw new Error('Aggregate must be a JSON array.');
      if (!Array.isArray(JSON.parse(vwJoin || '[]'))) throw new Error('Join must be a JSON array.');
    } catch (err) {
      setVwError(err instanceof Error ? err.message : 'Invalid JSON in view query definition.');
      return;
    }
    const parsedLimit = vwLimit.trim() ? Math.floor(Number(vwLimit)) : undefined;
    if (parsedLimit !== undefined && (!Number.isFinite(parsedLimit) || parsedLimit <= 0)) {
      setVwError('Limit must be a positive integer.');
      return;
    }
    onViewsChange?.([
      ...views,
      {
        id: `vw_${Date.now()}`,
        name: id,
        collection: vwCollection,
        summary: vwSummary.trim() || id,
        projection: vwProjection.split(',').map(toSnake).filter(Boolean),
        filterJson: vwFilter.trim(),
        sortJson: vwSort.trim() || '[]',
        aggregateJson: vwAggregate.trim() || '[]',
        joinJson: vwJoin.trim() || '[]',
        groupBy: vwGroupBy.split(',').map(toSnake).filter(Boolean),
        ...(parsedLimit !== undefined ? { limit: parsedLimit } : {}),
      },
    ]);
    setVwName('');
    setVwCollection('');
    setVwSummary('');
    setVwProjection('');
    setVwFilter('');
    setVwSort('[]');
    setVwAggregate('[]');
    setVwJoin('[]');
    setVwGroupBy('');
    setVwLimit('');
    setShowViewModal(false);
  };
  const [evName, setEvName] = useState('');
  const [evSummary, setEvSummary] = useState('');
  const [evAudit, setEvAudit] = useState<'Keep' | 'Expire'>('Keep');
  const [evFields, setEvFields] = useState('');
  const [evSubscribers, setEvSubscribers] = useState('');
  const [evError, setEvError] = useState<string | null>(null);

  const saveEvent = (e: React.FormEvent) => {
    e.preventDefault();
    setEvError(null);
    const toSnake = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '');
    const id = toSnake(evName);
    if (!id || !evSummary.trim()) {
      setEvError('Event name and summary are required.');
      return;
    }
    const fieldsList = evFields
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean)
      .map((pair) => {
        const [fName, fKind] = pair.split(':').map((s) => s.trim());
        return { name: toSnake(fName), kind: fKind || 'text' };
      })
      .filter((f) => Boolean(f.name));
    const subsList: EventSubscriberModel[] = evSubscribers
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean)
      .map((entry) => {
        const [kindRaw, targetRaw] = entry.split(':').map((s) => s.trim());
        const targetKind: EventSubscriberModel['targetKind'] =
          kindRaw === 'View' || kindRaw === 'Integration' ? kindRaw : 'Workflow';
        const targetId = toSnake(targetRaw || kindRaw);
        return { targetKind, targetId, summary: `${targetKind} consumes ${id}` };
      })
      .filter((s) => Boolean(s.targetId));
    onEventsChange?.([
      ...events,
      {
        id: `ev_${Date.now()}`,
        name: id,
        summary: evSummary.trim(),
        audit: evAudit,
        fields: fieldsList,
        subscribers: subsList,
      },
    ]);
    setEvName('');
    setEvSummary('');
    setEvAudit('Keep');
    setEvFields('');
    setEvSubscribers('');
    setShowEventModal(false);
  };
  const [wfName, setWfName] = useState('');
  const [wfCollection, setWfCollection] = useState('');
  const [wfStateField, setWfStateField] = useState('status');
  const [wfStates, setWfStates] = useState('');
  const [wfInitial, setWfInitial] = useState('');
  const [wfTerminal, setWfTerminal] = useState('');
  const [wfTransitions, setWfTransitions] = useState('[]');
  const [wfDeadlines, setWfDeadlines] = useState('[]');
  const [wfError, setWfError] = useState<string | null>(null);

  const saveWorkflow = (e: React.FormEvent) => {
    e.preventDefault();
    setWfError(null);
    const toSnake = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '');
    const id = toSnake(wfName);
    const statesList = wfStates.split(',').map(toSnake).filter(Boolean);
    const initial = toSnake(wfInitial) || statesList[0] || '';
    const terminalList = wfTerminal.split(',').map(toSnake).filter(Boolean);
    if (!id || !wfCollection || !wfStateField.trim() || statesList.length === 0 || !initial) {
      setWfError('Workflow name, collection, state field, states, and initial state are required.');
      return;
    }
    try {
      if (!Array.isArray(JSON.parse(wfTransitions || '[]'))) throw new Error('transitions');
      if (!Array.isArray(JSON.parse(wfDeadlines || '[]'))) throw new Error('deadlines');
    } catch {
      setWfError('Transitions and deadlines must be valid JSON arrays.');
      return;
    }
    onWorkflowsChange?.([
      ...workflows,
      {
        id: `wf_${Date.now()}`,
        name: id,
        collection: wfCollection,
        stateField: toSnake(wfStateField),
        initialState: initial,
        states: statesList,
        terminalStates: terminalList,
        transitionsJson: wfTransitions.trim() || '[]',
        deadlinesJson: wfDeadlines.trim() || '[]',
      },
    ]);
    setWfName('');
    setWfCollection('');
    setWfStateField('status');
    setWfStates('');
    setWfInitial('');
    setWfTerminal('');
    setWfTransitions('[]');
    setWfDeadlines('[]');
    setShowWorkflowModal(false);
  };
  const [actName, setActName] = useState('');
  const [actSummary, setActSummary] = useState('');
  const [actClass, setActClass] = useState<ActionModel['transactionClass']>('routine');
  const [actParams, setActParams] = useState('');
  const [actPreconditions, setActPreconditions] = useState('');
  const [actEffects, setActEffects] = useState('[]');
  const [actEvents, setActEvents] = useState('');
  const [actRoles, setActRoles] = useState('');
  const [actError, setActError] = useState<string | null>(null);

  const saveAction = (e: React.FormEvent) => {
    e.preventDefault();
    setActError(null);
    const toSnake = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '');
    const id = toSnake(actName);
    if (!id || !actSummary.trim()) {
      setActError('Action name and summary are required.');
      return;
    }
    try {
      const parsed = JSON.parse(actEffects || '[]');
      if (!Array.isArray(parsed)) {
        setActError('Effects must be a JSON array.');
        return;
      }
    } catch {
      setActError('Effects must be valid JSON.');
      return;
    }
    const paramsList: ActionParamModel[] = actParams
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean)
      .map((pair) => {
        const [rawName, rawKind] = pair.split(':').map((s) => s.trim());
        return { name: toSnake(rawName), kind: rawKind || 'text' };
      })
      .filter((p) => Boolean(p.name));
    const nextAction: ActionModel = {
      id: `act_${Date.now()}`,
      name: id,
      summary: actSummary.trim(),
      transactionClass: actClass,
      parameters: paramsList,
      preconditions: actPreconditions.split(',').map(toSnake).filter(Boolean),
      effectsJson: actEffects.trim() || '[]',
      emittedEvents: actEvents.split(',').map(toSnake).filter(Boolean),
      permittedRoles: actRoles.split(',').map(toSnake).filter(Boolean),
    };
    onActionsChange?.([...actions, nextAction]);
    setActName('');
    setActSummary('');
    setActParams('');
    setActPreconditions('');
    setActEffects('[]');
    setActEvents('');
    setActRoles('');
    setShowActionModal(false);
  };
  const [name, setName] = useState('');
  const [ruleKind, setRuleKind] = useState<'invariant' | 'precondition'>('invariant');
  const [ruleCollection, setRuleCollection] = useState('');
  const [ruleInputsText, setRuleInputsText] = useState('');
  const [plainSentence, setPlainSentence] = useState('');
  const [fixSentence, setFixSentence] = useState('');
  const [formalExpr, setFormalExpr] = useState('');
  const [when, setWhen] = useState('');
  const [then, setThen] = useState('');
  const [why, setWhy] = useState('');
  const [txClass, setTxClass] = useState<LogicRule['transactionClass']>('Routine');
  const [formError, setFormError] = useState<string | null>(null);

  const saveRule = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const cleanedName = name.trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_');
    if (!cleanedName || !plainSentence.trim() || !fixSentence.trim() || !formalExpr.trim()) {
      setFormError('Rule name, plain sentence, fix sentence, and formal expression JSON are required.');
      return;
    }
    let parsedFormal: Record<string, unknown>;
    try {
      const candidate = JSON.parse(formalExpr);
      if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate) || Object.keys(candidate).length !== 1) {
        setFormError('Formal expression must be a JSON object with exactly one typed expression key.');
        return;
      }
      parsedFormal = candidate as Record<string, unknown>;
    } catch {
      setFormError('Formal expression must be valid JSON.');
      return;
    }
    if (ruleKind === 'invariant' && !ruleCollection) {
      setFormError('Select a target collection for an invariant rule.');
      return;
    }
    const parsedInputs: RuleInputModel[] =
      ruleKind === 'precondition'
        ? ruleInputsText
            .split(',')
            .map((part) => part.trim())
            .filter(Boolean)
            .map((pair) => {
              const [rawName, rawKind] = pair.split(':').map((s) => s.trim());
              return { name: rawName.toLowerCase().replace(/[^a-z0-9_]+/g, '_'), kind: rawKind || 'text' };
            })
            .filter((item) => Boolean(item.name))
        : [];
    const formalText = JSON.stringify(parsedFormal);
    onChange([
      ...rules,
      {
        id: `rule_${Date.now()}`,
        name: cleanedName,
        kind: ruleKind,
        ...(ruleKind === 'invariant' ? { collection: ruleCollection } : { inputs: parsedInputs }),
        plainSentence: plainSentence.trim(),
        fix: fixSentence.trim(),
        formal: formalText,
        when: when.trim() || (ruleKind === 'invariant' ? ruleCollection : 'action_input'),
        then: then.trim() || formalText,
        why: plainSentence.trim(),
        transactionClass: txClass,
      },
    ]);
    setName('');
    setRuleCollection('');
    setRuleInputsText('');
    setPlainSentence('');
    setFixSentence('');
    setFormalExpr('');
    setWhen('');
    setThen('');
    setWhy('');
    setShowModal(false);
  };

  const latest = rules[rules.length - 1] || null;

  return (
    <div className="st-studio-main">
      <section className="st-studio-bar" style={{ paddingBottom: 0 }}>
        <div className="st-studio-bar-row">
          <div>
            <h1 className="st-h2">Step 3: Logic & Workflows</h1>
            <span className="cs-help">52 visual logic blocks - Cycle check active - State-machine deadline guards</span>
          </div>
          <button type="button" className="st-btn-primary" onClick={() => setShowModal(true)}>
            + New When-Then-Why Rule
          </button>
        </div>
        <nav aria-label="Data schema tabs" className="st-step3-tabs">
          <button type="button" className="st-step3-tab" onClick={() => onSwitchSubtab?.('step3a')}>Data Model</button>
          <button type="button" className="st-step3-tab" onClick={() => onSwitchSubtab?.('step3b')}>Access & Roles</button>
          <button type="button" className="st-step3-tab active">Logic</button>
          <button type="button" className="st-step3-tab" onClick={() => onSwitchSubtab?.('step3b')}>API Schema</button>
          <button type="button" className="st-step3-tab active">Workflows</button>
        </nav>
      </section>

      <div className="st-studio-content">
        <section className="st-card" style={{ gap: 14 }}>
          <div className="cs-between">
            <h2 className="st-title-lg">Typed Formula Bar (BLP-019)</h2>
            <span
              className="st-status-pill"
              style={{ background: blockCycles.length > 0 ? '#BA1A1A' : '#145D00', color: '#FFFFFF' }}
            >
              {blockCycles.length > 0 ? `${blockCycles.length} Cycle(s) Detected` : '0 Cycles Detected'}
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <input
              list="cerulea-formula-suggestions"
              className="cs-input font-mono"
              style={{ fontSize: 13 }}
              placeholder="fx: enter a typed declarative expression (e.g. amount > 0 && amount <= limit)"
              value={formulaInput}
              onChange={(e) => setFormulaInput(e.target.value)}
              aria-label="Typed Blueprint Formula Bar"
            />
            <datalist id="cerulea-formula-suggestions">
              {formulaSuggestions.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
            {formulaInput.trim() ? (
              formulaResult.valid ? (
                <div className="cs-row" style={{ gap: 10, flexWrap: 'wrap', fontSize: 12 }}>
                  <StatusBadge label={`type: ${formulaResult.inferredType || 'unknown'}`} tone="success" />
                  {formulaResult.evaluated ? (
                    formulaResult.evaluated.ok ? (
                      <span className="font-mono" style={{ color: 'var(--success-dark)', fontWeight: 600 }}>
                        = {JSON.stringify(formulaResult.evaluated.value)}
                      </span>
                    ) : (
                      <span className="font-mono" style={{ color: '#BA1A1A', fontWeight: 600 }}>
                        Eval error: {formulaResult.evaluated.error}
                      </span>
                    )
                  ) : null}
                </div>
              ) : (
                <div style={{ fontSize: 12, color: '#BA1A1A', fontWeight: 600 }} className="font-mono">
                  {formulaResult.faults.length > 0
                    ? formulaResult.faults.map((f, i) => (
                        <div key={i}>
                          [{f.start}..{f.end}] {f.message}
                        </div>
                      ))
                    : formulaResult.error || 'Formula failed validation.'}
                </div>
              )
            ) : (
              <span className="cs-help">
                Live typed evaluation, autocomplete from {schemaCollections.length} declared collection(s), and inline fault reporting.
              </span>
            )}
          </div>

          <div className="st-grid-3" style={{ gap: 12 }}>
            <div className="st-card-inner">
              <span style={{ fontSize: 11, fontWeight: 600, color: '#004AAD' }}>WHEN Trigger</span>
              <p style={{ fontSize: 12 }}>{latest?.when || '-'}</p>
            </div>
            <div className="st-card-inner">
              <span style={{ fontSize: 11, fontWeight: 600, color: '#735C00' }}>GUARD Class</span>
              <p style={{ fontSize: 12 }}>{latest?.transactionClass || '-'}</p>
            </div>
            <div className="st-card-inner">
              <span style={{ fontSize: 11, fontWeight: 600, color: '#0C4300' }}>THEN Action</span>
              <p style={{ fontSize: 12 }}>{latest?.then || '-'}</p>
            </div>
          </div>
        </section>

        <section className="st-card" style={{ gap: 14 }}>
          <div className="cs-between">
            <h2 className="st-title-lg">Rules ({rules.length})</h2>
          </div>
          {rules.length === 0 ? (
            <EmptyState
              icon="account_tree"
              title="No logic rules defined yet"
              description="Click + New When-Then-Why Rule to add a deterministic transition."
              action={<button type="button" className="st-btn-primary" onClick={() => setShowModal(true)}>Add Rule</button>}
            />
          ) : (
            <div className="cs-table-wrap">
              <table className="cs-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Kind</th>
                    <th>Scope</th>
                    <th>Plain Sentence</th>
                    <th>Formal Expression</th>
                    <th>Fix</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {rules.map((r) => (
                    <tr key={r.id}>
                      <td className="font-mono" style={{ fontWeight: 600 }}>{r.name}</td>
                      <td><StatusBadge label={r.kind || r.transactionClass} tone="primary" /></td>
                      <td className="font-mono">
                        {r.kind === 'invariant'
                          ? r.collection || '-'
                          : r.kind === 'precondition'
                            ? (r.inputs || []).map((i) => `${i.name}:${i.kind}`).join(', ') || '-'
                            : r.when}
                      </td>
                      <td>{r.plainSentence || r.why || '-'}</td>
                      <td className="font-mono" style={{ fontSize: 11 }}>{r.formal || r.then}</td>
                      <td>{r.fix || '-'}</td>
                      <td style={{ textAlign: 'right' }}>
                        <button type="button" className="cs-btn cs-btn-sm" onClick={() => onChange(rules.filter((x) => x.id !== r.id))}>
                          Remove
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <section className="st-card" style={{ gap: 14 }}>
          <div className="cs-between">
            <h2 className="st-title-lg">Actions ({actions.length})</h2>
            <button type="button" className="st-btn-outline" onClick={() => setShowActionModal(true)}>
              + New Action
            </button>
          </div>
          {actions.length === 0 ? (
            <p className="cs-help">Declare typed actions with parameters, preconditions, effect sequence, emitted events, transaction class, and permitted roles (BLP-010).</p>
          ) : (
            <div className="cs-table-wrap">
              <table className="cs-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Class</th>
                    <th>Derived Access (Read-Only)</th>
                    <th>Parameters</th>
                    <th>Preconditions</th>
                    <th>Events</th>
                    <th>Roles</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {actions.map((a) => {
                    const access = deriveActionAccessChips(a);
                    return (
                    <tr key={a.id}>
                      <td className="font-mono" style={{ fontWeight: 600 }}>{a.name}</td>
                      <td><StatusBadge label={a.transactionClass} tone="primary" /></td>
                      <td>
                        {access.reads.length === 0 && access.writes.length === 0 ? (
                          <span className="cs-help">-</span>
                        ) : (
                          <div className="cs-row" style={{ gap: 4, flexWrap: 'wrap' }} aria-label={`Derived reads and writes for ${a.name}`}>
                            {access.reads.map((r) => (
                              <span
                                key={`r-${r}`}
                                className="st-status-pill font-mono"
                                style={{ background: 'var(--surface-container)', color: 'var(--on-surface)', fontSize: 11 }}
                              >
                                Read: {r}
                              </span>
                            ))}
                            {access.writes.map((w) => (
                              <span
                                key={`w-${w}`}
                                className="st-status-pill font-mono"
                                style={{ background: 'var(--primary-fixed)', color: 'var(--on-primary-fixed)', fontSize: 11 }}
                              >
                                Write: {w}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="font-mono">{a.parameters.map((p) => `${p.name}:${p.kind}`).join(', ') || '-'}</td>
                      <td className="font-mono">{a.preconditions.join(', ') || '-'}</td>
                      <td className="font-mono">{a.emittedEvents.join(', ') || '-'}</td>
                      <td className="font-mono">{a.permittedRoles.join(', ') || '-'}</td>
                      <td style={{ textAlign: 'right' }}>
                        <button type="button" className="cs-btn cs-btn-sm" onClick={() => onActionsChange?.(actions.filter((x) => x.id !== a.id))}>
                          Remove
                        </button>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <section className="st-card" style={{ gap: 14 }}>
          <div className="cs-between">
            <h2 className="st-title-lg">Workflows ({workflows.length})</h2>
            <button type="button" className="st-btn-outline" onClick={() => setShowWorkflowModal(true)}>
              + New Workflow
            </button>
          </div>
          {workflows.length === 0 ? (
            <p className="cs-help">Define state-machine workflows with guarded transitions, timers, and deadlines. Unreachable and dead-end states are reported by name (BLP-011).</p>
          ) : (
            <div className="cs-table-wrap">
              <table className="cs-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Collection</th>
                    <th>States</th>
                    <th>Initial / Terminal</th>
                    <th>Health</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {workflows.map((wf) => {
                    const { unreachable, deadEnds } = checkWorkflowHealth(wf);
                    const hasIssue = unreachable.length > 0 || deadEnds.length > 0;
                    return (
                      <tr key={wf.id}>
                        <td className="font-mono" style={{ fontWeight: 600 }}>{wf.name}</td>
                        <td className="font-mono">{wf.collection}.{wf.stateField}</td>
                        <td className="font-mono">{wf.states.join(', ')}</td>
                        <td className="font-mono">{wf.initialState} / {wf.terminalStates.join(', ') || '-'}</td>
                        <td>
                          {hasIssue ? (
                            <span style={{ fontSize: 12, color: '#BA1A1A', fontWeight: 600 }}>
                              {unreachable.length > 0 ? `Unreachable: ${unreachable.join(', ')} ` : ''}
                              {deadEnds.length > 0 ? `Dead-end: ${deadEnds.join(', ')}` : ''}
                            </span>
                          ) : (
                            <StatusBadge label="valid" tone="success" />
                          )}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <button type="button" className="cs-btn cs-btn-sm" onClick={() => onWorkflowsChange?.(workflows.filter((x) => x.id !== wf.id))}>
                            Remove
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <section className="st-card" style={{ gap: 14 }}>
          <div className="cs-between">
            <h2 className="st-title-lg">Events ({events.length})</h2>
            <button type="button" className="st-btn-outline" onClick={() => setShowEventModal(true)}>
              + New Event
            </button>
          </div>
          {events.length === 0 ? (
            <p className="cs-help">Define typed events written to the audit log (Keep/Expire) and consumed by Workflow, View, or Integration subscribers (BLP-012).</p>
          ) : (
            <div className="cs-table-wrap">
              <table className="cs-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Audit</th>
                    <th>Payload Fields</th>
                    <th>Subscribers</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {events.map((ev) => (
                    <tr key={ev.id}>
                      <td className="font-mono" style={{ fontWeight: 600 }}>{ev.name}</td>
                      <td><StatusBadge label={ev.audit} tone={ev.audit === 'Keep' ? 'success' : 'warning'} /></td>
                      <td className="font-mono">{ev.fields.map((f) => `${f.name}:${f.kind}`).join(', ') || '-'}</td>
                      <td className="font-mono">{ev.subscribers.map((s) => `${s.targetKind}:${s.targetId}`).join(', ') || '-'}</td>
                      <td style={{ textAlign: 'right' }}>
                        <button type="button" className="cs-btn cs-btn-sm" onClick={() => onEventsChange?.(events.filter((x) => x.id !== ev.id))}>
                          Remove
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <section className="st-card" style={{ gap: 14 }}>
          <div className="cs-between">
            <h2 className="st-title-lg">Views & Queries ({views.length})</h2>
            <button type="button" className="st-btn-outline" onClick={() => setShowViewModal(true)}>
              + New View
            </button>
          </div>
          {views.length === 0 ? (
            <p className="cs-help">Define declarative typed queries with projection, filter, sort, aggregate, and join (BLP-013).</p>
          ) : (
            <div className="cs-table-wrap">
              <table className="cs-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Collection</th>
                    <th>Projection</th>
                    <th>Filter</th>
                    <th>Limit</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {views.map((vw) => (
                    <tr key={vw.id}>
                      <td className="font-mono" style={{ fontWeight: 600 }}>{vw.name}</td>
                      <td className="font-mono">{vw.collection}</td>
                      <td className="font-mono">{vw.projection.join(', ') || '*'}</td>
                      <td className="font-mono" style={{ fontSize: 11 }}>{vw.filterJson || '-'}</td>
                      <td className="tabular-nums">{vw.limit ?? '-'}</td>
                      <td style={{ textAlign: 'right' }}>
                        <button type="button" className="cs-btn cs-btn-sm" onClick={() => onViewsChange?.(views.filter((x) => x.id !== vw.id))}>
                          Remove
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <section className="st-card" style={{ gap: 14 }}>
          <div className="cs-between">
            <div>
              <h2 className="st-title-lg">Reusable Blocks Palette ({blocks.length})</h2>
              <span className="cs-help">Group subgraphs into named typed blocks. Cycles in nested RunBlock calls are detected and reported (BLP-018).</span>
            </div>
            <div className="cs-row" style={{ gap: 8 }}>
              <StatusBadge
                label={blockCycles.length > 0 ? `${blockCycles.length} Cycle(s)` : '0 Cycles'}
                tone={blockCycles.length > 0 ? 'warning' : 'success'}
              />
              <button type="button" className="st-btn-outline" onClick={() => setShowBlockModal(true)}>
                + New Block
              </button>
            </div>
          </div>
          {blockCycles.length > 0 ? (
            <div style={{ fontSize: 12, color: '#BA1A1A', fontWeight: 600 }}>
              Composition cycle detected: {blockCycles.join(' | ')}
            </div>
          ) : null}
          {blocks.length === 0 ? (
            <p className="cs-help">No reusable blocks defined yet. Click + New Block to add a composable subgraph to the palette.</p>
          ) : (
            <div className="cs-table-wrap">
              <table className="cs-table">
                <thead>
                  <tr>
                    <th>Block ID</th>
                    <th>Typed Inputs</th>
                    <th>Typed Outputs</th>
                    <th>Summary</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {blocks.map((b) => (
                    <tr key={b.id}>
                      <td className="font-mono" style={{ fontWeight: 600 }}>{b.id}</td>
                      <td className="font-mono">{b.inputs.map((i) => `${i.name}:${i.kind}`).join(', ') || '-'}</td>
                      <td className="font-mono">{b.outputs.map((o) => `${o.name}:${o.kind}`).join(', ') || '-'}</td>
                      <td>{b.summary}</td>
                      <td style={{ textAlign: 'right' }}>
                        <button type="button" className="cs-btn cs-btn-sm" onClick={() => onBlocksChange?.(blocks.filter((x) => x.id !== b.id))}>
                          Remove
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      <footer className="st-l1-dock">
        {onPrev ? <button type="button" className="st-btn-outline" onClick={onPrev}>Back</button> : <span />}
        {onNext ? <button type="button" className="st-btn-primary" onClick={onNext}>Next: Economics</button> : null}
      </footer>

      {showModal ? (
        <Modal title="New Blueprint Rule (BLP-009)" onClose={() => setShowModal(false)}>
          <form onSubmit={saveRule} className="cs-stack-sm">
            {formError ? <p className="cs-help" style={{ color: '#BA1A1A', fontWeight: 600 }}>{formError}</p> : null}
            <label className="cs-field">
              <span className="cs-label">Rule Name (snake_case)</span>
              <input className="cs-input font-mono" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. positive_balance" required />
            </label>
            <label className="cs-field">
              <span className="cs-label">Rule Kind</span>
              <select className="cs-select" value={ruleKind} onChange={(e) => setRuleKind(e.target.value as 'invariant' | 'precondition')}>
                <option value="invariant">Invariant (holds at all times on a collection)</option>
                <option value="precondition">Precondition (gates an action using inputs)</option>
              </select>
            </label>
            {ruleKind === 'invariant' ? (
              <label className="cs-field">
                <span className="cs-label">Collection</span>
                <select className="cs-select font-mono" value={ruleCollection} onChange={(e) => setRuleCollection(e.target.value)} required>
                  <option value="">Select collection...</option>
                  {collections.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
            ) : (
              <label className="cs-field">
                <span className="cs-label">Inputs (comma-separated name:kind)</span>
                <input className="cs-input font-mono" value={ruleInputsText} onChange={(e) => setRuleInputsText(e.target.value)} placeholder="e.g. amount:integer, actor:identity" />
              </label>
            )}
            <label className="cs-field">
              <span className="cs-label">Plain Sentence (Problem shown when declined)</span>
              <input className="cs-input" value={plainSentence} onChange={(e) => setPlainSentence(e.target.value)} placeholder="The balance must never drop below zero." required />
            </label>
            <label className="cs-field">
              <span className="cs-label">Fix Sentence</span>
              <input className="cs-input" value={fixSentence} onChange={(e) => setFixSentence(e.target.value)} placeholder="Ensure the debit does not exceed available funds." required />
            </label>
            <label className="cs-field">
              <span className="cs-label">Formal Expression (single-key JSON)</span>
              <input className="cs-input font-mono" value={formalExpr} onChange={(e) => setFormalExpr(e.target.value)} placeholder='{"Literal":{"Bool":true}}' required />
            </label>
            <label className="cs-field">
              <span className="cs-label">Transaction Class</span>
              <select className="cs-select" value={txClass} onChange={(e) => setTxClass(e.target.value as LogicRule['transactionClass'])}>
                <option value="Routine">Routine (51% threshold)</option>
                <option value="Financial">Financial (67% threshold)</option>
                <option value="Structural">Structural (80% threshold)</option>
                <option value="Constitutional">Constitutional (90% threshold)</option>
              </select>
            </label>
            <div className="cs-row" style={{ justifyContent: 'flex-end', marginTop: 8 }}>
              <button type="button" className="st-btn-outline" onClick={() => setShowModal(false)}>Cancel</button>
              <button type="submit" className="st-btn-primary">Save Rule</button>
            </div>
          </form>
        </Modal>
      ) : null}
      {showActionModal ? (
        <Modal title="New Blueprint Action (BLP-010)" onClose={() => setShowActionModal(false)}>
          <form onSubmit={saveAction} className="cs-stack-sm">
            {actError ? <p className="cs-help" style={{ color: '#BA1A1A', fontWeight: 600 }}>{actError}</p> : null}
            <label className="cs-field">
              <span className="cs-label">Action Name (snake_case)</span>
              <input className="cs-input font-mono" value={actName} onChange={(e) => setActName(e.target.value)} placeholder="e.g. transfer_asset" required />
            </label>
            <label className="cs-field">
              <span className="cs-label">Summary</span>
              <input className="cs-input" value={actSummary} onChange={(e) => setActSummary(e.target.value)} placeholder="Plain sentence describing this action" required />
            </label>
            <label className="cs-field">
              <span className="cs-label">Transaction Class</span>
              <select className="cs-select" value={actClass} onChange={(e) => setActClass(e.target.value as ActionModel['transactionClass'])}>
                <option value="routine">Routine (51% threshold)</option>
                <option value="financial">Financial (67% threshold)</option>
                <option value="structural">Structural (80% threshold)</option>
                <option value="constitutional">Constitutional (90% threshold)</option>
              </select>
            </label>
            <label className="cs-field">
              <span className="cs-label">Parameters (comma-separated name:kind)</span>
              <input className="cs-input font-mono" value={actParams} onChange={(e) => setActParams(e.target.value)} placeholder="e.g. amount:integer, recipient:identity" />
            </label>
            <label className="cs-field">
              <span className="cs-label">Preconditions (comma-separated rule names)</span>
              <input className="cs-input font-mono" value={actPreconditions} onChange={(e) => setActPreconditions(e.target.value)} placeholder="e.g. positive_amount" />
            </label>
            <label className="cs-field">
              <span className="cs-label">Effects Sequence (JSON array)</span>
              <input className="cs-input font-mono" value={actEffects} onChange={(e) => setActEffects(e.target.value)} placeholder="[]" />
            </label>
            <label className="cs-field">
              <span className="cs-label">Emitted Events (comma-separated)</span>
              <input className="cs-input font-mono" value={actEvents} onChange={(e) => setActEvents(e.target.value)} placeholder="e.g. asset_transferred" />
            </label>
            <label className="cs-field">
              <span className="cs-label">Permitted Roles (comma-separated)</span>
              <input className="cs-input font-mono" value={actRoles} onChange={(e) => setActRoles(e.target.value)} placeholder="e.g. owner, admin" />
            </label>
            <div className="cs-row" style={{ justifyContent: 'flex-end', marginTop: 8 }}>
              <button type="button" className="st-btn-outline" onClick={() => setShowActionModal(false)}>Cancel</button>
              <button type="submit" className="st-btn-primary">Save Action</button>
            </div>
          </form>
        </Modal>
      ) : null}
      {showWorkflowModal ? (
        <Modal title="New Blueprint Workflow (BLP-011)" onClose={() => setShowWorkflowModal(false)}>
          <form onSubmit={saveWorkflow} className="cs-stack-sm">
            {wfError ? <p className="cs-help" style={{ color: '#BA1A1A', fontWeight: 600 }}>{wfError}</p> : null}
            <label className="cs-field">
              <span className="cs-label">Workflow Name (snake_case)</span>
              <input className="cs-input font-mono" value={wfName} onChange={(e) => setWfName(e.target.value)} placeholder="e.g. approval_flow" required />
            </label>
            <label className="cs-field">
              <span className="cs-label">Collection</span>
              <select className="cs-select font-mono" value={wfCollection} onChange={(e) => setWfCollection(e.target.value)} required>
                <option value="">Select collection...</option>
                {collections.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>
            <label className="cs-field">
              <span className="cs-label">State Field</span>
              <input className="cs-input font-mono" value={wfStateField} onChange={(e) => setWfStateField(e.target.value)} placeholder="status" required />
            </label>
            <label className="cs-field">
              <span className="cs-label">States (comma-separated)</span>
              <input className="cs-input font-mono" value={wfStates} onChange={(e) => setWfStates(e.target.value)} placeholder="draft, review, approved" required />
            </label>
            <label className="cs-field">
              <span className="cs-label">Initial State</span>
              <input className="cs-input font-mono" value={wfInitial} onChange={(e) => setWfInitial(e.target.value)} placeholder="draft" required />
            </label>
            <label className="cs-field">
              <span className="cs-label">Terminal States (comma-separated)</span>
              <input className="cs-input font-mono" value={wfTerminal} onChange={(e) => setWfTerminal(e.target.value)} placeholder="approved" />
            </label>
            <label className="cs-field">
              <span className="cs-label">Transitions & Timers (JSON array)</span>
              <input className="cs-input font-mono" value={wfTransitions} onChange={(e) => setWfTransitions(e.target.value)} placeholder='[{"from":"draft","to":"review"}]' />
            </label>
            <label className="cs-field">
              <span className="cs-label">Deadlines (JSON array)</span>
              <input className="cs-input font-mono" value={wfDeadlines} onChange={(e) => setWfDeadlines(e.target.value)} placeholder="[]" />
            </label>
            <div className="cs-row" style={{ justifyContent: 'flex-end', marginTop: 8 }}>
              <button type="button" className="st-btn-outline" onClick={() => setShowWorkflowModal(false)}>Cancel</button>
              <button type="submit" className="st-btn-primary">Save Workflow</button>
            </div>
          </form>
        </Modal>
      ) : null}
      {showEventModal ? (
        <Modal title="New Blueprint Event (BLP-012)" onClose={() => setShowEventModal(false)}>
          <form onSubmit={saveEvent} className="cs-stack-sm">
            {evError ? <p className="cs-help" style={{ color: '#BA1A1A', fontWeight: 600 }}>{evError}</p> : null}
            <label className="cs-field">
              <span className="cs-label">Event Name (snake_case)</span>
              <input className="cs-input font-mono" value={evName} onChange={(e) => setEvName(e.target.value)} placeholder="e.g. transfer_completed" required />
            </label>
            <label className="cs-field">
              <span className="cs-label">Summary</span>
              <input className="cs-input" value={evSummary} onChange={(e) => setEvSummary(e.target.value)} placeholder="Plain sentence describing what this event records" required />
            </label>
            <label className="cs-field">
              <span className="cs-label">Audit Log Policy</span>
              <select className="cs-select" value={evAudit} onChange={(e) => setEvAudit(e.target.value as 'Keep' | 'Expire')}>
                <option value="Keep">Keep (life of deployment)</option>
                <option value="Expire">Expire (deployment retention span)</option>
              </select>
            </label>
            <label className="cs-field">
              <span className="cs-label">Payload Fields (comma-separated name:kind)</span>
              <input className="cs-input font-mono" value={evFields} onChange={(e) => setEvFields(e.target.value)} placeholder="e.g. amount:integer, actor:identity" />
            </label>
            <label className="cs-field">
              <span className="cs-label">Subscribers (comma-separated Workflow/View/Integration:id)</span>
              <input className="cs-input font-mono" value={evSubscribers} onChange={(e) => setEvSubscribers(e.target.value)} placeholder="e.g. Workflow:approval_flow, View:ledger_view" />
            </label>
            <div className="cs-row" style={{ justifyContent: 'flex-end', marginTop: 8 }}>
              <button type="button" className="st-btn-outline" onClick={() => setShowEventModal(false)}>Cancel</button>
              <button type="submit" className="st-btn-primary">Save Event</button>
            </div>
          </form>
        </Modal>
      ) : null}
      {showViewModal ? (
        <Modal title="New Blueprint View Query (BLP-013)" onClose={() => setShowViewModal(false)}>
          <form onSubmit={saveView} className="cs-stack-sm">
            {vwError ? <p className="cs-help" style={{ color: '#BA1A1A', fontWeight: 600 }}>{vwError}</p> : null}
            <label className="cs-field">
              <span className="cs-label">View Name (snake_case)</span>
              <input className="cs-input font-mono" value={vwName} onChange={(e) => setVwName(e.target.value)} placeholder="e.g. active_ledger_summary" required />
            </label>
            <label className="cs-field">
              <span className="cs-label">Source Collection</span>
              <select className="cs-select font-mono" value={vwCollection} onChange={(e) => setVwCollection(e.target.value)} required>
                <option value="">Select collection...</option>
                {collections.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>
            <label className="cs-field">
              <span className="cs-label">Summary</span>
              <input className="cs-input" value={vwSummary} onChange={(e) => setVwSummary(e.target.value)} placeholder="Plain sentence describing this query" />
            </label>
            <label className="cs-field">
              <span className="cs-label">Projection Fields (comma-separated)</span>
              <input className="cs-input font-mono" value={vwProjection} onChange={(e) => setVwProjection(e.target.value)} placeholder="e.g. id, owner, amount" />
            </label>
            <label className="cs-field">
              <span className="cs-label">Filter Expression (optional single-key JSON)</span>
              <input className="cs-input font-mono" value={vwFilter} onChange={(e) => setVwFilter(e.target.value)} placeholder='{"Literal":{"Bool":true}}' />
            </label>
            <label className="cs-field">
              <span className="cs-label">Sort (JSON array)</span>
              <input className="cs-input font-mono" value={vwSort} onChange={(e) => setVwSort(e.target.value)} placeholder="[]" />
            </label>
            <label className="cs-field">
              <span className="cs-label">Aggregate (JSON array)</span>
              <input className="cs-input font-mono" value={vwAggregate} onChange={(e) => setVwAggregate(e.target.value)} placeholder="[]" />
            </label>
            <label className="cs-field">
              <span className="cs-label">Join (JSON array)</span>
              <input className="cs-input font-mono" value={vwJoin} onChange={(e) => setVwJoin(e.target.value)} placeholder="[]" />
            </label>
            <label className="cs-field">
              <span className="cs-label">Group By Fields (comma-separated)</span>
              <input className="cs-input font-mono" value={vwGroupBy} onChange={(e) => setVwGroupBy(e.target.value)} placeholder="e.g. owner" />
            </label>
            <label className="cs-field">
              <span className="cs-label">Limit (optional positive integer)</span>
              <input type="number" min={1} className="cs-input" value={vwLimit} onChange={(e) => setVwLimit(e.target.value)} placeholder="e.g. 50" />
            </label>
            <div className="cs-row" style={{ justifyContent: 'flex-end', marginTop: 8 }}>
              <button type="button" className="st-btn-outline" onClick={() => setShowViewModal(false)}>Cancel</button>
              <button type="submit" className="st-btn-primary">Save View</button>
            </div>
          </form>
        </Modal>
      ) : null}
      {showBlockModal ? (
        <Modal title="New Reusable Block (BLP-018)" onClose={() => setShowBlockModal(false)}>
          <form onSubmit={saveBlock} className="cs-stack-sm">
            {blkError ? <p className="cs-help" style={{ color: '#BA1A1A', fontWeight: 600 }}>{blkError}</p> : null}
            <label className="cs-field">
              <span className="cs-label">Block ID (snake_case)</span>
              <input className="cs-input font-mono" value={blkId} onChange={(e) => setBlkId(e.target.value)} placeholder="e.g. record_and_audit" required />
            </label>
            <label className="cs-field">
              <span className="cs-label">Summary</span>
              <input className="cs-input" value={blkSummary} onChange={(e) => setBlkSummary(e.target.value)} placeholder="Plain sentence describing this reusable block" required />
            </label>
            <label className="cs-field">
              <span className="cs-label">Typed Inputs (comma-separated name:kind)</span>
              <input className="cs-input font-mono" value={blkInputs} onChange={(e) => setBlkInputs(e.target.value)} placeholder="e.g. amount:integer, target:identity" />
            </label>
            <label className="cs-field">
              <span className="cs-label">Typed Outputs (JSON array of {`{name, kind, value}`})</span>
              <input className="cs-input font-mono" value={blkOutputs} onChange={(e) => setBlkOutputs(e.target.value)} placeholder="[]" />
            </label>
            <label className="cs-field">
              <span className="cs-label">Effects Sequence (JSON array; nest via RunBlock)</span>
              <input className="cs-input font-mono" value={blkEffects} onChange={(e) => setBlkEffects(e.target.value)} placeholder="[]" />
            </label>
            <div className="cs-row" style={{ justifyContent: 'flex-end', marginTop: 8 }}>
              <button type="button" className="st-btn-outline" onClick={() => setShowBlockModal(false)}>Cancel</button>
              <button type="submit" className="st-btn-primary">Save Block</button>
            </div>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}
