'use client';

import React, { Component, ErrorInfo, useEffect, useMemo, useState, useCallback, Suspense } from 'react';
import { Alert, Box, Container, Stack, Typography, Paper, Button, Fab, List, ListItemButton, ListItemText, Divider, Select, MenuItem, Chip, Avatar, Menu } from '@mui/material';
import HexagonOutlinedIcon from '@mui/icons-material/HexagonOutlined';
import FolderOpenIcon from '@mui/icons-material/FolderOpen';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import RadioButtonUncheckedIcon from '@mui/icons-material/RadioButtonUnchecked';
import { alpha } from '@mui/material/styles';
import { signOut, useSession } from 'next-auth/react';
import { ALL_STEPS, StepMeta } from './StepRegistry';
import { useStudio } from '@/context/StudioContext';
import { useAutoSave } from '@/lib/useAutoSave';
import dynamic from 'next/dynamic';
import ProjectPicker from '@/components/studio/ProjectPicker';
import {
  type Division,
  getDivisionProjectType,
  isDivision,
  resolveDivisionFromPath,
} from '@/lib/division';

const SmartContractsScreen = dynamic(() => import('@/components/SmartContractsScreen'), { ssr: false });
const BlueprintDocumentEditor = dynamic(() => import('@/components/studio/BlueprintDocumentEditor'), { ssr: false });

/* ---- Error Boundary so a broken step shows an error, not a blank page ---- */
class StepErrorBoundary extends Component<
  { children: React.ReactNode; stepLabel: string },
  { hasError: boolean; error?: Error }
> {
  constructor(props: any) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[StudioShell] Step render error:', error, info);
  }
  render() {
    if (this.state.hasError) {
      return (
        <Box sx={{ p: 4, textAlign: 'center' }}>
          <Typography variant="h6" color="error" gutterBottom>
            {this.props.stepLabel} could not be displayed
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Select Retry to reload {this.props.stepLabel}. Your saved project data in Cerulea APIs is unaffected, and the rest of Studio remains available.
          </Typography>
          <Button variant="outlined" onClick={() => this.setState({ hasError: false })}>
            Retry
          </Button>
        </Box>
      );
    }
    return this.props.children;
  }
}

// Props passed to each step component
type StepProps = {
  goNext: () => void;
  goPrev: () => void;
  projectId: string | null;
};

// Utility to detect a React component export
const isComponentType = (x: any): x is React.ComponentType<any> =>
  typeof x === 'function' ||
  (x &&
    typeof x === 'object' &&
    (x.$$typeof === (Symbol as any).for('react.memo') ||
      x.$$typeof === (Symbol as any).for('react.forward_ref')));

function BrokenStep({ meta, mod }: { meta: StepMeta; mod: any }) {
  return (
    <Paper sx={{ p: 2, border: '1px solid', borderColor: 'error.main', background: (t) => t.palette.error.light + '22' }}>
      <Typography variant="h6" color="error" gutterBottom>
        Step “{meta.label}” isn’t exporting a React component
      </Typography>
      <Typography sx={{ mb: 1 }}>
        File loaded for this step, but no component export was found.
        <br />
        Add <code>export default function YourStep() {'{'} return (&lt;.../&gt;); {'}'}</code>
      </Typography>
      <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', fontFamily: 'ui-monospace, Menlo, monospace' }}>
        Module export keys: {JSON.stringify(Object.keys(mod || {}), null, 2)}
      </Typography>
    </Paper>
  );
}

// Lazy wrapper that uses StepMeta.loader()
function makeLazy(meta: StepMeta): React.LazyExoticComponent<React.ComponentType<StepProps>> {
  return React.lazy(async (): Promise<{ default: React.ComponentType<StepProps> }> => {
    try {
      const mod = await meta.loader();
      const candidates: any[] = [
        mod?.default,
        mod?.Page,
        mod?.Component,
        mod?.Step,
        ...Object.values(mod ?? {}),
      ];
      let picked = candidates.find(isComponentType);
      if (!picked && React.isValidElement(mod?.default)) {
        const node = mod.default as React.ReactElement;
        picked = function WrappedNode() {
          return node;
        };
      }
      if (!picked) return { default: () => <BrokenStep meta={meta} mod={mod} /> };
      return { default: picked as React.ComponentType<any> };
    } catch {
      return {
        default: () => (
          <Paper sx={{ p: 2, border: '1px solid', borderColor: 'error.main' }}>
            <Typography variant="h6" color="error" gutterBottom>
              Failed to load step “{meta.label}”
            </Typography>
            <Typography variant="body2">Check the import path in StepRegistry for this step.</Typography>
          </Paper>
        ),
      };
    }
  });
}

export default function StudioShell({
  initialStep = 0,
  initialProjectId = null,
}: {
  initialStep?: number;
  initialProjectId?: string | null;
}) {
  const studio = useStudio();
  const { projectType, disclosureLevel } = studio;
  const [blueprintDocOpen, setBlueprintDocOpen] = useState(false);

  const setDisclosureLevel = useCallback(
    (nextLevel: 'template' | 'outcomes' | 'designer' | 'blueprint') => {
      studio.setStudioState({ disclosureLevel: nextLevel });
      if (nextLevel !== 'blueprint') setBlueprintDocOpen(false);
      const pid = studio.projectId || initialProjectId;
      if (pid) {
        fetch(`/api/projects/${encodeURIComponent(pid)}/build-state`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ disclosureLevel: nextLevel }),
        }).catch(() => {});
      }
    },
    [studio, initialProjectId],
  );

  // Build the workflow filtered by projectType AND disclosureLevel (STU-124 - STU-129):
  const currentWorkflow = useMemo(() => {
    const base = !projectType
      ? ALL_STEPS.filter((s) => s.path === 'common')
      : ALL_STEPS.filter((s) => s.path === projectType || s.path === 'common');
    if (disclosureLevel === 'template') {
      return base.filter((s) => s.id === 0 || s.id === 5 || s.id === 6);
    }
    if (disclosureLevel === 'outcomes') {
      return base.filter((s) => s.id !== 2);
    }
    return base;
  }, [projectType, disclosureLevel]);

  const [stepIndex, setStepIndex] = useState(() => {
    if (typeof window !== 'undefined') {
      const sp = new URLSearchParams(window.location.search);
      const stepParam = sp.get('step');
      if (stepParam !== null && Number.isFinite(Number(stepParam))) {
        return Math.max(0, Math.min(Number(stepParam), currentWorkflow.length - 1));
      }
      if (sp.get('project')) {
        return Math.min(1, currentWorkflow.length - 1);
      }
    }
    return Math.max(0, Math.min(initialStep, currentWorkflow.length - 1));
  });
  const [projectId, setProjectId] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      return new URLSearchParams(window.location.search).get('project') || initialProjectId;
    }
    return initialProjectId;
  });
  const { data: session } = useSession();
  const activeDivision: Division | null = useMemo(() => {
    if (typeof window === 'undefined') return null;
    const sp = new URLSearchParams(window.location.search);
    const qDiv = sp.get('division');
    if (isDivision(qDiv)) return qDiv;
    const pDiv = resolveDivisionFromPath(window.location.pathname);
    if (pDiv) return pDiv;
    const m = document.cookie.match(/(?:^|;\s*)cerulea_division=([^;]+)/);
    const cDiv = m ? decodeURIComponent(m[1]) : null;
    return isDivision(cDiv) ? cDiv : null;
  }, []);
  const [showPicker, setShowPicker] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const sp = new URLSearchParams(window.location.search);
    return !sp.get('project') && !sp.get('new') && !sp.get('step') && !initialProjectId;
  });
  const [contractsOpen, setContractsOpen] = useState(false);
  const [accountMenuAnchor, setAccountMenuAnchor] = useState<null | HTMLElement>(null);
  const [completedSteps, setCompletedSteps] = useState<Record<number, boolean>>({});
  const [language, setLanguage] = useState<string>(() => {
    try {
      return (typeof window !== 'undefined' ? localStorage.getItem('cerulea.language') : null) || 'en';
    } catch {
      return 'en';
    }
  });

  // Hydrate saved project when opening ?project=<id> or refreshing
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sp = new URLSearchParams(window.location.search);
    const urlProjectId = sp.get('project') || projectId;
    if (!urlProjectId) return;

    setProjectId(urlProjectId);
    void studio.loadProjectFromApi(urlProjectId);

    fetch(`/api/projects/${urlProjectId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        const proj = data?.project;
        if (!proj) return;
        const bp = typeof proj.blueprint === 'string' ? JSON.parse(proj.blueprint) : proj.blueprint;
        const modules = Array.isArray(bp?.modules) ? bp.modules : [];
        studio.setStudioState({
          projectId: urlProjectId,
          projectType: proj.projectType || 'dapp',
          selectedModules: modules,
          ...(bp?.graph ? { step1Graph: bp.graph } : {}),
          appMetadata: {
            appName: proj.name || '',
            appDescription: proj.description || '',
          },
        });

        // STU-126: Enterprise & Government open at Designer; Dapps from a template at Template, otherwise Outcomes
        const storedLevel = proj.buildState?.disclosureLevel;
        const resolvedLevel: 'template' | 'outcomes' | 'designer' | 'blueprint' =
          storedLevel === 'template' || storedLevel === 'outcomes' || storedLevel === 'designer' || storedLevel === 'blueprint'
            ? storedLevel
            : activeDivision === 'enterprise' || activeDivision === 'govt'
            ? 'designer'
            : bp?.templateId || proj.templateId
            ? 'template'
            : 'outcomes';
        studio.setStudioState({ disclosureLevel: resolvedLevel });

        // STU-025: Read completion marks from build state and open at first unfinished area
        const flags = proj.buildState?.stepFlags as Record<string, boolean> | undefined;
        const doneMap: Record<number, boolean> = {
          1: Boolean(flags?.foundation ?? (proj.name && proj.name.length >= 3)),
          2: Boolean(flags?.blueprint ?? modules.length > 0),
          3: Boolean(
            flags?.schema ??
              (Array.isArray(bp?.collections) &&
                bp.collections.length > 0 &&
                Array.isArray(bp?.permissions) &&
                bp.permissions.length > 0)
          ),
          4: Boolean(flags?.economics ?? Boolean(bp?.governance && Object.keys(bp.governance).length > 0)),
          5: Boolean(flags?.integrations ?? (Array.isArray(bp?.integrations) && bp.integrations.length > 0)),
          6: Boolean(flags?.deploy ?? proj.status === 'deployed'),
        };
        setCompletedSteps(doneMap);

        if (!sp.get('step')) {
          const firstUnfinished = [1, 2, 3, 4, 5, 6].find((n) => !doneMap[n]);
          if (firstUnfinished !== undefined) {
            const targetIdx = currentWorkflow.findIndex((s) => s.stepNumber === firstUnfinished);
            setStepIndex(targetIdx >= 0 ? targetIdx : 0);
          } else if (typeof proj.currentStep === 'number' && Number.isFinite(proj.currentStep)) {
            setStepIndex(Math.max(0, Math.min(currentWorkflow.length - 1, proj.currentStep)));
          }
        }
      })
      .catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Clamp index if workflow changes
  useEffect(() => {
    if (stepIndex > currentWorkflow.length - 1) {
      setStepIndex(Math.max(0, currentWorkflow.length - 1));
    }
  }, [currentWorkflow.length, stepIndex]);

  const TOTAL_STEPS = currentWorkflow.length;
  const step = currentWorkflow[stepIndex];
  const StepView = useMemo(() => makeLazy(step), [step]);

  // Navigation (no shell buttons; kept for page-level use + keyboard)
  const goToStep = useCallback((nextIndex: number) => {
    const clamped = Math.max(0, Math.min(TOTAL_STEPS - 1, nextIndex));
    setStepIndex(clamped);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('step', String(clamped));
      window.history.pushState({ studioStep: clamped }, '', url.toString());
    }
    if (projectId) {
      fetch(`/api/projects/${projectId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lastStep: clamped }),
      }).catch(() => {});
    }
  }, [TOTAL_STEPS, projectId]);

  const goPrev = useCallback(() => goToStep(stepIndex - 1), [goToStep, stepIndex]);
  const goNext = useCallback(() => goToStep(stepIndex + 1), [goToStep, stepIndex]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPopState = (e: PopStateEvent) => {
      const stateStep = typeof e.state?.studioStep === 'number' ? e.state.studioStep : null;
      const paramStep = new URLSearchParams(window.location.search).get('step');
      const parsed = stateStep ?? (paramStep !== null ? Number(paramStep) : 0);
      if (Number.isFinite(parsed)) {
        setStepIndex(Math.max(0, Math.min(TOTAL_STEPS - 1, parsed)));
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [TOTAL_STEPS]);

  // STU-028: Keyboard nav ignores text inputs so typing never jumps steps
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'ArrowLeft') goPrev();
      if (e.key === 'ArrowRight') goNext();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goPrev, goNext]);

  // STU-029: Autosave snapshot targets Cerulea APIs with 300ms debounce
  const projectSnapshot = useMemo(
    () => ({
      ...studio,
      disclosureLevel,
      selectedModules: (studio as any).selectedModules || [],
      logicFlow: (studio as any).logicFlow || {},
      customDataSchemas: (studio as any).customDataSchemas || [],
      accessControls: (studio as any).accessControls || {},
      aiConfigs: (studio as any).aiConfigs || [],
      uiBuilder: (studio as any).uiBuilder || {},
      __v: 1,
    }),
    [studio, disclosureLevel]
  );

  const { status } = useAutoSave({
    projectId: projectId ?? 'local',
    stepCode: 'project',
    debounceMs: 300,
    data: projectSnapshot,
    remote: projectId
      ? {
          url: `/api/projects/${encodeURIComponent(projectId)}/draft`,
          method: 'PUT',
          body: (payload) => ({ data: payload, step: step?.stepNumber ?? 1 }),
        }
      : null,
  });

  const allStepsComplete = useMemo(
    () => [1, 2, 3, 4, 5, 6].every((n) => Boolean(completedSteps[n])),
    [completedSteps],
  );

  const statusText =
    status === 'saving'
      ? 'Saving…'
      : status === 'saved'
      ? 'Saved'
      : status === 'error'
      ? 'Save failed'
      : 'Idle';

  return (
    <Box sx={{ minHeight: 'calc(100vh - 64px)', display: 'flex', flexDirection: 'column' }}>
      {/* Smart Contracts Overlay */}
      {contractsOpen && (
        <Box
          sx={{
            position: 'fixed',
            inset: 0,
            top: 64,
            zIndex: 1400,
            bgcolor: 'background.default',
            overflow: 'auto',
          }}
        >
          <SmartContractsScreen
            onClose={() => setContractsOpen(false)}
            onGoToBlueprint={() => { setContractsOpen(false); setStepIndex(1); }}
          />
        </Box>
      )}

      {/* Floating Smart Contracts Button (mobile only — desktop uses 220px sidebar) */}
      <Fab
        variant="extended"
        size="small"
        onClick={() => setContractsOpen((o) => !o)}
        sx={{
          display: { xs: 'inline-flex', md: 'none' },
          position: 'fixed',
          bottom: 32,
          left: 24,
          zIndex: 1302,
          bgcolor: contractsOpen ? 'primary.main' : 'background.paper',
          color: contractsOpen ? 'white' : 'primary.main',
          border: (t) => `1px solid ${alpha(t.palette.primary.main, 0.5)}`,
          boxShadow: (t) => `0 4px 24px ${alpha(t.palette.primary.main, 0.3)}`,
          fontWeight: 700,
          fontSize: '0.72rem',
          letterSpacing: 0.4,
          gap: 0.75,
          px: 2,
          '&:hover': { bgcolor: 'primary.main', color: 'white' },
        }}
      >
        <HexagonOutlinedIcon sx={{ fontSize: 16 }} />
        Smart Contracts
      </Fab>

      <Box sx={{ flex: 1, display: 'flex', minHeight: 0 }}>
        {showPicker ? (
          <Box sx={{ flex: 1, overflowY: 'auto' }}>
            <ProjectPicker
              division={activeDivision}
              onOpenProject={(id) => {
                if (typeof window !== 'undefined') {
                  const url = new URL(window.location.href);
                  url.searchParams.set('project', id);
                  window.history.pushState({}, '', url.toString());
                }
                setProjectId(id);
                setShowPicker(false);
                void studio.loadProjectFromApi(id);
              }}
              onStartNewProject={(presetTrack) => {
                const track =
                  activeDivision === 'govt'
                    ? 'blockchain'
                    : presetTrack || (activeDivision ? getDivisionProjectType(activeDivision) : undefined);
                if (track) {
                  studio.setStudioState({ projectType: track });
                }
                setStepIndex(0);
                setShowPicker(false);
              }}
            />
          </Box>
        ) : (
          <>
        {/* 220px Left Stitch Studio Sidebar (STU-022 - STU-031, STU-124 - STU-129) */}
        <Box
          component="aside"
          sx={{
            display: { xs: 'none', md: 'flex' },
            flexDirection: 'column',
            width: 220,
            flexShrink: 0,
            borderRight: '1px solid var(--c-outline-variant)',
            bgcolor: 'var(--c-surface-low)',
            p: 1.5,
            gap: 1.5,
          }}
        >
          <Button
            variant="text"
            size="small"
            startIcon={<FolderOpenIcon fontSize="small" />}
            onClick={() => setShowPicker(true)}
            sx={{
              borderRadius: '8px',
              justifyContent: 'flex-start',
              fontWeight: 600,
              color: 'var(--c-on-surface)',
              px: 1.5,
              py: 1,
              '&:hover': { bgcolor: 'var(--c-surface-container)' },
            }}
          >
            My Projects
          </Button>

          <Divider sx={{ borderColor: 'var(--c-outline-variant)' }} />

          <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ px: 1 }}>
            <Typography
              variant="overline"
              fontWeight={600}
              sx={{ fontSize: '0.6875rem', color: 'var(--c-on-surface-variant)', textTransform: 'none', letterSpacing: '0.2px' }}
            >
              Project steps
            </Typography>
            {allStepsComplete && (
              <Chip label="Workspace" size="small" color="success" sx={{ height: 18, fontSize: '0.6rem', fontWeight: 700 }} />
            )}
          </Stack>

          <List dense sx={{ p: 0, flex: 1, overflowY: 'auto' }}>
            {(() => {
              // Group 7 registry entries into the 6 production steps (STU-023)
              const groupedSteps: Array<{ stepNumber: number; label: string; targetIdx: number; subSteps?: Array<{ label: string; targetIdx?: number }> }> = [];
              const seen = new Set<number>();
              currentWorkflow.forEach((s, idx) => {
                if (seen.has(s.stepNumber)) {
                  const existing = groupedSteps.find((g) => g.stepNumber === s.stepNumber);
                  if (existing && s.id === 6) {
                    existing.subSteps = [
                      { label: 'Interface builder', targetIdx: existing.targetIdx },
                      { label: 'Verify and deploy', targetIdx: idx },
                    ];
                  }
                  return;
                }
                seen.add(s.stepNumber);
                const visibleSubSteps =
                  s.stepNumber === 1 && s.subSteps
                    ? s.subSteps
                        .filter((sub) => !(activeDivision && sub.hideInDivision))
                        .map((sub) => ({ label: sub.label }))
                    : s.stepNumber === 6
                    ? [{ label: 'Interface builder', targetIdx: idx }]
                    : undefined;
                groupedSteps.push({
                  stepNumber: s.stepNumber,
                  label: s.label,
                  targetIdx: idx,
                  subSteps: visibleSubSteps,
                });
              });

              const currentStepNum = step?.stepNumber ?? 1;

              return groupedSteps.map((g) => {
                const isActive = currentStepNum === g.stepNumber;
                const isDone = Boolean(completedSteps[g.stepNumber]);
                const isFuture = !allStepsComplete && !isDone && g.stepNumber > currentStepNum;

                return (
                  <Box key={g.stepNumber} sx={{ mb: 0.5, opacity: isFuture ? 0.65 : 1 }}>
                    <ListItemButton
                      selected={isActive}
                      onClick={() => setStepIndex(g.targetIdx)}
                      sx={{
                        borderRadius: '8px',
                        py: 0.85,
                        px: 1.25,
                        gap: 1,
                        bgcolor: isActive ? 'var(--c-primary) !important' : 'transparent',
                        color: isActive ? 'var(--c-on-primary)' : 'var(--c-on-surface)',
                        '&:hover': {
                          bgcolor: isActive ? 'var(--c-primary)' : 'var(--c-surface-container)',
                        },
                      }}
                    >
                      {isDone ? (
                        <CheckCircleIcon
                          sx={{
                            fontSize: 16,
                            flexShrink: 0,
                            color: isActive ? 'var(--c-on-primary)' : '#30B700',
                          }}
                        />
                      ) : (
                        <RadioButtonUncheckedIcon
                          sx={{
                            fontSize: 16,
                            flexShrink: 0,
                            color: isActive ? 'var(--c-on-primary)' : 'var(--c-on-surface-variant)',
                          }}
                        />
                      )}
                      <ListItemText
                        primary={g.label}
                        secondary={`Step ${g.stepNumber}`}
                        primaryTypographyProps={{
                          fontSize: '0.78rem',
                          fontWeight: isActive ? 700 : 600,
                          noWrap: true,
                          color: isActive ? 'var(--c-on-primary)' : 'var(--c-on-surface)',
                        }}
                        secondaryTypographyProps={{
                          fontSize: '0.65rem',
                          lineHeight: 1.1,
                          color: isActive ? 'var(--c-on-primary)' : 'var(--c-on-surface-variant)',
                          sx: { opacity: isActive ? 0.9 : 1 },
                        }}
                      />
                    </ListItemButton>

                    {g.subSteps && (isActive || g.stepNumber === 6) && (
                      <Stack spacing={0.25} sx={{ pl: 3.5, pr: 0.5, mt: 0.25 }}>
                        {g.subSteps.map((sub) => (
                          <Button
                            key={sub.label}
                            size="small"
                            onClick={() => {
                              if (typeof sub.targetIdx === 'number') setStepIndex(sub.targetIdx);
                              else setStepIndex(g.targetIdx);
                            }}
                            sx={{
                              justifyContent: 'flex-start',
                              fontSize: '0.68rem',
                              py: 0.2,
                              px: 1,
                              minHeight: 0,
                              color:
                                typeof sub.targetIdx === 'number' && sub.targetIdx === stepIndex
                                  ? 'primary.main'
                                  : 'text.secondary',
                              fontWeight:
                                typeof sub.targetIdx === 'number' && sub.targetIdx === stepIndex ? 700 : 500,
                            }}
                          >
                            {sub.label}
                          </Button>
                        ))}
                      </Stack>
                    )}
                  </Box>
                );
              });
            })()}
          </List>

          {disclosureLevel === 'blueprint' && (
            <Button
              variant={blueprintDocOpen ? 'contained' : 'outlined'}
              size="small"
              onClick={() => setBlueprintDocOpen((o) => !o)}
              sx={{ borderRadius: 2, justifyContent: 'flex-start', fontWeight: 700, mb: 0.75 }}
            >
              Blueprint Document
            </Button>
          )}

          <Button
            variant={contractsOpen ? 'contained' : 'outlined'}
            size="small"
            startIcon={<HexagonOutlinedIcon fontSize="small" />}
            onClick={() => setContractsOpen((o) => !o)}
            sx={{ borderRadius: 2, justifyContent: 'flex-start', fontWeight: 700 }}
          >
            Smart Contracts
          </Button>

          <Divider />

          {/* STU-022: Account pill with My Profile, Dashboard and Sign Out */}
          <Box>
            <Chip
              avatar={
                <Avatar sx={{ width: 20, height: 20, fontSize: '0.68rem' }}>
                  {(session?.user?.name || session?.user?.email || 'U')[0].toUpperCase()}
                </Avatar>
              }
              label={session?.user?.name || session?.user?.email?.split('@')[0] || 'Account'}
              size="small"
              variant="outlined"
              onClick={(e) => setAccountMenuAnchor(e.currentTarget)}
              sx={{ width: '100%', justifyContent: 'flex-start', fontSize: '0.72rem', cursor: 'pointer' }}
            />
            <Menu
              anchorEl={accountMenuAnchor}
              open={Boolean(accountMenuAnchor)}
              onClose={() => setAccountMenuAnchor(null)}
            >
              <MenuItem component="a" href="/settings/profile" onClick={() => setAccountMenuAnchor(null)}>
                My Profile
              </MenuItem>
              <MenuItem component="a" href="/dashboard" onClick={() => setAccountMenuAnchor(null)}>
                Dashboard
              </MenuItem>
              <Divider />
              <MenuItem
                onClick={() => {
                  setAccountMenuAnchor(null);
                  void signOut({ callbackUrl: '/auth/login' });
                }}
              >
                Sign Out
              </MenuItem>
            </Menu>
          </Box>
        </Box>

        <Container maxWidth="xl" sx={{ flex: 1, py: 2.5, display: 'flex', flexDirection: 'column' }}>
          {/* STU-031: Slim bar above step content with Disclosure Level and Language switches */}
          <Paper
            variant="outlined"
            sx={{
              px: 2,
              py: 0.75,
              mb: 2,
              borderRadius: 2,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 1.5,
            }}
          >
            <Stack direction="row" spacing={1.5} alignItems="center">
              <Typography variant="subtitle2" fontWeight={800}>
                {studio.appMetadata?.appName || 'New Project'}
              </Typography>
              {allStepsComplete && (
                <Chip
                  label="Any area opens directly"
                  size="small"
                  color="success"
                  variant="outlined"
                  sx={{ height: 20, fontSize: '0.66rem', fontWeight: 700 }}
                />
              )}
            </Stack>

            <Stack direction="row" spacing={1.5} alignItems="center">
              <Typography variant="caption" color="text.secondary" sx={{ display: { xs: 'none', lg: 'inline' } }}>
                Moving between levels changes nothing in the system.
              </Typography>
              <Select
                size="small"
                value={disclosureLevel}
                onChange={(e) => setDisclosureLevel(e.target.value as any)}
                sx={{ fontSize: '0.74rem', height: 28 }}
                aria-label="Disclosure level"
              >
                <MenuItem value="template">1 · Template</MenuItem>
                <MenuItem value="outcomes">2 · Outcomes</MenuItem>
                <MenuItem value="designer">3 · Designer</MenuItem>
                <MenuItem value="blueprint">4 · Blueprint</MenuItem>
              </Select>
              <Select
                size="small"
                value={language}
                onChange={(e) => {
                  const v = String(e.target.value);
                  setLanguage(v);
                  try { localStorage.setItem('cerulea.language', v); } catch {}
                }}
                sx={{ fontSize: '0.72rem', height: 28 }}
                aria-label="Language"
              >
                <MenuItem value="en">EN</MenuItem>
                <MenuItem value="hi">HI</MenuItem>
                <MenuItem value="es">ES</MenuItem>
                <MenuItem value="fr">FR</MenuItem>
              </Select>
            </Stack>
          </Paper>

          {/* Header with project name and step caption */}
          <Stack sx={{ mb: 2 }}>
            <Typography variant="overline" color="text.secondary">
              STEP {step?.stepNumber ?? 1} OF {TOTAL_STEPS} · {disclosureLevel.toUpperCase()} VIEW
            </Typography>
            <Typography variant="h5" sx={{ fontWeight: 700 }}>
              {step.label}
            </Typography>
          </Stack>

          {studio.draftSaveError && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {studio.draftSaveError}
            </Alert>
          )}

          <Box sx={{ flex: 1, display: 'flex', flexDirection: 'column', width: '100%' }}>
            {blueprintDocOpen && disclosureLevel === 'blueprint' ? (
              <BlueprintDocumentEditor projectId={projectId} onClose={() => setBlueprintDocOpen(false)} />
            ) : (
              <StepErrorBoundary stepLabel={step.label || `Step ${stepIndex + 1}`}>
                <Suspense fallback={<Typography>Loading…</Typography>}>
                  <StepView goNext={goNext} goPrev={goPrev} projectId={projectId} />
                </Suspense>
              </StepErrorBoundary>
            )}
          </Box>
        </Container>
          </>
        )}
      </Box>

      <Box component="footer" sx={{ borderTop: (t) => `1px solid ${t.palette.divider}`, py: 1.5, px: 2, mt: 'auto' }}>
        <Container maxWidth="xl" sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Typography variant="caption" color="text.secondary">
            Tip: use ← / → to navigate steps
          </Typography>
          {/* STU-029: Autosave indicator sits at the bottom right */}
          <Typography
            variant="caption"
            fontWeight={700}
            color={status === 'error' ? 'error.main' : status === 'saved' ? 'success.main' : 'text.secondary'}
          >
            {statusText}
          </Typography>
        </Container>
      </Box>
    </Box>
  );
}
