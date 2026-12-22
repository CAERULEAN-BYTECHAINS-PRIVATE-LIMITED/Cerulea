'use client';

import { createContext, useContext, useState, useRef, useCallback, ReactNode } from 'react';
import { loadUnifiedProjectState } from '@/lib/project-state';

// --- CORE TYPES ---

export interface AppMetadata {
  appName: string;
  appDescription: string;
  appLogoUrl?: string;
  faviconUrl?: string;
  socialImageUrl?: string;
  primaryColor?: string;
}

export interface AppGoal {
  dappCategory: string;
  monetizationGoal: string;
  primaryObjective: string;
  keyInteractions: string[];
  targetAudience: string;
  monetizationModel: string[];
  dataStorageModel: string;
  dataConsistency: string;
  externalIntegrations: string[];
  crossChainInteroperability: string[];
  primaryUserInteraction: string;
  authenticationMethod: string;
  expectedDailyUsers: number;
  transactionVolume: string;
  dataVolume: string;
  userProfileType: string;
  notificationMethods: string[];
  governanceModel: string;
  upgradeMechanism: string;
}

export interface NetworkConfig {
  consensusMechanism?: 'PoA' | 'PoS';
  deploymentRegion?: 'us-east' | 'eu-central' | 'apac-south';
}

// --- MAIN STATE & CONTEXT TYPE ---

export type DisclosureLevel = 'template' | 'outcomes' | 'designer' | 'blueprint';

export interface StudioState {
  // NEW: set when project is created
  projectId?: string;
  slug?: string;

  // Step 0
  projectType: 'dapp' | 'blockchain' | null;
  templateId: string | null;
  workspaceId: string;
  disclosureLevel: DisclosureLevel;

  // Step-specific state
  appMetadata: AppMetadata;
  networkConfig: NetworkConfig;
  appGoal: AppGoal;

  // Step 1/2
  selectedModules: string[];
  selectedOutcomes: string[];

  // API-backed Blueprint & step drafts with optimistic concurrency (STU-163..164)
  blueprintVersion: number;
  draftSaveError?: string;
  step1Graph?: { nodes: any[]; edges: any[] } | null;
  step2Data?: {
    moduleEntities?: Record<string, any[]>;
    entities?: any[];
    accessManifests?: Record<string, { reads: string[]; writes: string[]; txClass: string }>;
    permissions?: Record<string, any>;
    roles?: string[];
    workflows?: any[];
    customRules?: Array<{ id: string; modId: string; when: string; then: string; why: string; kind: 'invariant' | 'precondition'; collection?: string; formal: Record<string, unknown>; inputs?: Array<{ name: string; kind: string }> }>;
  };
  step3Economics?: Record<string, any>;
  dcfAnswers?: Record<string, any>;
  chainConfig?: Record<string, any>;
  targetRpcUrl?: string;

  // Legacy sub-path (Private Blockchain track only)
  legacyMode?: 'none' | 'connect' | 'port';
}

export interface StudioContextType extends StudioState {
  setStudioState: (newState: Partial<StudioState>) => void;
  saveDraftToApi: (step: number, payload: unknown, overrideProjectId?: string, expectedVersionOverride?: number) => Promise<boolean>;
  loadProjectFromApi: (projectId: string) => Promise<void>;
}

// --- INITIAL STATE ---

const initialState: StudioState = {
  projectType: null,
  templateId: null,
  workspaceId: 'personal',
  disclosureLevel: 'designer',
  appMetadata: { appName: '', appDescription: '' },
  networkConfig: {},
  appGoal: {
    dappCategory: '',
    monetizationGoal: '',
    primaryObjective: '',
    keyInteractions: [],
    targetAudience: '',
    monetizationModel: [],
    dataStorageModel: '',
    dataConsistency: '',
    externalIntegrations: [],
    crossChainInteroperability: [],
    primaryUserInteraction: '',
    authenticationMethod: '',
    expectedDailyUsers: 0,
    transactionVolume: 'low',
    dataVolume: 'small',
    userProfileType: '',
    notificationMethods: [],
    governanceModel: '',
    upgradeMechanism: '',
  },
  selectedModules: [],
  selectedOutcomes: [],
  blueprintVersion: 0,
  step1Graph: null,
  step2Data: {},
  step3Economics: {},
  dcfAnswers: {},
  chainConfig: {},
};

// --- CONTEXT & PROVIDER ---

export const StudioContext = createContext<StudioContextType | undefined>(undefined);

export const StudioProvider = ({ children }: { children: ReactNode }) => {
  const [state, setStateValue] = useState<StudioState>(initialState);
  const versionRef = useRef<number>(0);

  const setStudioState = useCallback((newState: Partial<StudioState>) => {
    setStateValue((prev) => {
      const updated = { ...prev, ...newState };

      if (newState.appMetadata) {
        updated.appMetadata = { ...prev.appMetadata, ...newState.appMetadata };
      }
      if (newState.networkConfig) {
        updated.networkConfig = { ...prev.networkConfig, ...newState.networkConfig };
      }
      if (newState.appGoal) {
        updated.appGoal = { ...prev.appGoal, ...newState.appGoal };
      }
      if (newState.step2Data) {
        updated.step2Data = { ...prev.step2Data, ...newState.step2Data };
      }
      if (typeof newState.blueprintVersion === 'number') {
        versionRef.current = newState.blueprintVersion;
      }

      return updated;
    });
  }, []);

  const saveDraftToApi = useCallback(
    async (step: number, payload: unknown, overrideProjectId?: string, expectedVersionOverride?: number) => {
      const pid = overrideProjectId || state.projectId;
      if (!pid || pid === 'local') return false;
      try {
        const res = await fetch(`/api/projects/${encodeURIComponent(pid)}/draft`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ step, payload, expectedVersion: expectedVersionOverride ?? versionRef.current }),
        });
        if (res.status === 409) {
          const conflict = (await res.json().catch(() => ({}))) as { currentVersion?: number; error?: { fix?: string } };
          const latest = typeof conflict.currentVersion === 'number' ? conflict.currentVersion : versionRef.current + 1;
          setStateValue((prev) => ({
            ...prev,
            draftSaveError: conflict.error?.fix ?? `A newer project version (${latest}) exists. Reload the project and reapply your changes.`,
          }));
          return false;
        }
        if (res.ok) {
          const json = (await res.json().catch(() => ({}))) as { version?: number };
          if (typeof json.version === 'number') {
            versionRef.current = json.version;
            setStateValue((prev) => ({ ...prev, blueprintVersion: json.version!, draftSaveError: undefined }));
          }
          return true;
        } else {
          setStateValue((prev) => ({ ...prev, draftSaveError: 'The project draft could not be saved. Retry after checking the connection.' }));
          return false;
        }
      } catch {
        setStateValue((prev) => ({ ...prev, draftSaveError: 'The project draft could not be saved. Retry after checking the connection.' }));
        return false;
      }
    },
    [state.projectId]
  );

  const loadProjectFromApi = useCallback(async (pid: string) => {
    if (!pid || pid === 'local') return;
    try {
      const [unified, draftRes] = await Promise.all([
        loadUnifiedProjectState(pid),
        fetch(`/api/projects/${encodeURIComponent(pid)}/draft`),
      ]);
      const patch: Partial<StudioState> = { projectId: pid, draftSaveError: undefined };
      const proj = unified.project;
      if (!proj || !unified.blueprint) throw new Error('The saved project or Blueprint could not be loaded.');
      if (proj?.projectType === 'dapp' || proj?.projectType === 'blockchain') {
        patch.projectType = proj.projectType;
      }
      if (unified.buildState?.disclosureLevel) {
        patch.disclosureLevel = unified.buildState.disclosureLevel;
      }
      if (typeof unified.blueprintVersion === 'number') {
        versionRef.current = unified.blueprintVersion;
        patch.blueprintVersion = unified.blueprintVersion;
      }
      if (draftRes.ok) {
        const dJson = (await draftRes.json().catch(() => ({}))) as { draft?: { data?: { payload?: any } }; version?: number };
        if (typeof dJson.version === 'number') {
          versionRef.current = dJson.version;
          patch.blueprintVersion = dJson.version;
        }
        const payload = dJson?.draft?.data?.payload;
        if (payload && typeof payload === 'object') {
          if (Array.isArray(payload.selectedModules)) patch.selectedModules = payload.selectedModules;
          if (payload.step1Graph) patch.step1Graph = payload.step1Graph;
          if (payload.step2Data) patch.step2Data = payload.step2Data;
          if (payload.step3Economics) patch.step3Economics = payload.step3Economics;
          if (payload.dcfAnswers) patch.dcfAnswers = payload.dcfAnswers;
          if (payload.chainConfig) patch.chainConfig = payload.chainConfig;
          if (typeof payload.targetRpcUrl === 'string') patch.targetRpcUrl = payload.targetRpcUrl;
        }
      }
      if (unified.blueprint) {
        if (Array.isArray(unified.blueprint.modules) && (unified.blueprint.modules.length > 0 || !patch.selectedModules?.length)) {
          patch.selectedModules = unified.blueprint.modules
            .map((module: { id?: unknown }) => module.id)
            .filter((id: unknown): id is string => typeof id === 'string');
        }
        if (Array.isArray(unified.blueprint.outcomes)) {
          patch.selectedOutcomes = unified.blueprint.outcomes
            .map((outcome: { id?: unknown }) => outcome.id)
            .filter((id: unknown): id is string => typeof id === 'string');
        }
        if (Array.isArray(unified.blueprint.graph?.nodes)) {
          patch.step1Graph = {
            nodes: unified.blueprint.graph.nodes,
            edges: Array.isArray(unified.blueprint.graph.edges) ? unified.blueprint.graph.edges : [],
          };
        }
        if (Array.isArray(unified.blueprint.modules) && unified.blueprint.modules.length > 0) {
          const nodes = unified.blueprint.modules.map((module: { id: string; name?: string; params?: Record<string, unknown> }, index: number) => ({
            id: typeof module.params?.nodeId === 'string' ? module.params.nodeId : `n_${module.id}`,
            type: 'module',
            position: {
              x: typeof module.params?.x === 'number' ? module.params.x : 120 + (index % 3) * 300,
              y: typeof module.params?.y === 'number' ? module.params.y : 120 + Math.floor(index / 3) * 190,
            },
            data: { moduleId: module.id, title: module.name ?? module.id },
          }));
          const nodeByModule = new Map(nodes.map((node: { id: string; data: { moduleId: string } }) => [node.data.moduleId, node.id]));
          const edges = (Array.isArray(unified.blueprint.links) ? unified.blueprint.links : [])
            .filter((link: { source?: string; target?: string }) => nodeByModule.has(link.source ?? '') && nodeByModule.has(link.target ?? ''))
            .map((link: { source: string; target: string; kind?: string }, index: number) => ({
              id: `e_${index}_${link.source}_${link.target}`,
              source: nodeByModule.get(link.source),
              target: nodeByModule.get(link.target),
              data: { rel: link.kind ?? 'requires' },
            }));
          patch.step1Graph = { nodes, edges };
        }
        if (Array.isArray(unified.blueprint.collections) && unified.blueprint.collections.length > 0) {
          const moduleEntities: Record<string, any[]> = {};
          for (const collection of unified.blueprint.collections) {
            if (typeof collection.name !== 'string') continue;
            const moduleId = typeof collection.moduleId === 'string' ? collection.moduleId : '_custom';
            const fields = (Array.isArray(collection.fields) ? collection.fields : []).map((field: any) => ({
              id: `${collection.name}.${field.name}`,
              name: field.name,
              type: field.kind === 'text' ? 'string' : field.kind === 'integer' ? 'int' : field.kind,
              scale: field.kind === 'decimal' && Number.isInteger(field.scale) ? field.scale : undefined,
              storage: 'database',
              required: field.required === true,
              unique: field.unique === true,
              indexed: Array.isArray(collection.secondaryIndexes) && collection.secondaryIndexes.includes(field.name),
              encrypted: field.private === true,
            }));
            (moduleEntities[moduleId] ??= []).push({
              id: collection.name,
              name: collection.name,
              fields,
              privacyClass: collection.privacyClass ?? 'open',
              purpose: collection.purpose,
              retentionDays: typeof collection.retention === 'string' ? Number.parseInt(collection.retention, 10) || undefined : undefined,
              personalData: collection.personalData === true,
              lawfulBasis: collection.lawfulBasis,
              consentTracking: typeof collection.consentTracking === 'string' ? collection.consentTracking : '',
              erasureRule: collection.erasureRule,
              keyHolders: Array.isArray(collection.keyHolders) ? collection.keyHolders : [],
              commitmentField: collection.commitmentField,
              locatorField: collection.locatorField,
            });
          }
          patch.step2Data = { ...patch.step2Data, moduleEntities, entities: Object.values(moduleEntities).flat() };
        }
        if (unified.blueprint.economics && typeof unified.blueprint.economics === 'object') {
          const economics = unified.blueprint.economics as Record<string, any>;
          const storedRevenue = economics.revenue && typeof economics.revenue === 'object' ? economics.revenue : {};
          const revenue = { ...storedRevenue };
          if (typeof revenue.meteredRateMinorUnits === 'number' && typeof revenue.meteredRateScale === 'number') {
            revenue.meteredRate = revenue.meteredRateMinorUnits / (10 ** revenue.meteredRateScale);
          }
          patch.step3Economics = {
            ...patch.step3Economics,
            revenue,
            payments: economics.payments ?? {},
            compliance: unified.blueprint.governance?.compliance ?? {},
            selectedProfileId: unified.blueprint.governance?.profileId,
            dcfDeclarations: unified.blueprint.governance?.dcfDeclarations ?? patch.dcfAnswers,
          };
        }
        if (unified.blueprint.governance?.dcfDeclarations) {
          patch.dcfAnswers = unified.blueprint.governance.dcfDeclarations;
        }
      }
      setStudioState(patch);
    } catch (error) {
      setStudioState({ draftSaveError: error instanceof Error ? error.message : 'The saved project could not be loaded.' });
    }
  }, [setStudioState]);

  return (
    <StudioContext.Provider value={{ ...state, setStudioState, saveDraftToApi, loadProjectFromApi }}>
      {children}
    </StudioContext.Provider>
  );
};

export const useStudio = () => {
  const context = useContext(StudioContext);
  if (!context) throw new Error('useStudio must be used within a StudioProvider');
  return context;
};
