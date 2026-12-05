'use client';

import React, { Component, ErrorInfo, useEffect, useMemo, useState, useCallback, Suspense } from 'react';
import { Box, Container, Stack, Typography, Paper, Button, Fab, List, ListItemButton, ListItemText, Divider, Select, MenuItem, Chip, Avatar } from '@mui/material';
import HexagonOutlinedIcon from '@mui/icons-material/HexagonOutlined';
import FolderOpenIcon from '@mui/icons-material/FolderOpen';
import { alpha } from '@mui/material/styles';
import { useSession } from 'next-auth/react';
import { ALL_STEPS, StepMeta } from './StepRegistry';
import { useStudio } from '@/context/StudioContext';
import { useAutoSave } from '@/lib/useAutoSave';
import dynamic from 'next/dynamic';

const SmartContractsScreen = dynamic(() => import('@/components/SmartContractsScreen'), { ssr: false });
const ProjectTrackBar = dynamic(() => import('@/components/studio/ProjectTrackBar'), { ssr: false });

const STEP_SECTION_KEYS = ['type', 'blueprint', 'data', 'economics', 'integrations', 'interface', 'deploy'];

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
            Something went wrong loading "{this.props.stepLabel}"
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2, fontFamily: 'monospace', whiteSpace: 'pre-wrap' }}>
            {this.state.error?.message}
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
  const { projectType } = studio;

  const [disclosureLevel, setDisclosureLevel] = useState<'template' | 'outcomes' | 'designer' | 'blueprint'>(() => {
    try {
      const v = typeof window !== 'undefined' ? localStorage.getItem('cerulea.disclosureLevel') : null;
      if (v === 'template' || v === 'outcomes' || v === 'designer' || v === 'blueprint') return v;
    } catch {}
    return 'designer';
  });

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
  const [contractsOpen, setContractsOpen] = useState(false);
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
    try {
      localStorage.setItem('cerulea.projectId', urlProjectId);
    } catch {}

    fetch(`/api/projects/${urlProjectId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        const proj = data?.project;
        if (!proj) return;
        const bp = typeof proj.blueprint === 'string' ? JSON.parse(proj.blueprint) : proj.blueprint;
        const modules = Array.isArray(bp?.modules) ? bp.modules : [];
        if (bp?.graph) {
          try {
            localStorage.setItem('cerulea.step1.graph', JSON.stringify(bp.graph));
          } catch {}
        }
        if (proj.projectType) {
          try {
            localStorage.setItem('cerulea.projectType', proj.projectType);
          } catch {}
        }
        studio.setStudioState({
          projectType: proj.projectType || 'dapp',
          selectedModules: modules,
          appMetadata: {
            appName: proj.name || '',
            appDescription: proj.description || '',
          },
        } as any);

        // If no explicit ?step= was provided, jump to the step persisted on the project
        if (!sp.get('step')) {
          if (typeof proj.currentStep === 'number' && Number.isFinite(proj.currentStep)) {
            setStepIndex(Math.max(0, Math.min(TOTAL_STEPS - 1, proj.currentStep)));
          } else {
            const schemaObj = typeof proj.schemaJson === 'string' ? JSON.parse(proj.schemaJson) : proj.schemaJson;
            const hasSchema = Array.isArray(schemaObj?.entities) && schemaObj.entities.length > 0;
            setStepIndex(hasSchema ? 2 : 1);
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
    const activeProjectId =
      projectId || (typeof window !== 'undefined' ? localStorage.getItem('cerulea.projectId') : null);
    if (activeProjectId) {
      fetch(`/api/projects/${activeProjectId}`, {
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

  // Keyboard nav remains (hint is shown in footer)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') goPrev();
      if (e.key === 'ArrowRight') goNext();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goPrev, goNext]);

  // Autosave snapshot (unchanged)
  const projectSnapshot = useMemo(
    () => ({
      ...studio,
      selectedModules: (studio as any).selectedModules || [],
      logicFlow: (studio as any).logicFlow || {},
      customDataSchemas: (studio as any).customDataSchemas || [],
      accessControls: (studio as any).accessControls || {},
      tokenomics: (studio as any).tokenomics || {},
      aiConfigs: (studio as any).aiConfigs || [],
      uiBuilder: (studio as any).uiBuilder || {},
      __v: 1,
    }),
    [studio]
  );

  const { status } = useAutoSave({
    projectId: projectId ?? 'local',
    stepCode: 'project',
    data: projectSnapshot,
  });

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

      {/* Project Progress TrackBar — floats in the NavBar strip (above all step overlays) */}
      {!contractsOpen && (
        <Box sx={{ position: 'fixed', top: 10, left: '50%', transform: 'translateX(-50%)', zIndex: 1400, pointerEvents: 'none' }}>
          <ProjectTrackBar
            currentStepKey={STEP_SECTION_KEYS[stepIndex] || 'type'}
            onSelectStep={(idx) => {
              if (idx >= 0 && idx < currentWorkflow.length) setStepIndex(idx);
            }}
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
        {/* 220px Left Glass Studio Sidebar (STU-022 - STU-031, STU-124 - STU-129) */}
        <Box
          component="aside"
          sx={{
            display: { xs: 'none', md: 'flex' },
            flexDirection: 'column',
            width: 220,
            flexShrink: 0,
            borderRight: (t) => `1px solid ${t.palette.divider}`,
            bgcolor: (t) => alpha(t.palette.background.paper, 0.72),
            backdropFilter: 'blur(16px)',
            p: 1.5,
            gap: 1.5,
          }}
        >
          <Button
            component="a"
            href="/dashboard/projects"
            variant="outlined"
            size="small"
            startIcon={<FolderOpenIcon fontSize="small" />}
            sx={{ borderRadius: 2, justifyContent: 'flex-start', fontWeight: 700 }}
          >
            My Projects
          </Button>

          <Divider />

          <Typography variant="overline" fontWeight={800} color="text.secondary" sx={{ px: 1, fontSize: '0.65rem' }}>
            Project Steps
          </Typography>
          <List dense sx={{ p: 0, flex: 1 }}>
            {currentWorkflow.map((s, idx) => (
              <ListItemButton
                key={`${s.id}-${idx}`}
                selected={idx === stepIndex}
                onClick={() => setStepIndex(idx)}
                sx={{ borderRadius: 1.5, mb: 0.25, py: 0.5 }}
              >
                <ListItemText
                  primary={`${idx + 1}. ${s.label || STEP_SECTION_KEYS[idx] || `Step ${idx + 1}`}`}
                  primaryTypographyProps={{
                    fontSize: '0.76rem',
                    fontWeight: idx === stepIndex ? 800 : 500,
                    noWrap: true,
                  }}
                />
              </ListItemButton>
            ))}
          </List>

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

          <Stack spacing={1}>
            <Typography variant="overline" fontWeight={800} color="text.secondary" sx={{ fontSize: '0.62rem' }}>
              Disclosure Level
            </Typography>
            <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.66rem', lineHeight: 1.3 }}>
              Moving between levels changes nothing in the system.
            </Typography>
            <Select
              size="small"
              value={disclosureLevel}
              onChange={(e) => {
                const v = e.target.value as any;
                setDisclosureLevel(v);
                try { localStorage.setItem('cerulea.disclosureLevel', v); } catch {}
              }}
              sx={{ fontSize: '0.74rem' }}
            >
              <MenuItem value="template">Template</MenuItem>
              <MenuItem value="outcomes">Outcomes</MenuItem>
              <MenuItem value="designer">Designer</MenuItem>
              <MenuItem value="blueprint">Blueprint</MenuItem>
            </Select>

            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Chip
                avatar={<Avatar sx={{ width: 18, height: 18, fontSize: '0.65rem' }}>{(session?.user?.name || session?.user?.email || 'U')[0].toUpperCase()}</Avatar>}
                label={session?.user?.name || session?.user?.email?.split('@')[0] || 'Account'}
                size="small"
                variant="outlined"
                sx={{ fontSize: '0.66rem', maxWidth: 120 }}
              />
              <Select
                size="small"
                value={language}
                onChange={(e) => {
                  const v = String(e.target.value);
                  setLanguage(v);
                  try { localStorage.setItem('cerulea.language', v); } catch {}
                }}
                sx={{ fontSize: '0.7rem', height: 26 }}
              >
                <MenuItem value="en">EN</MenuItem>
                <MenuItem value="hi">HI</MenuItem>
                <MenuItem value="es">ES</MenuItem>
                <MenuItem value="fr">FR</MenuItem>
              </Select>
            </Stack>
          </Stack>
        </Box>

        <Container maxWidth="xl" sx={{ flex: 1, py: 3, display: 'flex', flexDirection: 'column' }}>
          {/* Keep a lightweight step header; pages own Back/Next inside themselves */}
          <Stack sx={{ mb: 2 }}>
            <Typography variant="overline" color="text.secondary">
              STEP {stepIndex + 1} OF {TOTAL_STEPS} · {disclosureLevel.toUpperCase()} VIEW
            </Typography>
            <Typography variant="h5" sx={{ fontWeight: 600 }}>
              {step.label}
            </Typography>
          </Stack>

          <Box sx={{ flex: 1, display: 'flex', flexDirection: 'column', width: '100%' }}>
            <StepErrorBoundary stepLabel={step.label || `Step ${stepIndex + 1}`}>
              <Suspense fallback={<Typography>Loading…</Typography>}>
                <StepView goNext={goNext} goPrev={goPrev} projectId={projectId} />
              </Suspense>
            </StepErrorBoundary>
          </Box>
        </Container>
      </Box>

      <Box component="footer" sx={{ borderTop: (t) => `1px solid ${t.palette.divider}`, py: 1.5, px: 2, mt: 'auto' }}>
        <Container maxWidth="xl" sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Typography variant="caption" color="text.secondary">
            {statusText}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            Tip: use ← / → to navigate steps
          </Typography>
        </Container>
      </Box>
    </Box>
  );
}
