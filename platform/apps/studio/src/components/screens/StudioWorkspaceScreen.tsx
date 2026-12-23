'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ProjectPickerScreen } from './ProjectPickerScreen';
import { NewProjectScreen } from './NewProjectScreen';
import { TemplateGalleryScreen } from './TemplateGalleryScreen';
import { LevelOneQuestionsScreen } from './LevelOneQuestionsScreen';
import { Step1FoundationScreen, type FoundationState } from './Step1FoundationScreen';
import { Step2BlueprintScreen } from './Step2BlueprintScreen';
import { Step3ADataModelScreen, type CollectionModel } from './Step3ADataModelScreen';
import { Step3BAccessRolesScreen, type RolePermissionMatrix } from './Step3BAccessRolesScreen';
import { Step3CLogicWorkflowsScreen, type ActionModel, type ComposedBlockModel, type EventModel, type LogicRule, type ViewModel, type WorkflowModel } from './Step3CLogicWorkflowsScreen';
import { Step4EconomicsScreen, type EconomicsState } from './Step4EconomicsScreen';
import { Step5IntegrationsScreen, type IntegrationConfigModel } from './Step5IntegrationsScreen';
import { Step6AInterfaceBuilderScreen } from './Step6AInterfaceBuilderScreen';
import { Step6BVerifyDeployScreen } from './Step6BVerifyDeployScreen';
import { DeploymentManifestScreen } from './DeploymentManifestScreen';
import { SmartContractsScreen } from './SmartContractsScreen';
import { BrandMark, ErrorBanner, Modal, ThemeToggle } from './SharedStates';
import { PrimaryTopNav, ProfileMenu } from './StudioAppShell';
import { fetchJson } from './api';
import { saveBlueprintWithVersion } from '@/lib/project-state';
import type { DivisionKey, ProjectSummary, TemplateSummary } from './types';

type Mode =
  | 'picker'
  | 'new'
  | 'templates'
  | 'posture'
  | 'step1'
  | 'step2'
  | 'step3a'
  | 'step3b'
  | 'step3c'
  | 'step4'
  | 'step5'
  | 'step6a'
  | 'step6b'
  | 'manifest'
  | 'contracts';

const SIDEBAR_STEPS: Array<{ key: Mode; match: Mode[]; sub: string; title: string; icon: string }> = [
  { key: 'step1', match: ['step1'], sub: 'Step 1', title: 'Foundation', icon: 'foundation' },
  { key: 'step2', match: ['step2'], sub: 'Step 2', title: 'Blueprint', icon: 'account_tree' },
  { key: 'step3a', match: ['step3a', 'step3b', 'step3c'], sub: 'Step 3', title: 'Data Schema', icon: 'schema' },
  { key: 'step4', match: ['step4'], sub: 'Step 4', title: 'Economics', icon: 'payments' },
  { key: 'step5', match: ['step5'], sub: 'Step 5', title: 'Integrations', icon: 'extension' },
  { key: 'step6a', match: ['step6a', 'step6b', 'manifest'], sub: 'Step 6', title: 'Interface & Deploy', icon: 'rocket_launch' },
];

const VALID_MODES = new Set<Mode>([
  'picker',
  'new',
  'templates',
  'posture',
  'step1',
  'step2',
  'step3a',
  'step3b',
  'step3c',
  'step4',
  'step5',
  'step6a',
  'step6b',
  'manifest',
  'contracts',
]);

export function StudioWorkspaceScreen() {
  const params = useSearchParams();
  const initialDivision = (params.get('division') as DivisionKey) || 'dapps';
  const initialNew = params.get('new') === '1';
  const rawStep = params.get('step');
  const initialStep1 = rawStep === '1';
  const initialModeFromUrl = rawStep && VALID_MODES.has(rawStep as Mode) ? (rawStep as Mode) : null;
  const initialProjectId = params.get('project') || undefined;

  const [mode, setMode] = useState<Mode>(
    initialModeFromUrl || (initialProjectId || initialStep1 ? 'step1' : initialNew ? 'new' : 'picker'),
  );
  const [project, setProject] = useState<ProjectSummary | null>(
    initialProjectId ? { id: initialProjectId, name: initialProjectId, division: initialDivision } : null,
  );
  const [selectedTemplate, setSelectedTemplate] = useState<TemplateSummary | null>(null);
  const [blueprintVersion, setBlueprintVersion] = useState<number>(1);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showGuide, setShowGuide] = useState(false);

  const [foundation, setFoundation] = useState<Partial<FoundationState>>({ division: initialDivision });
  const [modules, setModules] = useState<string[]>([]);
  const [outcomes, setOutcomes] = useState<unknown[]>([]);
  const [links, setLinks] = useState<unknown[]>([]);
  const [collections, setCollections] = useState<CollectionModel[]>([]);
  const [roleMatrix, setRoleMatrix] = useState<RolePermissionMatrix>({ roles: [], permissions: {} });
  const [rules, setRules] = useState<LogicRule[]>([]);
  const [actions, setActions] = useState<ActionModel[]>([]);
  const [workflows, setWorkflows] = useState<WorkflowModel[]>([]);
  const [events, setEvents] = useState<EventModel[]>([]);
  const [views, setViews] = useState<ViewModel[]>([]);
  const [composedBlocks, setComposedBlocks] = useState<ComposedBlockModel[]>([]);
  const [economics, setEconomics] = useState<Partial<EconomicsState>>({});
  const [providers, setProviders] = useState<string[]>([]);
  const [integrationConfigs, setIntegrationConfigs] = useState<IntegrationConfigModel[]>([]);

  // Keep active step & project ID synced in URL so refreshing never jumps back to Step 1
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    url.searchParams.set('step', mode);
    if (project?.id) {
      url.searchParams.set('project', project.id);
    } else {
      url.searchParams.delete('project');
    }
    window.history.replaceState(null, '', `${url.pathname}${url.search}`);
  }, [mode, project?.id]);

  // Restore real project & Blueprint state when reloading with ?project=<id>
  useEffect(() => {
    if (!initialProjectId) return;
    let active = true;
    (async () => {
      const [projRes, bpRes] = await Promise.all([
        fetchJson<{ project?: ProjectSummary } & ProjectSummary>(`/api/projects/${encodeURIComponent(initialProjectId)}`),
        fetchJson<{ version?: number; blueprint?: Record<string, unknown> }>(
          `/api/projects/${encodeURIComponent(initialProjectId)}/blueprint`,
        ),
      ]);
      if (!active) return;
      if (projRes.ok && projRes.data) {
        const p = projRes.data.project || projRes.data;
        if (p.id) {
          setProject(p);
          setFoundation((f) => ({
            ...f,
            projectName: f.projectName || p.name,
            projectSlug: f.projectSlug || p.slug || '',
            description: f.description || p.description || '',
            division: p.division || f.division || initialDivision,
          }));
        }
      }
      if (bpRes.ok && bpRes.data?.blueprint) {
        const bp = bpRes.data.blueprint;
        if (typeof bpRes.data.version === 'number') setBlueprintVersion(bpRes.data.version);
        if (bp.foundation && typeof bp.foundation === 'object') {
          setFoundation((prev) => ({ ...prev, ...(bp.foundation as Partial<FoundationState>) }));
        }
        if (Array.isArray(bp.modules)) setModules(bp.modules as string[]);
        if (Array.isArray(bp.outcomes)) setOutcomes(bp.outcomes);
        if (Array.isArray(bp.links)) setLinks(bp.links);
        if (Array.isArray(bp.collections)) setCollections(bp.collections as CollectionModel[]);
        if (bp.roles && typeof bp.roles === 'object') setRoleMatrix(bp.roles as RolePermissionMatrix);
        if (Array.isArray(bp.rules)) setRules(bp.rules as LogicRule[]);
        if (bp.economics && typeof bp.economics === 'object') setEconomics(bp.economics as Partial<EconomicsState>);
        if (Array.isArray(bp.integrations)) setProviders(bp.integrations as string[]);
      }
    })();
    return () => {
      active = false;
    };
  }, [initialProjectId, initialDivision]);

  function buildBlueprintDocument(
    step: string,
    payload: Record<string, unknown>,
    collectionsOverride?: CollectionModel[],
  ) {
    const sourceCollections = collectionsOverride ?? collections;
    const toSnake = (val: string) =>
      val.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    const mapChainKind = (k: string) => {
      if (k === 'number') return 'integer';
      if (k === 'date') return 'timestamp';
      if (k === 'account') return 'identity';
      return k;
    };
    const canonicalCollections = sourceCollections.map((col) => {
      const colName = toSnake(col.name);
      const recordType = toSnake(col.recordType || `${colName}_record`);
      const primaryKey = col.primaryKey ? toSnake(col.primaryKey) : undefined;
      const fields = col.fields.map((f) => {
        const fName = toSnake(f.name);
        return {
          name: fName,
          kind: mapChainKind(f.kind),
          required: Boolean(f.required) || (Boolean(primaryKey) && fName === primaryKey),
          ...(f.kind === 'decimal' && typeof f.scale === 'number' ? { scale: f.scale } : {}),
          ...(f.kind === 'reference' && f.target ? { target: toSnake(f.target) } : {}),
        };
      });
      const privacyClass = col.privacyClass === 'commitment_only' ? 'hash_only' : col.privacyClass;
      return {
        name: colName,
        recordType,
        ...(primaryKey ? { primaryKey } : {}),
        ...(col.purpose?.trim() ? { purpose: toSnake(col.purpose) } : {}),
        ...(col.retention?.trim() ? { retention: col.retention.trim() } : {}),
        ...(Array.isArray(col.indexes) && col.indexes.length > 0
          ? { indexes: col.indexes.map((idx) => toSnake(idx)).filter(Boolean) }
          : {}),
        ...(col.personalData
          ? {
              personalData: true,
              ...(col.lawfulBasis ? { lawfulBasis: col.lawfulBasis } : {}),
              ...(col.consentTracking?.trim() ? { consentTracking: toSnake(col.consentTracking) } : {}),
              ...(col.erasureRule?.trim() ? { erasureRule: toSnake(col.erasureRule) } : {}),
            }
          : {}),
        privacyClass,
        fields,
      };
    });
    const canonicalTypes = canonicalCollections.map((col) => ({
      name: col.recordType,
      kind: 'record',
      fields: col.fields.map((f) => ({ name: f.name, kind: f.kind })),
    }));
    const validEconomics =
      economics && economics.usesUnitOfAccount && economics.currency && /^[A-Z]{3}$/.test(economics.currency)
        ? {
            currency: economics.currency,
            ...(economics.paymentProvider?.trim()
              ? {
                  revenue: {
                    billingModel: economics.billingModel || 'subscription',
                    currency: economics.currency,
                    trialDays: Math.max(0, Math.floor(Number(economics.trialDays) || 0)),
                    meteredRate: economics.meteredRate?.trim() || '0',
                    meteredUnit: economics.meteredUnit?.trim() || 'unit',
                    meteredCap: Math.max(0, Math.floor(Number(economics.meteredCap) || 0)),
                    tiers: [],
                  },
                  payments: {
                    fiatProvider: toSnake(economics.paymentProvider),
                    checkoutChoice: economics.checkoutChoice || 'hosted',
                  },
                }
              : {}),
          }
        : undefined;
    return {
      schemaVersion: '1.0.0',
      types: canonicalTypes,
      collections: canonicalCollections,
      identities: roleMatrix.roles.map((r, idx) => {
        const roleId = toSnake(r);
        const unit = roleMatrix.roleUnits?.[r] ? toSnake(roleMatrix.roleUnits[r]) : undefined;
        const reqCreds = (roleMatrix.roleCredentials?.[r] || []).map(toSnake).filter(Boolean);
        const defs = idx === 0 ? (roleMatrix.credentials || []).map((c) => ({
          id: toSnake(c.id),
          ...(c.issuerKind === 'issuerUnit' ? { issuerUnit: toSnake(c.issuerValue) } : {}),
          ...(c.issuerKind === 'issuerRole' ? { issuerRole: toSnake(c.issuerValue) } : {}),
          ...(c.issuerKind === 'externalAuthority' ? { externalAuthority: toSnake(c.issuerValue) } : {}),
          ...(c.untilRevoked ? { untilRevoked: true } : { validityMillis: c.validityMillis }),
          attests: c.attests,
        })) : [];
        const roleDels = (roleMatrix.delegations || [])
          .filter((d) => toSnake(d.from) === roleId)
          .map((d) => ({
            id: toSnake(d.id),
            to: toSnake(d.to),
            scope: d.scope.map(toSnake).filter(Boolean),
            maximumMillis: d.maximumMillis,
          }));
        return {
          name: roleId,
          ...(unit ? { unit } : {}),
          ...(reqCreds.length > 0 ? { credentials: reqCreds } : {}),
          ...(defs.length > 0 ? { credentialDefinitions: defs } : {}),
          ...(roleDels.length > 0 ? { delegations: roleDels } : {}),
        };
      }),
      permissions: Object.entries(roleMatrix.permissions || {}).flatMap(([role, colMap]) =>
        Object.entries(colMap || {})
          .map(([col, cell]) => {
            const read = Boolean(cell.read);
            const create = Boolean(cell.create ?? cell.write);
            const update = Boolean(cell.update ?? cell.write);
            const del = Boolean(cell.delete);
            if (!read && !create && !update && !del) return null;
            let parsedFilter: Record<string, unknown> | undefined;
            if (cell.rowFilter?.trim()) {
              try {
                const candidate = JSON.parse(cell.rowFilter);
                if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
                  parsedFilter = candidate as Record<string, unknown>;
                }
              } catch {
                parsedFilter = undefined;
              }
            }
            return {
              role: toSnake(role),
              collection: toSnake(col),
              read,
              create,
              update,
              delete: del,
              ...(Array.isArray(cell.fields) && cell.fields.length > 0
                ? { fields: cell.fields.map((f) => f.trim()).filter(Boolean) }
                : {}),
              ...(parsedFilter ? { rowFilter: parsedFilter } : {}),
            };
          })
          .filter((entry): entry is NonNullable<typeof entry> => entry !== null),
      ),
      rules: rules
        .map((r) => {
          if (!r.kind || !r.plainSentence || !r.fix || !r.formal) return null;
          let parsedFormal: Record<string, unknown> | null = null;
          try {
            const candidate = JSON.parse(r.formal);
            if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
              parsedFormal = candidate as Record<string, unknown>;
            }
          } catch {
            return null;
          }
          if (!parsedFormal) return null;
          return {
            name: toSnake(r.name),
            kind: r.kind,
            ...(r.kind === 'invariant' && r.collection ? { collection: toSnake(r.collection) } : {}),
            ...(r.kind === 'precondition'
              ? {
                  inputs: (r.inputs || []).map((inp) => ({
                    name: toSnake(inp.name),
                    kind: inp.kind,
                    ...(typeof inp.scale === 'number' ? { scale: inp.scale } : {}),
                    ...(inp.target ? { target: toSnake(inp.target) } : {}),
                  })),
                }
              : {}),
            plainSentence: r.plainSentence,
            fix: r.fix,
            formal: parsedFormal,
          };
        })
        .filter((entry): entry is NonNullable<typeof entry> => entry !== null),
      actions: actions.map((a) => {
        let parsedEffects: unknown[] = [];
        try {
          const candidate = JSON.parse(a.effectsJson || '[]');
          if (Array.isArray(candidate)) parsedEffects = candidate;
        } catch {
          parsedEffects = [];
        }
        return {
          name: toSnake(a.name),
          summary: a.summary,
          transactionClass: a.transactionClass,
          parameters: a.parameters.map((p) => ({
            name: toSnake(p.name),
            kind: p.kind,
            ...(typeof p.scale === 'number' ? { scale: p.scale } : {}),
            ...(p.target ? { target: toSnake(p.target) } : {}),
          })),
          preconditions: a.preconditions.map(toSnake).filter(Boolean),
          effects: parsedEffects,
          emittedEvents: a.emittedEvents.map(toSnake).filter(Boolean),
          permittedRoles: a.permittedRoles.map(toSnake).filter(Boolean),
        };
      }),
      workflows: workflows.map((wf) => {
        let parsedTransitions: unknown[] = [];
        let parsedDeadlines: unknown[] = [];
        try {
          const t = JSON.parse(wf.transitionsJson || '[]');
          if (Array.isArray(t)) parsedTransitions = t;
        } catch { parsedTransitions = []; }
        try {
          const d = JSON.parse(wf.deadlinesJson || '[]');
          if (Array.isArray(d)) parsedDeadlines = d;
        } catch { parsedDeadlines = []; }
        return {
          name: toSnake(wf.name),
          collection: toSnake(wf.collection),
          stateField: toSnake(wf.stateField),
          initialState: toSnake(wf.initialState),
          states: wf.states.map(toSnake).filter(Boolean),
          terminalStates: wf.terminalStates.map(toSnake).filter(Boolean),
          transitions: parsedTransitions,
          ...(parsedDeadlines.length > 0 ? { deadlines: parsedDeadlines } : {}),
        };
      }),
      events: events.map((ev) => ({
        name: toSnake(ev.name),
        summary: ev.summary,
        audit: ev.audit,
        fields: ev.fields.map((f) => ({ name: toSnake(f.name), kind: f.kind })),
        subscribers: ev.subscribers.map((s) => ({
          targetKind: s.targetKind,
          targetId: toSnake(s.targetId),
          summary: s.summary,
        })),
      })),
      views: views.map((vw) => {
        const parseArr = (raw: string) => {
          try {
            const p = JSON.parse(raw || '[]');
            return Array.isArray(p) ? p : [];
          } catch {
            return [];
          }
        };
        let parsedFilter: Record<string, unknown> | undefined;
        if (vw.filterJson.trim()) {
          try {
            const p = JSON.parse(vw.filterJson);
            if (p && typeof p === 'object' && !Array.isArray(p)) parsedFilter = p as Record<string, unknown>;
          } catch {
            parsedFilter = undefined;
          }
        }
        const sort = parseArr(vw.sortJson);
        const aggregate = parseArr(vw.aggregateJson);
        const join = parseArr(vw.joinJson);
        return {
          name: toSnake(vw.name),
          collection: toSnake(vw.collection),
          summary: vw.summary,
          projection: vw.projection.map(toSnake).filter(Boolean),
          ...(parsedFilter ? { filter: parsedFilter } : {}),
          ...(sort.length > 0 ? { sort } : {}),
          ...(aggregate.length > 0 ? { aggregate } : {}),
          ...(join.length > 0 ? { join } : {}),
          ...(vw.groupBy.length > 0 ? { groupBy: vw.groupBy.map(toSnake).filter(Boolean) } : {}),
          ...(typeof vw.limit === 'number' && vw.limit > 0 ? { limit: vw.limit } : {}),
        };
      }),
      integrations: providers.map((pid) => {
        const cfg = integrationConfigs.find((c) => c.providerId === pid);
        const att = cfg?.attestation
          ? {
              signers: cfg.attestation.signers,
              roles: cfg.attestation.roles.map(toSnake).filter(Boolean),
              credentials: cfg.attestation.credentials.map(toSnake).filter(Boolean),
            }
          : undefined;
        return {
          providerId: toSnake(pid),
          ...(cfg?.category ? { category: toSnake(cfg.category) } : {}),
          environment: cfg?.environment ?? 'test',
          enabled: cfg?.enabled ?? true,
          ...(cfg?.credentialRef ? { credentialRef: toSnake(cfg.credentialRef) } : {}),
          ...(cfg?.attestationRequired !== undefined ? { attestationRequired: cfg.attestationRequired } : {}),
          ...(att ? { attestation: att } : {}),
          ...(cfg?.feed && cfg.feed.id && cfg.feed.target && cfg.feed.recordType && cfg.feed.summary && att
            ? {
                feed: {
                  id: toSnake(cfg.feed.id),
                  target: toSnake(cfg.feed.target),
                  recordType: toSnake(cfg.feed.recordType),
                  refreshMillis: cfg.feed.refreshMillis,
                  attestation: att,
                  summary: cfg.feed.summary,
                },
              }
            : {}),
          ...(cfg?.bridge && cfg.bridge.id && cfg.bridge.network && cfg.bridge.collection && cfg.bridge.summary && att
            ? {
                bridge: {
                  id: toSnake(cfg.bridge.id),
                  network: toSnake(cfg.bridge.network),
                  direction: cfg.bridge.direction,
                  collection: toSnake(cfg.bridge.collection),
                  attestation: att,
                  summary: cfg.bridge.summary,
                },
              }
            : {}),
          ...(cfg?.externalTrigger && cfg.externalTrigger.id && cfg.externalTrigger.action && cfg.externalTrigger.summary && att
            ? {
                externalTrigger: {
                  id: toSnake(cfg.externalTrigger.id),
                  action: toSnake(cfg.externalTrigger.action),
                  attestation: att,
                  summary: cfg.externalTrigger.summary,
                },
              }
            : {}),
        };
      }),
      governance: {
        authority: {
          roles: (economics.authorityRoles || []).map(toSnake).filter(Boolean),
          threshold_percent: economics.authorityThresholdPercent ?? 0,
          minimum_voters: economics.authorityMinVoters ?? 0,
          ...(economics.multiOrgEnabled && (economics.organisations || []).length > 0
            ? {
                multi_org: {
                  organisations: (economics.organisations || []).map((o) => ({
                    id: toSnake(o.id),
                    roles: o.roles.map(toSnake).filter(Boolean),
                    minimum_approvals: o.minimumApprovals,
                  })),
                  required_organisations: economics.requiredOrganisations ?? 2,
                },
              }
            : {}),
        },
        quorum: (economics.quorumRules || []).map((r) => ({
          class: r.class,
          threshold_percent: r.thresholdPercent,
          minimum_voters: r.minimumVoters,
          delay_millis: r.delayMillis,
        })),
        process: {
          stages: (economics.processStages || []).map((st) => ({
            id: toSnake(st.id),
            roles: st.roles.map(toSnake).filter(Boolean),
            duration_millis: st.durationMillis,
            summary: st.summary,
          })),
        },
      },
      ...(validEconomics ? { economics: validEconomics } : {}),
      foundation,
      modules,
      ...(outcomes.length > 0 ? { outcomes } : {}),
      ...(links.length > 0 ? { links } : {}),
      ...(composedBlocks.length > 0
        ? {
            composedBlocks: composedBlocks.map((b) => {
              let parsedEffects: unknown[] = [];
              try {
                const effs = JSON.parse(b.effectsJson || '[]');
                if (Array.isArray(effs)) parsedEffects = effs;
              } catch { parsedEffects = []; }
              return {
                id: toSnake(b.id),
                summary: b.summary,
                inputs: b.inputs.map((inp) => ({
                  name: toSnake(inp.name),
                  kind: inp.kind,
                  ...(typeof inp.scale === 'number' ? { scale: inp.scale } : {}),
                  ...(inp.target ? { target: toSnake(inp.target) } : {}),
                })),
                outputs: b.outputs.map((out) => {
                  let val: Record<string, unknown> = { Literal: { Bool: true } };
                  try {
                    const p = JSON.parse(out.valueJson);
                    if (p && typeof p === 'object' && !Array.isArray(p)) val = p as Record<string, unknown>;
                  } catch { /* keep typed fallback */ }
                  return { name: toSnake(out.name), kind: out.kind, value: val };
                }),
                effects: parsedEffects,
              };
            }),
          }
        : {}),
      roles: roleMatrix,
      lastStep: step,
      ...payload,
    };
  }

  async function saveDraft(
    step: string,
    payload: Record<string, unknown>,
    collectionsOverride?: CollectionModel[],
  ): Promise<boolean> {
    setSaving(true);
    setError(null);
    if (project?.id) {
      const res = await saveBlueprintWithVersion({
        projectId: project.id,
        expectedVersion: blueprintVersion,
        blueprint: buildBlueprintDocument(step, payload, collectionsOverride),
      });
      setSaving(false);
      if (!res.ok) {
        setError(res.error || 'Could not save Blueprint version to Cerulea APIs.');
        return false;
      } else if (res.version !== undefined) {
        setBlueprintVersion(res.version);
      }
      return true;
    }

    const nestedFoundation = payload.foundation as FoundationState | undefined;
    const projectName =
      nestedFoundation?.projectName?.trim() ||
      (typeof payload.projectName === 'string' ? payload.projectName.trim() : '') ||
      foundation.projectName?.trim();
    if (!projectName) {
      setSaving(false);
      setError('Enter a project name before saving.');
      return false;
    }

    const createRes = await fetchJson<{ project?: ProjectSummary } & ProjectSummary>('/api/projects', {
      method: 'POST',
      body: JSON.stringify({
        name: projectName,
        description:
          nestedFoundation?.description ||
          (typeof payload.description === 'string' ? payload.description : undefined) ||
          foundation.description ||
          undefined,
        division:
          nestedFoundation?.division ||
          (typeof payload.division === 'string' ? payload.division : undefined) ||
          foundation.division ||
          initialDivision,
      }),
    });
    if (!createRes.ok || !createRes.data) {
      setSaving(false);
      setError(createRes.error || 'Could not create project in Cerulea APIs.');
      return false;
    }
    const created = createRes.data.project || createRes.data;
    if (!created.id) {
      setSaving(false);
      setError('Project creation response did not include an id.');
      return false;
    }
    const initialVersion =
      typeof (created as { blueprintVersion?: number }).blueprintVersion === 'number' &&
      (created as { blueprintVersion?: number }).blueprintVersion! >= 1
        ? (created as { blueprintVersion?: number }).blueprintVersion!
        : 1;
    setProject(created);
    setBlueprintVersion(initialVersion);
    const saveRes = await saveBlueprintWithVersion({
      projectId: created.id,
      expectedVersion: initialVersion,
      blueprint: buildBlueprintDocument(step, payload, collectionsOverride),
    });
    setSaving(false);
    if (!saveRes.ok) {
      setError(saveRes.error || 'Could not save Blueprint version to Cerulea APIs.');
      return false;
    } else if (saveRes.version !== undefined) {
      setBlueprintVersion(saveRes.version);
    }
    return true;
  }

  const inBuilder = ['step1', 'step2', 'step3a', 'step3b', 'step3c', 'step4', 'step5', 'step6a', 'step6b', 'manifest', 'contracts'].includes(mode);

  const mastheadSubtitle = project?.name || (mode === 'templates' ? 'Template Gallery' : mode === 'new' ? 'New Project' : 'Workspace Projects');

  return (
    <div className="st-page">
      <header className="cs-public-header">
        <Link href="/" style={{ textDecoration: 'none' }}>
          <BrandMark subtitle={mastheadSubtitle} />
        </Link>
        <PrimaryTopNav />
        <div className="cs-row">
          {inBuilder ? (
            <button type="button" className="cs-btn cs-btn-sm" onClick={() => setShowGuide(true)}>
              <span className="material-symbols-outlined" style={{ fontSize: 16 }}>help</span>
              <span>6-Step Guide</span>
            </button>
          ) : null}
          <ThemeToggle />
          <ProfileMenu />
        </div>
      </header>

      {error ? (
        <div style={{ padding: '12px 24px' }}>
          <ErrorBanner message={error} />
        </div>
      ) : null}

      {!inBuilder ? (
        <>
          {mode === 'picker' ? (
            <ProjectPickerScreen
              division={initialDivision}
              onSelectProject={(p) => {
                setProject(p);
                setFoundation((f) => ({
                  ...f,
                  projectName: p.name,
                  projectSlug: p.slug || '',
                  description: p.description || '',
                  division: p.division || initialDivision,
                }));
                setMode('step1');
                void (async () => {
                  const bpRes = await fetchJson<{ version?: number; blueprint?: Record<string, unknown> }>(
                    `/api/projects/${encodeURIComponent(p.id)}/blueprint`,
                  );
                  if (bpRes.ok && bpRes.data?.blueprint) {
                    const bp = bpRes.data.blueprint;
                    if (typeof bpRes.data.version === 'number') setBlueprintVersion(bpRes.data.version);
                    if (bp.foundation && typeof bp.foundation === 'object') {
                      setFoundation((prev) => ({ ...prev, ...(bp.foundation as Partial<FoundationState>) }));
                    }
                    if (Array.isArray(bp.modules)) setModules(bp.modules as string[]);
                    if (Array.isArray(bp.outcomes)) setOutcomes(bp.outcomes);
                    if (Array.isArray(bp.links)) setLinks(bp.links);
                    if (Array.isArray(bp.collections)) setCollections(bp.collections as CollectionModel[]);
                    if (bp.roles && typeof bp.roles === 'object') setRoleMatrix(bp.roles as RolePermissionMatrix);
                    if (Array.isArray(bp.rules)) setRules(bp.rules as LogicRule[]);
                    if (bp.economics && typeof bp.economics === 'object') setEconomics(bp.economics as Partial<EconomicsState>);
                    if (Array.isArray(bp.integrations)) setProviders(bp.integrations as string[]);
                  }
                })();
              }}
              onNewProject={() => setMode('new')}
            />
          ) : null}

          {mode === 'new' ? (
            <NewProjectScreen
              division={initialDivision}
              onCreated={(p) => {
                setProject(p);
                setFoundation((f) => ({
                  ...f,
                  projectName: p.name,
                  projectSlug: p.slug || '',
                  description: p.description || '',
                  division: p.division || initialDivision,
                }));
                setMode('step1');
              }}
              onBrowseTemplates={() => setMode('templates')}
              onCancel={() => setMode('picker')}
            />
          ) : null}

          {mode === 'templates' ? (
            <TemplateGalleryScreen
              division={initialDivision}
              onSelectTemplate={(tpl) => {
                setSelectedTemplate(tpl);
                const tplAny = tpl as TemplateSummary & {
                  title?: string;
                  preinstalledModules?: string[];
                  projectType?: 'dapp' | 'blockchain';
                };
                const preinstalled = Array.isArray(tplAny.preinstalledModules) ? tplAny.preinstalledModules : [];
                const listed = Array.isArray(tpl.modules) ? tpl.modules : [];
                const combinedModules = Array.from(new Set([...preinstalled, ...listed].filter(Boolean)));
                setModules(combinedModules);
                setFoundation((f) => {
                  const chosenName = f.projectName || tpl.name || tplAny.title || '';
                  const derivedSlug = chosenName
                    .toLowerCase()
                    .trim()
                    .replace(/[^a-z0-9]+/g, '-')
                    .replace(/^-+|-+$/g, '');
                  return {
                    ...f,
                    projectName: chosenName,
                    projectSlug: f.projectSlug || derivedSlug,
                    description: f.description || tpl.description || '',
                    division: tpl.division || initialDivision,
                    portMode: tplAny.projectType === 'dapp' ? 'connect' : 'full_port',
                  };
                });
                setMode('posture');

                // Hydrate default DB schemas / collections from real module presets
                if (combinedModules.length > 0) {
                  void (async () => {
                    const presetLists = await Promise.all(
                      combinedModules.map(async (modId) => {
                        const r = await fetchJson<Array<{
                          id?: string;
                          name?: string;
                          fields?: Array<{ name: string; type?: string; required?: boolean; unique?: boolean; indexed?: boolean }>;
                        }>>(`/api/presets/modules?id=${encodeURIComponent(modId)}`);
                        return r.ok && Array.isArray(r.data) ? r.data : [];
                      }),
                    );
                    const seen = new Set<string>();
                    const hydrated: CollectionModel[] = [];
                    for (const list of presetLists) {
                      for (const ent of list) {
                        const colName = String(ent.name || ent.id || '').trim();
                        if (!colName || seen.has(colName.toLowerCase())) continue;
                        seen.add(colName.toLowerCase());
                        const mapKind = (t?: string): 'text' | 'number' | 'boolean' | 'date' | 'hash' | 'account' => {
                          const k = (t || '').toLowerCase();
                          if (k === 'number' || k === 'integer' || k === 'int' || k === 'decimal' || k === 'bigint' || k === 'float') return 'number';
                          if (k === 'boolean' || k === 'bool') return 'boolean';
                          if (k === 'date' || k === 'datetime' || k === 'timestamp') return 'date';
                          if (k === 'hash' || k === 'bytes') return 'hash';
                          if (k === 'address' || k === 'account') return 'account';
                          return 'text';
                        };
                        const snakeName = colName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
                        const mappedFields = Array.isArray(ent.fields)
                          ? ent.fields.map((fld) => ({
                              name: fld.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, ''),
                              kind: mapKind(fld.type),
                              required:
                                fld.required !== undefined
                                  ? Boolean(fld.required)
                                  : !(fld as { nullable?: boolean }).nullable,
                            }))
                          : [];
                        const pk = mappedFields.find((f) => f.name === 'id')?.name || mappedFields[0]?.name;
                        const finalizedFields = mappedFields.map((f) =>
                          pk && f.name === pk ? { ...f, required: true } : f,
                        );
                        hydrated.push({
                          name: snakeName,
                          recordType: `${snakeName}_record`,
                          primaryKey: pk,
                          purpose: `${snakeName}_records`,
                          privacyClass: 'open',
                          storageClass: 'primary',
                          fields: finalizedFields,
                        });
                      }
                    }
                    if (hydrated.length > 0) {
                      setCollections(hydrated);
                    }
                  })();
                }
              }}
              onBack={() => setMode('new')}
            />
          ) : null}

          {mode === 'posture' ? (
            <LevelOneQuestionsScreen
              templateName={selectedTemplate?.name}
              onComplete={(answers) => {
                void saveDraft('posture', answers as unknown as Record<string, unknown>);
                setMode('step1');
              }}
              onBack={() => setMode('templates')}
            />
          ) : null}
        </>
      ) : (
        <div className="st-studio-body">
          <aside className="st-studio-sidebar" aria-label="Studio navigation">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <button type="button" className="st-studio-step-item" onClick={() => setMode('picker')}>
                <span className="material-symbols-outlined" style={{ fontSize: 18 }}>folder_open</span>
                <span style={{ fontSize: 14, fontWeight: 600 }}>My Projects</span>
              </button>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <span className="st-step-sub" style={{ padding: '0 10px 4px' }}>Project steps</span>
                <nav aria-label="Project steps" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {SIDEBAR_STEPS.map((st) => {
                    const active = st.match.includes(mode);
                    return (
                      <button
                        key={st.key}
                        type="button"
                        aria-current={active ? 'step' : undefined}
                        className={`st-studio-step-item${active ? ' active' : ''}`}
                        onClick={() => setMode(st.key)}
                      >
                        <span className="material-symbols-outlined" style={{ fontSize: 18 }}>{st.icon}</span>
                        <div style={{ display: 'flex', flexDirection: 'column' }}>
                          <span className="st-step-sub">{st.sub}</span>
                          <span className="st-step-title">{st.title}</span>
                        </div>
                      </button>
                    );
                  })}
                </nav>
              </div>

              <button
                type="button"
                className={`st-studio-step-item${mode === 'contracts' ? ' active' : ''}`}
                onClick={() => setMode('contracts')}
              >
                <span className="material-symbols-outlined" style={{ fontSize: 18 }}>code</span>
                <span className="st-step-title">Smart Contracts</span>
              </button>
            </div>

            <div style={{ paddingTop: 12, borderTop: '1px solid var(--outline-variant)', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <Link href="/dashboard" className="st-studio-step-item" style={{ textDecoration: 'none', padding: '6px 10px' }}>
                <span className="material-symbols-outlined" style={{ fontSize: 16 }}>dashboard</span>
                <span className="st-step-title">Dashboard</span>
              </Link>
              <Link href="/settings/profile" className="st-studio-step-item" style={{ textDecoration: 'none', padding: '6px 10px' }}>
                <span className="material-symbols-outlined" style={{ fontSize: 16 }}>person</span>
                <span className="st-step-title">My Profile</span>
              </Link>
            </div>
          </aside>

          {mode === 'step1' ? (
            <Step1FoundationScreen
              initial={foundation}
              saving={saving}
              onSave={(state) => {
                setFoundation(state);
                void saveDraft('step1_foundation', state as unknown as Record<string, unknown>);
              }}
              onBack={() => setMode('picker')}
              onNext={() => setMode('step2')}
            />
          ) : null}

          {mode === 'step2' ? (
            <Step2BlueprintScreen
              selectedModules={modules}
              onChangeModules={(next) => {
                setModules(next);
                void saveDraft('step2_blueprint', { modules: next });
              }}
              onPrev={() => setMode('step1')}
              onNext={() => setMode('step3a')}
            />
          ) : null}

          {mode === 'step3a' ? (
            <Step3ADataModelScreen
              collections={collections}
              onChange={(next) => {
                setCollections(next);
                void saveDraft('step3a_data_model', {}, next);
              }}
              onSwitchSubtab={(tab) => setMode(tab)}
              onPrev={() => setMode('step2')}
              onNext={() => setMode('step3b')}
            />
          ) : null}

          {mode === 'step3b' ? (
            <Step3BAccessRolesScreen
              collections={collections.map((c) => c.name)}
              value={roleMatrix}
              onChange={(next) => {
                setRoleMatrix(next);
                void saveDraft('step3b_access_roles', next as unknown as Record<string, unknown>);
              }}
              onSwitchSubtab={(tab) => setMode(tab)}
              onPrev={() => setMode('step3a')}
              onNext={() => setMode('step3c')}
            />
          ) : null}

          {mode === 'step3c' ? (
            <Step3CLogicWorkflowsScreen
              collections={collections.map((c) => c.name)}
              schemaCollections={collections.map((c) => ({
                name: c.name,
                fields: c.fields.map((f) => ({ name: f.name, type: f.kind })),
              }))}
              rules={rules}
              actions={actions}
              workflows={workflows}
              events={events}
              views={views}
              blocks={composedBlocks}
              onChange={(next) => {
                setRules(next);
                void saveDraft('step3c_logic', { rules: next });
              }}
              onActionsChange={(next) => {
                setActions(next);
                void saveDraft('step3c_actions', { actions: next });
              }}
              onWorkflowsChange={(next) => {
                setWorkflows(next);
                void saveDraft('step3c_workflows', { workflows: next });
              }}
              onEventsChange={(next) => {
                setEvents(next);
                void saveDraft('step3c_events', { events: next });
              }}
              onViewsChange={(next) => {
                setViews(next);
                void saveDraft('step3c_views', { views: next });
              }}
              onBlocksChange={(next) => {
                setComposedBlocks(next);
                void saveDraft('step3c_blocks', { composedBlocks: next });
              }}
              onSwitchSubtab={(tab) => setMode(tab)}
              onPrev={() => setMode('step3b')}
              onNext={() => setMode('step4')}
            />
          ) : null}

          {mode === 'step4' ? (
            <Step4EconomicsScreen
              initial={economics}
              onSave={(state) => {
                setEconomics(state);
                void saveDraft('step4_economics', {});
              }}
              onPrev={() => setMode('step3c')}
              onNext={() => setMode('step5')}
            />
          ) : null}

          {mode === 'step5' ? (
            <Step5IntegrationsScreen
              selectedProviders={providers}
              integrationConfigs={integrationConfigs}
              collections={collections.map((c) => c.name)}
              onChangeProviders={(next) => {
                setProviders(next);
                void saveDraft('step5_integrations', { providers: next, integrationConfigs });
              }}
              onChangeConfigs={(next) => {
                setIntegrationConfigs(next);
                void saveDraft('step5_integrations', { providers, integrationConfigs: next });
              }}
              onPrev={() => setMode('step4')}
              onNext={() => setMode('step6a')}
            />
          ) : null}

          {mode === 'step6a' ? (
            <Step6AInterfaceBuilderScreen
              projectName={project?.name || foundation.projectName}
              collections={collections}
              actions={actions}
              roles={roleMatrix.roles}
              onPrev={() => setMode('step5')}
              onNext={() => setMode('step6b')}
            />
          ) : null}

          {mode === 'step6b' ? (
            <Step6BVerifyDeployScreen
              projectId={project?.id}
              projectName={foundation.projectName || project?.name}
              division={foundation.division || project?.division || initialDivision}
              portMode={foundation.portMode}
              onBeforeDeploy={async () => saveDraft('step6b', {})}
              onPrev={() => setMode('step6a')}
              onOpenManifest={() => setMode('manifest')}
            />
          ) : null}

          {mode === 'manifest' ? (
            <DeploymentManifestScreen
              projectName={foundation.projectName || project?.name || 'Untitled Project'}
              blueprintHash={project?.blueprintHash || undefined}
              blueprint={{
                collections: collections.map((c) => ({
                  name: c.name,
                  privacyClass: c.privacyClass,
                  storageClass: c.storageClass,
                  fields: c.fields,
                })),
                actions: actions.map((a) => ({
                  name: a.name,
                  summary: a.summary,
                  transactionClass: a.transactionClass,
                  parameters: a.parameters,
                  preconditions: a.preconditions,
                  emittedEvents: a.emittedEvents,
                  permittedRoles: a.permittedRoles,
                })),
              }}
              compiledManifest={null}
              onBack={() => setMode('step6b')}
            />
          ) : null}

          {mode === 'contracts' ? <SmartContractsScreen /> : null}
        </div>
      )}

      {showGuide ? (
        <Modal title="How Cerulea Studio Works (6 Steps)" onClose={() => setShowGuide(false)}>
          <div className="cs-stack-sm" style={{ fontSize: 13, color: 'var(--on-surface-variant)' }}>
            <p><strong style={{ color: 'var(--on-surface)' }}>1. Foundation:</strong> Pick division, visibility, and network properties.</p>
            <p><strong style={{ color: 'var(--on-surface)' }}>2. Blueprint:</strong> Connect outcome modules on the visual canvas.</p>
            <p><strong style={{ color: 'var(--on-surface)' }}>3. Data Schema:</strong> Define entities, privacy classes, roles, and logic rules.</p>
            <p><strong style={{ color: 'var(--on-surface)' }}>4. Economics:</strong> Set fees, payments, compliance, and governance quorums.</p>
            <p><strong style={{ color: 'var(--on-surface)' }}>5. Integrations:</strong> Connect auth, storage, webhooks, and analytics.</p>
            <p><strong style={{ color: 'var(--on-surface)' }}>6. Interface & Deploy:</strong> Customize screens, verify, and ship the manifest.</p>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
            <button type="button" className="st-btn-primary" onClick={() => setShowGuide(false)}>Got it</button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
