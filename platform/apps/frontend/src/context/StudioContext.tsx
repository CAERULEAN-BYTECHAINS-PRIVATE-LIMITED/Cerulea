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

  // API-backed Blueprint & step drafts with optimistic concurrency (STU-163..164)
  blueprintVersion: number;
  step1Graph?: { nodes: any[]; edges: any[] } | null;
  step2Data?: {
    entities?: any[];
    accessManifests?: Record<string, { reads: string[]; writes: string[]; txClass: string }>;
    permissions?: Record<string, any>;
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
  saveDraftToApi: (step: number, payload: unknown, overrideProjectId?: string) => Promise<void>;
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
    async (step: number, payload: unknown, overrideProjectId?: string) => {
      const pid = overrideProjectId || state.projectId;
      if (!pid || pid === 'local') return;
      try {
        const res = await fetch(`/api/projects/${encodeURIComponent(pid)}/draft`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ step, payload, expectedVersion: versionRef.current }),
        });
        if (res.status === 409) {
          const conflict = (await res.json().catch(() => ({}))) as { currentVersion?: number };
          const latest = typeof conflict.currentVersion === 'number' ? conflict.currentVersion : versionRef.current + 1;
          versionRef.current = latest;
          const retry = await fetch(`/api/projects/${encodeURIComponent(pid)}/draft`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ step, payload, expectedVersion: latest }),
          });
          if (retry.ok) {
            const retryJson = (await retry.json().catch(() => ({}))) as { version?: number };
            if (typeof retryJson.version === 'number') {
              versionRef.current = retryJson.version;
              setStateValue((prev) => ({ ...prev, blueprintVersion: retryJson.version! }));
            }
          }
          return;
        }
        if (res.ok) {
          const json = (await res.json().catch(() => ({}))) as { version?: number };
          if (typeof json.version === 'number') {
            versionRef.current = json.version;
            setStateValue((prev) => ({ ...prev, blueprintVersion: json.version! }));
          }
        }
      } catch {
        // Network failure leaves in-memory state intact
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
      const patch: Partial<StudioState> = { projectId: pid };
      const proj = unified.project;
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
      setStudioState(patch);
    } catch {
      // Ignore network load errors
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
