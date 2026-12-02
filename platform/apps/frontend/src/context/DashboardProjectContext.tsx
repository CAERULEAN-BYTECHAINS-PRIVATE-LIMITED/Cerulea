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
  refreshProjects: () => Promise<void>;
};

const DashboardProjectContext = createContext<DashboardProjectContextValue>({
  projects: [],
  selectedProjectId: 'all',
  setSelectedProjectId: () => {},
  selectedProject: null,
  selectedDeploymentId: null,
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
    } catch {}
  }, []);

  const selectedProject =
    selectedProjectId !== 'all'
      ? projects.find((p) => p.id === selectedProjectId) ?? null
      : null;

  let selectedDeploymentId: string | null = null;
  if (selectedProject?.blueprint) {
    try {
      const bp =
        typeof selectedProject.blueprint === 'string'
          ? JSON.parse(selectedProject.blueprint)
          : selectedProject.blueprint;
      if (bp?.deploymentId) selectedDeploymentId = String(bp.deploymentId);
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
