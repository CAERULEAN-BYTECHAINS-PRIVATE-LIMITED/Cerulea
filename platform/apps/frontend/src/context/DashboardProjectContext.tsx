'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

export type DashboardProject = {
  id: string;
  name: string;
  slug: string;
  status: string;
  projectType: string;
  blueprint?: any;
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
    try {
      const saved = localStorage.getItem('cerulea.dashboardProjectId');
      if (saved) setSelectedProjectIdState(saved);
    } catch {}
    refreshProjects();
  }, [refreshProjects]);

  const setSelectedProjectId = useCallback((id: string) => {
    setSelectedProjectIdState(id);
    try {
      localStorage.setItem('cerulea.dashboardProjectId', id);
      const proj = id !== 'all' ? projects.find((p) => p.id === id) : null;
      const bp = proj?.blueprint
        ? typeof proj.blueprint === 'string'
          ? JSON.parse(proj.blueprint)
          : proj.blueprint
        : null;
      if (bp?.rpcUrl) {
        localStorage.setItem('cerulea.dashboardRpcUrl', String(bp.rpcUrl));
      } else {
        localStorage.removeItem('cerulea.dashboardRpcUrl');
      }
    } catch {}
  }, [projects]);

  const selectedProject =
    selectedProjectId !== 'all'
      ? projects.find((p) => p.id === selectedProjectId) ?? null
      : null;

  let selectedDeploymentId: string | null = null;
  let selectedRpcUrl: string | null = null;
  if (selectedProject?.blueprint) {
    try {
      const bp =
        typeof selectedProject.blueprint === 'string'
          ? JSON.parse(selectedProject.blueprint)
          : selectedProject.blueprint;
      if (bp?.deploymentId) selectedDeploymentId = String(bp.deploymentId);
      if (bp?.rpcUrl) selectedRpcUrl = String(bp.rpcUrl);
    } catch {}
  }

  useEffect(() => {
    try {
      if (selectedRpcUrl) {
        localStorage.setItem('cerulea.dashboardRpcUrl', selectedRpcUrl);
      } else {
        localStorage.removeItem('cerulea.dashboardRpcUrl');
      }
    } catch {}
  }, [selectedRpcUrl]);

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
