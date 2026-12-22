'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

export type DashboardProject = {
  id: string;
  name: string;
  slug: string;
  status: string;
  projectType: string;
  blueprint?: any;
  blueprintJson?: string;
  buildStateJson?: string;
};

type DashboardProjectContextValue = {
  projects: DashboardProject[];
  selectedProjectId: string; // 'all' or project.id
  setSelectedProjectId: (id: string) => void;
  selectedProject: DashboardProject | null;
  selectedDeploymentId: string | null;
  selectedRpcUrl: string | null;
  refreshProjects: () => Promise<void>;
};

const DashboardProjectContext = createContext<DashboardProjectContextValue>({
  projects: [],
  selectedProjectId: 'all',
  setSelectedProjectId: () => {},
  selectedProject: null,
  selectedDeploymentId: null,
  selectedRpcUrl: null,
  refreshProjects: async () => {},
});

export function DashboardProjectProvider({ children }: { children: React.ReactNode }) {
  const [projects, setProjects] = useState<DashboardProject[]>([]);
  const [selectedProjectId, setSelectedProjectIdState] = useState<string>('all');

  const refreshProjects = useCallback(async () => {
    try {
      const res = await fetch('/api/projects');
      if (!res.ok) return;
      const j = await res.json();
      if (Array.isArray(j?.projects)) {
        setProjects(j.projects);
      }
    } catch {}
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const paramProject = new URLSearchParams(window.location.search).get('project');
      if (paramProject) setSelectedProjectIdState(paramProject);
    }
    refreshProjects();
  }, [refreshProjects]);

  const setSelectedProjectId = useCallback((id: string) => {
    setSelectedProjectIdState(id);
  }, []);

  const selectedProject =
    selectedProjectId !== 'all'
      ? projects.find((p) => p.id === selectedProjectId) ?? null
      : null;

  let selectedDeploymentId: string | null = null;
  let selectedRpcUrl: string | null = null;
  let hasChainState = false;
  if (selectedProject?.buildStateJson) {
    try {
      const state = JSON.parse(selectedProject.buildStateJson) as { chainDeployment?: { status?: string; deploymentId?: string; rpcUrl?: string } };
      hasChainState = Boolean(state.chainDeployment);
      if (state.chainDeployment?.status === 'active') {
        selectedDeploymentId = state.chainDeployment.deploymentId || null;
        selectedRpcUrl = state.chainDeployment.rpcUrl || null;
      }
    } catch {}
  }
  if (selectedProject?.blueprintJson || selectedProject?.blueprint) {
    try {
      const bp =
        selectedProject.blueprintJson
          ? JSON.parse(selectedProject.blueprintJson)
          : typeof selectedProject.blueprint === 'string'
            ? JSON.parse(selectedProject.blueprint)
            : selectedProject.blueprint;
      if (!hasChainState && bp?.deploymentId) selectedDeploymentId = String(bp.deploymentId);
      if (!hasChainState && bp?.rpcUrl) selectedRpcUrl = String(bp.rpcUrl);
    } catch {}
  }

  return (
    <DashboardProjectContext.Provider
      value={{
        projects,
        selectedProjectId,
        setSelectedProjectId,
        selectedProject,
        selectedDeploymentId,
        selectedRpcUrl,
        refreshProjects,
      }}
    >
      {children}
    </DashboardProjectContext.Provider>
  );
}

export function useDashboardProject() {
  return useContext(DashboardProjectContext);
}
