'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Box, Button, Divider, LinearProgress, Paper, Stack, Typography,
  Chip, IconButton, Tooltip, Alert, CircularProgress,
} from "@mui/material";
import Grid from '@mui/material/GridLegacy';
import { useTheme, styled, alpha } from "@mui/material/styles";
import { useStudio } from "@/context/StudioContext";
import { saveBlueprintWithVersion } from "@/lib/project-state";
import { fetchNodeRpc } from "@/lib/node-rpc-client";
import {
  SEVEN_DEPLOYMENT_STAGES,
  buildReadinessChecklist,
  applyFaultFix,
  runBlockchainSimulation,
  askCeruleaAiExplainFailure,
  type CompilerDiagnosticItem,
  type SimulationResult,
  type SevenStageId,
} from "@/lib/verify-deploy-engine";
import DeploymentManifestViewer, { type ManifestVersionOption } from "@/components/studio/DeploymentManifestViewer";
import { buildUnifiedManifest } from "@/lib/deployment-manifest-engine";

// Icons
import ArrowBackIcon from "@mui/icons-material/KeyboardArrowLeft";
import RocketLaunchIcon from "@mui/icons-material/RocketLaunch";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import ErrorOutlineIcon from "@mui/icons-material/ErrorOutline";
import RefreshIcon from "@mui/icons-material/Refresh";
import AutoFixHighIcon from "@mui/icons-material/AutoFixHigh";
import ScienceIcon from "@mui/icons-material/Science";
import TerminalIcon from '@mui/icons-material/Terminal';
import LockIcon from '@mui/icons-material/Lock';
import SpeedIcon from '@mui/icons-material/Speed';
import MemoryIcon from '@mui/icons-material/Memory';
import NetworkCheckIcon from '@mui/icons-material/NetworkCheck';
import TimerIcon from '@mui/icons-material/Timer';
import OpenInNewIcon from "@mui/icons-material/OpenInNew";
import DownloadIcon from "@mui/icons-material/Download";
import SmartToyIcon from "@mui/icons-material/SmartToy";
import type { GeneratedChainBundle } from "@/lib/pallet-generator";

/* ------------------ Types ------------------ */
type StageStatus = 'pending' | 'running' | 'completed' | 'failed' | 'rolled_back';

interface StageState {
  stage: SevenStageId;
  status: StageStatus;
  detail?: string;
}

interface DeployFailure {
  stage: string;
  reason: string;
  aiExplanation?: string | null;
  aiLoading?: boolean;
}

/* ------------------ Styled Components ------------------ */
const FloatingIsland = styled(Paper)(() => ({
  background: 'var(--c-surface-lowest)',
  border: '1px solid var(--c-outline-variant)',
  boxShadow: '0 8px 24px -4px rgba(0, 29, 50, 0.12)',
  borderRadius: 9999,
  padding: '8px 24px',
  display: 'flex',
  alignItems: 'center',
  gap: 16,
  zIndex: 1000,
  pointerEvents: 'auto',
}));

const StepPill = styled(Paper)(() => ({
  background: 'var(--c-surface-lowest)',
  border: '1px solid var(--c-outline-variant)',
  borderRadius: 9999,
  padding: '8px 20px',
  display: 'flex',
  alignItems: 'center',
  gap: 12,
  boxShadow: '0 2px 8px rgba(0, 29, 50, 0.08)',
  pointerEvents: 'auto',
}));

const TerminalWindow = styled(Paper)(({ theme }) => ({
  background: theme.palette.mode === 'light' ? '#EDF4FF' : '#000F1D',
  border: `1px solid ${alpha(theme.palette.divider, 0.1)}`,
  borderRadius: 16,
  overflow: 'hidden',
  display: 'flex',
  flexDirection: 'column',
  flex: 1,
  boxShadow: theme.palette.mode === 'light'
    ? '0 12px 24px -8px rgba(0,0,0,0.1)'
    : '0 24px 48px -12px rgba(0,0,0,0.5)',
  fontFamily: '"Fira Code", "Roboto Mono", monospace',
}));

const TerminalHeader = styled(Box)(({ theme }) => ({
  background: theme.palette.mode === 'light' ? '#e0e0e0' : '#141416',
  padding: '12px 16px',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  borderBottom: `1px solid ${theme.palette.divider}`,
}));

const TerminalDot = styled(Box)<{ color: string }>(({ color }) => ({
  width: 10,
  height: 10,
  borderRadius: '50%',
  backgroundColor: color,
}));

const PipelineStep = styled(Box, { shouldForwardProp: (p) => p !== 'active' && p !== 'completed' && p !== 'failed' })<{
  active?: boolean;
  completed?: boolean;
  failed?: boolean;
}>(({ theme, active, completed, failed }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: 14,
  padding: '12px 16px',
  borderRadius: 12,
  transition: 'all 0.25s ease',
  backgroundColor: failed
    ? alpha(theme.palette.error.main, 0.1)
    : active
    ? alpha(theme.palette.primary.main, 0.08)
    : completed
    ? alpha(theme.palette.success.main, 0.06)
    : 'transparent',
  border: `1px solid ${
    failed
      ? alpha(theme.palette.error.main, 0.4)
      : active
      ? alpha(theme.palette.primary.main, 0.3)
      : completed
      ? alpha(theme.palette.success.main, 0.25)
      : 'transparent'
  }`,
  opacity: active || completed || failed ? 1 : 0.5,
  marginBottom: 6,
}));

const SummaryCard = styled(Paper)(({ theme }) => ({
  padding: 20,
  borderRadius: 20,
  border: `1px solid ${theme.palette.divider}`,
  background: theme.palette.mode === 'light' ? 'rgba(255,255,255,0.72)' : 'rgba(20,20,24,0.72)',
  backdropFilter: 'blur(12px)',
}));

const MetricCard = styled(Paper)(({ theme }) => ({
  padding: 14,
  borderRadius: 14,
  background: theme.palette.mode === 'light' ? '#fff' : '#13151C',
  border: `1px solid ${theme.palette.divider}`,
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
}));

/* ====================================================================== */
export default function Step6({ goPrev, projectId: propProjectId }: { goPrev?: () => void; projectId?: string | null }) {
  const theme = useTheme();
  const {
    appMetadata,
    selectedModules,
    projectType: ctxProjectType,
    projectId: studioProjectId,
    step2Data,
    targetRpcUrl: ctxTargetRpcUrl,
  } = useStudio();
  const projectType = ctxProjectType;
  const activeProjectId = studioProjectId || propProjectId || null;

  // Real compiler, blueprint, readiness, simulation, and deployment states
  const [blueprintDoc, setBlueprintDoc] = useState<Record<string, any> | null>(null);
  const [blueprintHash, setBlueprintHash] = useState<string | null>(null);
  const [stepFlags, setStepFlags] = useState<Record<string, boolean> | undefined>(undefined);
  const [diagnostics, setDiagnostics] = useState<CompilerDiagnosticItem[]>([]);
  const [compiledManifest, setCompiledManifest] = useState<any>(null);
  const [showManifest, setShowManifest] = useState(false);
  const [checkingReadiness, setCheckingReadiness] = useState(false);

  const [simulating, setSimulating] = useState(false);
  const [simulation, setSimulation] = useState<SimulationResult | null>(null);

  const [deploying, setDeploying] = useState(false);
  const [deployComplete, setDeployComplete] = useState(false);
  const [deployId, setDeployId] = useState<string | null>(null);
  const [liveAddress, setLiveAddress] = useState<string | null>(null);
  const [measuredDurationMs, setMeasuredDurationMs] = useState<number | null>(null);
  const [failure, setFailure] = useState<DeployFailure | null>(null);

  const [stages, setStages] = useState<StageState[]>(
    SEVEN_DEPLOYMENT_STAGES.map((s) => ({ stage: s.id, status: 'pending' })),
  );
  const [logs, setLogs] = useState<string[]>([]);
  const [nodeOnline, setNodeOnline] = useState<boolean | null>(null);
  const [nodeChain, setNodeChain] = useState<string | null>(null);
  const [generatedChain, setGeneratedChain] = useState<GeneratedChainBundle | null>(null);
  const [previousDeployments, setPreviousDeployments] = useState<any[]>([]);
  const [deploymentRecord, setDeploymentRecord] = useState<Record<string, any> | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const targetRpcUrl: string | undefined =
    ctxTargetRpcUrl && /^http:\/\/(127\.0\.0\.1|localhost):\d{2,5}$/.test(ctxTargetRpcUrl)
      ? ctxTargetRpcUrl
      : undefined;

  const appendLog = useCallback((line: string) => {
    const ts = new Date().toISOString().split('T')[1].split('.')[0];
    setLogs((prev) => {
      const next = [...prev, `${ts} ${line}`];
      return next.length > 1000 ? next.slice(next.length - 1000) : next;
    });
  }, []);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [logs]);

  useEffect(() => {
    Promise.all([
      fetchNodeRpc<{ peers: number; isSyncing: boolean }>('system_health', [], targetRpcUrl),
      fetchNodeRpc<string>('system_chain', [], targetRpcUrl),
    ]).then(([health, chain]) => {
      setNodeOnline(health.ok);
      if (chain.ok && chain.result) setNodeChain(chain.result);
    });
  }, [targetRpcUrl]);

  useEffect(() => {
    if (!activeProjectId) return;
    fetch('/api/chain/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ projectId: activeProjectId }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.ok) setGeneratedChain(data);
      })
      .catch(() => {});
  }, [activeProjectId, blueprintDoc]);

  // STU-100: Check readiness from compiler report and unfinished steps
  const runReadinessCheck = useCallback(async (overrideBp?: Record<string, any>) => {
    setCheckingReadiness(true);
    try {
      let bp: Record<string, any> = overrideBp || blueprintDoc || {
        meta: { name: appMetadata?.appName || 'Cerulea Application', version: 1 },
        collections: Array.isArray(step2Data?.entities) ? step2Data.entities : [],
        identities: [{ name: 'owner', label: 'Owner' }],
        permissions: [],
        workflows: Array.isArray((step2Data as any)?.workflows) ? (step2Data as any).workflows : [],
        modules: selectedModules || [],
      };

      if (activeProjectId && !overrideBp) {
        const [projRes, bsRes] = await Promise.all([
          fetch(`/api/projects/${encodeURIComponent(activeProjectId)}/blueprint`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
          fetch(`/api/projects/${activeProjectId}/build-state`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
        ]);
        if (!projRes?.blueprint || typeof projRes.blueprint !== 'object') {
          throw new Error('The saved Blueprint could not be loaded for readiness checking.');
        }
        bp = projRes.blueprint;
        if (bsRes?.stepFlags) {
          setStepFlags(bsRes.stepFlags);
        }
      }

      setBlueprintDoc(bp);

      const compRes = await fetch('/api/compiler/compile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ blueprint: bp }),
      });
      if (!compRes.ok && compRes.status !== 422) throw new Error(`Compiler check failed (HTTP ${compRes.status})`);
      const compData = await compRes.json().catch(() => null);
      if (compData) {
        if (compData.blueprintHash) setBlueprintHash(compData.blueprintHash);
        if (Array.isArray(compData.diagnostics)) setDiagnostics(compData.diagnostics);
        if (compData.deploymentManifest) setCompiledManifest(compData.deploymentManifest);
        appendLog(`> Compiler check completed (hash=${compData.blueprintHash || 'pending'}, diagnostics=${compData.diagnostics?.length ?? 0}).`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setDiagnostics([{ stage: 1, path: '$', severity: 'error', code: 'BLUEPRINT_READINESS_UNAVAILABLE', message, fix: 'Reload the project and run the readiness check again.' }]);
      appendLog(`> Readiness check failed: ${message}`);
    } finally {
      setCheckingReadiness(false);
    }
  }, [activeProjectId, appMetadata?.appName, appendLog, blueprintDoc, selectedModules, step2Data]);

  useEffect(() => {
    void runReadinessCheck();
    fetch('/api/deployments', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (Array.isArray(d?.deployments)) setPreviousDeployments(d.deployments);
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeProjectId]);

  const readiness = useMemo(
    () => buildReadinessChecklist(diagnostics, stepFlags),
    [diagnostics, stepFlags],
  );

  // STU-101: One-action fault fix
  const handleApplyFix = async (code: string) => {
    if (!blueprintDoc) return;
    const patched = applyFaultFix(blueprintDoc, code);
    if (activeProjectId) {
      try {
        const currentResponse = await fetch(`/api/projects/${encodeURIComponent(activeProjectId)}/blueprint`, { cache: 'no-store' });
        if (!currentResponse.ok) throw new Error(`Blueprint load failed (HTTP ${currentResponse.status})`);
        const current = await currentResponse.json() as { blueprint: Record<string, unknown>; version: number };
        if (JSON.stringify(current.blueprint) !== JSON.stringify(blueprintDoc)) {
          throw new Error('The Blueprint changed since the readiness check. Reload it and apply the fix again.');
        }
        const saved = await saveBlueprintWithVersion({ projectId: activeProjectId, blueprint: patched, expectedVersion: current.version });
        if (!saved.ok) throw new Error(saved.error ?? 'Blueprint save failed');
      } catch (error) {
        appendLog(`> Fix ${code} was not saved: ${error instanceof Error ? error.message : String(error)}`);
        return;
      }
    }
    setBlueprintDoc(patched);
    appendLog(`> Applied one-action fix for ${code}.`);
    await runReadinessCheck(patched);
  };

  // STU-102: Blockchain simulation
  const handleRunSimulation = async () => {
    setSimulating(true);
    appendLog('> Dispatching simulation transactions to Cerulea Blockchain...');
    const res = await runBlockchainSimulation(targetRpcUrl);
    setSimulation(res);
    if (res.ok) {
      appendLog(
        `> Simulation complete: blocks=${res.blocks}, sent=${res.sent}, included=${res.included}, rate=${res.rate}% (51/67/80/90% thresholds held).`,
      );
    } else {
      appendLog(`> Simulation warning: ${res.error || 'Blockchain RPC unavailable'}`);
    }
    setSimulating(false);
  };

  // STU-104 & STU-106: Real deployment via Cerulea APIs with 2s polling & measured duration
  const startDeployment = async () => {
    if (deploying) return;
    setDeploying(true);
    setDeployComplete(false);
    setFailure(null);
    setLiveAddress(null);
    setMeasuredDurationMs(null);
    setStages(SEVEN_DEPLOYMENT_STAGES.map((s) => ({ stage: s.id, status: 'pending' })));

    const startedAt = Date.now();
    appendLog(`> Starting 7-stage deployment (blueprint=${blueprintHash || 'draft'})...`);

    try {
      const res = await fetch('/api/deployments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: activeProjectId || 'default',
          blueprintHash: blueprintHash || undefined,
          target: projectType === 'blockchain' ? 'local' : 'live',
        }),
      });
      const data = await res.json().catch(() => null);
      const dep = data?.deployment;

      if (!dep?.id) {
        const msg = data?.error?.message || `Deployment API returned HTTP ${res.status}`;
        setFailure({ stage: 'verify', reason: msg });
        appendLog(`> DEPLOYMENT FAILED at stage verify: ${msg}`);
        setDeploying(false);
        return;
      }

      setDeployId(dep.id);
      appendLog(`> Deployment created: id=${dep.id} (blueprintHash=${dep.blueprintHash || blueprintHash || 'n/a'})`);

      const applyDeploymentSnapshot = (snap: any) => {
        setDeploymentRecord(snap);
        if (snap?.stagesJson) {
          try {
            const parsed: StageState[] = typeof snap.stagesJson === 'string' ? JSON.parse(snap.stagesJson) : snap.stagesJson;
            setStages(parsed);
            for (const st of parsed) {
              if (st.status === 'failed') {
                setFailure({ stage: st.stage, reason: st.detail || 'Stage failed' });
              }
            }
          } catch {
            // ignore parse error
          }
        }
        if (snap?.manifestJson) {
          try {
            setCompiledManifest(typeof snap.manifestJson === 'string' ? JSON.parse(snap.manifestJson) : snap.manifestJson);
          } catch {
            // ignore
          }
        }
        if (snap?.durationMs != null) {
          setMeasuredDurationMs(Number(snap.durationMs));
        }
        if (snap?.status === 'deployed') {
          const finalDuration = snap.durationMs != null ? Number(snap.durationMs) : Date.now() - startedAt;
          setMeasuredDurationMs(finalDuration);
          setLiveAddress(snap.liveAddress || `https://app.cerulea.local/${dep.id}`);
          setDeployComplete(true);
          setDeploying(false);
          appendLog(`> DEPLOYMENT SUCCEEDED in ${finalDuration}ms | Live address: ${snap.liveAddress || dep.id}`);
          return true;
        }
        if (snap?.status === 'failed' || snap?.status === 'rolled_back') {
          const finalDuration = snap.durationMs != null ? Number(snap.durationMs) : Date.now() - startedAt;
          setMeasuredDurationMs(finalDuration);
          setDeploying(false);
          appendLog(`> DEPLOYMENT ${String(snap.status).toUpperCase()} in ${finalDuration}ms.`);
          return true;
        }
        return false;
      };

      const doneImmediately = applyDeploymentSnapshot(dep);
      if (doneImmediately) return;

      // Poll every 2 seconds (STU-104)
      pollTimerRef.current = setInterval(async () => {
        try {
          const pollRes = await fetch(`/api/deployments/${encodeURIComponent(dep.id)}`, { cache: 'no-store' });
          const pollData = await pollRes.json().catch(() => null);
          if (pollData?.deployment) {
            appendLog(`> Polled ${dep.id}: status=${pollData.deployment.status}`);
            const finished = applyDeploymentSnapshot(pollData.deployment);
            if (finished && pollTimerRef.current) {
              clearInterval(pollTimerRef.current);
              pollTimerRef.current = null;
            }
          }
        } catch {
          // wait for next 2s tick
        }
      }, 2000);
    } catch (err: any) {
      const msg = err?.message || String(err);
      setFailure({ stage: 'verify', reason: msg });
      appendLog(`> DEPLOYMENT FAILED: ${msg}`);
      setDeploying(false);
    }
  };

  useEffect(() => {
    return () => {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    };
  }, []);

  // STU-105: Ask Cerulea AI to explain & fix failure
  const handleAskAiFailure = async () => {
    if (!failure) return;
    setFailure((prev) => (prev ? { ...prev, aiLoading: true } : prev));
    const reply = await askCeruleaAiExplainFailure({
      stage: failure.stage,
      reason: failure.reason,
      blueprintHash,
    });
    setFailure((prev) => (prev ? { ...prev, aiExplanation: reply, aiLoading: false } : prev));
  };

  const downloadChainBundle = () => {
    if (!generatedChain) return;
    const blob = new Blob([JSON.stringify(generatedChain, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${generatedChain.projectSlug}-deployment-bundle.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const openDashboard = () => {
    if (typeof window !== 'undefined') {
      window.location.href = '/dashboard';
    }
  };

  const unifiedManifest = useMemo(
    () =>
      buildUnifiedManifest({
        blueprint: blueprintDoc,
        compiledManifest,
        deploymentRecord,
        blueprintHash,
        projectName: appMetadata?.appName || 'Cerulea Project',
        intentGoal: appMetadata?.appDescription || '',
        selectedModules: selectedModules || [],
      }),
    [blueprintDoc, compiledManifest, deploymentRecord, blueprintHash, appMetadata, selectedModules],
  );

  const previousVersionOptions: ManifestVersionOption[] = useMemo(
    () =>
      previousDeployments.map((d) => ({
        id: d.id,
        label: `${d.id} (${d.blueprintHash ? String(d.blueprintHash).slice(0, 8) : 'draft'})`,
        manifest: buildUnifiedManifest({
          blueprint: blueprintDoc,
          deploymentRecord: d,
          blueprintHash: d.blueprintHash,
          projectName: appMetadata?.appName || 'Cerulea Project',
          intentGoal: appMetadata?.appDescription || '',
          selectedModules: selectedModules || [],
        }),
      })),
    [previousDeployments, blueprintDoc, appMetadata, selectedModules],
  );

  // STU-104: Metrics strip stays hidden until a measured figure exists
  const hasMeasuredMetrics = Boolean(simulation?.ok || measuredDurationMs !== null);
  const completedCount = stages.filter((s) => s.status === 'completed').length;
  const progressPct = Math.round((completedCount / SEVEN_DEPLOYMENT_STAGES.length) * 100);

  return (
    <Box
      sx={{
        width: '100%',
        minHeight: 'calc(100vh - 64px)',
        bgcolor: 'var(--c-surface)',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {/* Stitch Screen 16 Header Bar */}
      <Box
        sx={{
          bgcolor: 'var(--c-surface-lowest)',
          borderBottom: '1px solid var(--c-outline-variant)',
          px: { xs: 2, md: 3 },
          py: 2.5,
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 2,
        }}
      >
        <Box>
          <Typography variant="h5" fontWeight={700} sx={{ color: 'var(--c-on-surface)', letterSpacing: '-0.2px' }}>
            Step 6B: Verify &amp; Deploy Console
          </Typography>
          <Typography variant="body2" sx={{ color: 'var(--c-on-surface-variant)' }}>
            Pre-deployment readiness checks, simulation metrics, and 7-stage live rollout ·{' '}
            <strong>{appMetadata?.appName || 'Cerulea Project'}</strong>{' '}
            ({nodeOnline ? `Node Online (${nodeChain || 'local'})` : 'Node Offline'})
          </Typography>
        </Box>

        <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap">
          <Button
            size="small"
            variant="outlined"
            onClick={() => setShowManifest((s) => !s)}
            sx={{
              borderRadius: 2,
              textTransform: 'none',
              fontWeight: 600,
              borderColor: 'var(--c-outline-variant)',
              color: 'var(--c-on-surface)',
            }}
          >
            {showManifest ? 'Back to Deploy' : 'View Manifest'}
          </Button>
          {generatedChain && (
            <Button
              size="small"
              variant="outlined"
              startIcon={<DownloadIcon />}
              onClick={downloadChainBundle}
              sx={{
                borderRadius: 2,
                textTransform: 'none',
                fontWeight: 600,
                borderColor: 'var(--c-outline-variant)',
                color: 'var(--c-on-surface)',
              }}
            >
              Export Bundle
            </Button>
          )}
          {!deploying && !deployComplete ? (
            <Button
              variant="contained"
              onClick={startDeployment}
              startIcon={<RocketLaunchIcon />}
              sx={{ borderRadius: 2, px: 2.5, textTransform: 'none', fontWeight: 700 }}
            >
              Deploy Now
            </Button>
          ) : deployComplete ? (
            <Button
              variant="contained"
              color="success"
              onClick={openDashboard}
              endIcon={<OpenInNewIcon />}
              sx={{ borderRadius: 2, px: 2.5, textTransform: 'none', fontWeight: 700 }}
            >
              Open Workspace
            </Button>
          ) : (
            <Button
              variant="outlined"
              disabled
              startIcon={<LockIcon />}
              sx={{ borderRadius: 2, px: 2.5, textTransform: 'none', fontWeight: 700 }}
            >
              Deploying…
            </Button>
          )}
        </Stack>
      </Box>

      <Box sx={{ flex: 1, width: '100%', maxWidth: 1180, mx: 'auto', px: { xs: 2, md: 3 }, py: 3, display: 'flex', flexDirection: 'column', gap: 3 }}>
        {showManifest ? (
          <DeploymentManifestViewer
            manifest={unifiedManifest}
            previousVersions={previousVersionOptions}
            onBack={() => setShowManifest(false)}
            onNavigateSource={(step) => {
              if (activeProjectId) {
                window.location.href = `/?project=${encodeURIComponent(activeProjectId)}&step=${step}`;
              }
            }}
          />
        ) : (
          <>
        {/* Metrics Strip (Stitch Screen 16) */}
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr 1fr', lg: 'repeat(4, 1fr)' },
            gap: 2,
          }}
        >
          <Paper variant="outlined" sx={{ p: 2, borderRadius: 2.5, bgcolor: 'var(--c-surface-lowest)', borderColor: 'var(--c-outline-variant)' }}>
            <Typography variant="caption" fontWeight={600} sx={{ color: 'var(--c-on-surface-variant)', display: 'block' }}>
              Readiness Checks
            </Typography>
            <Typography variant="h6" fontWeight={700} sx={{ color: readiness.ready ? '#0C4300' : 'var(--c-on-surface)', fontVariantNumeric: 'tabular-nums' }}>
              {readiness.ready ? 'All Pass' : `${readiness.items.length} Issue(s)`}
            </Typography>
          </Paper>
          <Paper variant="outlined" sx={{ p: 2, borderRadius: 2.5, bgcolor: 'var(--c-surface-lowest)', borderColor: 'var(--c-outline-variant)' }}>
            <Typography variant="caption" fontWeight={600} sx={{ color: 'var(--c-on-surface-variant)', display: 'block' }}>
              Sim Throughput
            </Typography>
            <Typography variant="h6" fontWeight={700} sx={{ color: 'var(--c-on-surface)', fontVariantNumeric: 'tabular-nums' }}>
              {simulation?.ok ? `${simulation.rate}% Included` : 'Ready'}
            </Typography>
          </Paper>
          <Paper variant="outlined" sx={{ p: 2, borderRadius: 2.5, bgcolor: 'var(--c-surface-lowest)', borderColor: 'var(--c-outline-variant)' }}>
            <Typography variant="caption" fontWeight={600} sx={{ color: 'var(--c-on-surface-variant)', display: 'block' }}>
              Finality Latency
            </Typography>
            <Typography variant="h6" fontWeight={700} sx={{ color: 'var(--c-on-surface)', fontVariantNumeric: 'tabular-nums' }}>
              {measuredDurationMs !== null ? `${(measuredDurationMs / 1000).toFixed(2)}s` : '—'}
            </Typography>
          </Paper>
          <Paper variant="outlined" sx={{ p: 2, borderRadius: 2.5, bgcolor: 'var(--c-surface-lowest)', borderColor: 'var(--c-outline-variant)' }}>
            <Typography variant="caption" fontWeight={600} sx={{ color: 'var(--c-on-surface-variant)', display: 'block' }}>
              Rollout Stage
            </Typography>
            <Typography variant="h6" fontWeight={700} sx={{ color: 'var(--c-on-surface)', fontVariantNumeric: 'tabular-nums' }}>
              {completedCount} / {SEVEN_DEPLOYMENT_STAGES.length}
            </Typography>
          </Paper>
        </Box>

        <Grid container spacing={3}>
          {/* Left Column: Readiness, Manifest, 7-Stage Pipeline */}
          <Grid xs={12} md={5} sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <SummaryCard sx={{ bgcolor: 'var(--c-surface-lowest)', borderColor: 'var(--c-outline-variant)' }}>
              {/* STU-100 & STU-101: Readiness Checklist & One-Action Fault Fixes */}
              <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: 'var(--c-surface-low)', border: '1px solid var(--c-outline-variant)', mb: 2 }}>
                <Stack direction="row" alignItems="center" justifyContent="space-between" mb={1}>
                  <Typography variant="caption" fontWeight={800} color="text.secondary">
                    PRE-DEPLOYMENT READINESS
                  </Typography>
                  <Button
                    size="small"
                    startIcon={checkingReadiness ? <CircularProgress size={12} /> : <RefreshIcon />}
                    onClick={() => void runReadinessCheck()}
                    disabled={checkingReadiness}
                  >
                    Check again
                  </Button>
                </Stack>

                {readiness.ready ? (
                  <Alert severity="success" variant="outlined" icon={<CheckCircleIcon fontSize="small" />}>
                    Nothing blocks deployment
                  </Alert>
                ) : (
                  <Stack spacing={1}>
                    {readiness.items.map((item) => (
                      <Paper key={item.id} variant="outlined" sx={{ p: 1, borderRadius: 2 }}>
                        <Stack direction="row" justifyContent="space-between" alignItems="flex-start" gap={1}>
                          <Box>
                            <Typography variant="caption" fontWeight={700} color="error.main" display="block">
                              {item.code ? `[${item.code}] ` : ''}{item.label}
                            </Typography>
                            {item.fixHint && (
                              <Typography variant="caption" color="text.secondary" display="block">
                                Fix: {item.fixHint}
                              </Typography>
                            )}
                          </Box>
                          {item.hasOneClickFix && item.code && (
                            <Button
                              size="small"
                              variant="contained"
                              startIcon={<AutoFixHighIcon fontSize="small" />}
                              onClick={() => void handleApplyFix(item.code!)}
                              sx={{ flexShrink: 0, borderRadius: 999, fontSize: '0.7rem' }}
                            >
                              Apply fix
                            </Button>
                          )}
                        </Stack>
                      </Paper>
                    ))}
                  </Stack>
                )}
              </Box>

              {/* STU-102 & STU-103: Simulation & Deployment Manifest */}
              <Stack direction="row" spacing={1} mb={2}>
                <Button
                  size="small"
                  variant="outlined"
                  startIcon={simulating ? <CircularProgress size={14} /> : <ScienceIcon />}
                  onClick={handleRunSimulation}
                  disabled={simulating}
                  sx={{ borderRadius: 999 }}
                >
                  {simulating ? 'Simulating...' : 'Run Blockchain Simulation'}
                </Button>
                {simulation && (
                  <Chip
                    size="small"
                    color={simulation.ok ? 'success' : 'warning'}
                    label={simulation.ok ? `Included ${simulation.included}/${simulation.sent} (${simulation.rate}%)` : 'Node offline'}
                  />
                )}
              </Stack>

              {(simulation || compiledManifest) && (
                <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: alpha(theme.palette.background.default, 0.5), border: `1px solid ${theme.palette.divider}` }}>
                  <DeploymentManifestViewer
                    manifest={unifiedManifest}
                    previousVersions={previousVersionOptions}
                    onNavigateSource={(step, screen, item) => {
                      if (typeof window !== 'undefined') {
                        const url = new URL(window.location.href);
                        url.searchParams.set('step', String(step));
                        url.searchParams.set('screen', screen);
                        url.searchParams.set('item', item);
                        window.location.href = url.toString();
                      }
                    }}
                  />
                </Box>
              )}
            </SummaryCard>

            {/* STU-104: Seven-stage deployment list */}
            <Box>
              <Typography variant="overline" fontWeight={800} color="text.secondary" sx={{ pl: 1, mb: 0.5, display: 'block' }}>
                7-STAGE DEPLOYMENT PIPELINE
              </Typography>
              {SEVEN_DEPLOYMENT_STAGES.map((meta) => {
                const st = stages.find((s) => s.stage === meta.id) ?? { stage: meta.id, status: 'pending' };
                const isActive = st.status === 'running';
                const isCompleted = st.status === 'completed';
                const isFailed = st.status === 'failed';
                return (
                  <PipelineStep key={meta.id} active={isActive} completed={isCompleted} failed={isFailed}>
                    <Box sx={{ color: isFailed ? 'error.main' : isCompleted ? 'success.main' : isActive ? 'primary.main' : 'text.disabled', display: 'flex' }}>
                      {isFailed ? <ErrorOutlineIcon /> : isCompleted ? <CheckCircleIcon /> : isActive ? <CircularProgress size={20} color="inherit" /> : <RocketLaunchIcon fontSize="small" />}
                    </Box>
                    <Box sx={{ flex: 1 }}>
                      <Typography variant="subtitle2" fontWeight={700}>{meta.label}</Typography>
                      {st.detail && <Typography variant="caption" color="text.secondary">{st.detail}</Typography>}
                    </Box>
                  </PipelineStep>
                );
              })}
            </Box>
          </Grid>

          {/* Right Column: Measured Metrics Strip (hidden until data exists), Failure/Success Panel, Terminal */}
          <Grid xs={12} md={7} sx={{ height: '100%', display: 'flex', flexDirection: 'column', gap: 2 }}>
            {hasMeasuredMetrics && (
              <Box display="grid" gridTemplateColumns="repeat(4, 1fr)" gap={2}>
                <MetricCard>
                  <Stack direction="row" alignItems="center" gap={1} color="text.secondary">
                    <MemoryIcon fontSize="small" /> <Typography variant="caption" fontWeight={700}>BLOCKS</Typography>
                  </Stack>
                  <Typography variant="h5" fontWeight={800} color="primary.main" fontFamily="monospace">
                    {simulation ? simulation.blocks : '--'}
                  </Typography>
                </MetricCard>
                <MetricCard>
                  <Stack direction="row" alignItems="center" gap={1} color="text.secondary">
                    <NetworkCheckIcon fontSize="small" /> <Typography variant="caption" fontWeight={700}>SENT / INCLUDED</Typography>
                  </Stack>
                  <Typography variant="h5" fontWeight={800} color="secondary.main" fontFamily="monospace">
                    {simulation ? `${simulation.sent}/${simulation.included}` : '--'}
                  </Typography>
                </MetricCard>
                <MetricCard>
                  <Stack direction="row" alignItems="center" gap={1} color="text.secondary">
                    <SpeedIcon fontSize="small" /> <Typography variant="caption" fontWeight={700}>INCLUSION RATE</Typography>
                  </Stack>
                  <Typography variant="h5" fontWeight={800} color="success.main" fontFamily="monospace">
                    {simulation ? `${simulation.rate}%` : '--'}
                  </Typography>
                </MetricCard>
                <MetricCard>
                  <Stack direction="row" alignItems="center" gap={1} color="text.secondary">
                    <TimerIcon fontSize="small" /> <Typography variant="caption" fontWeight={700}>DURATION</Typography>
                  </Stack>
                  <Typography variant="h5" fontWeight={800} color="warning.main" fontFamily="monospace">
                    {measuredDurationMs !== null ? `${(measuredDurationMs / 1000).toFixed(2)}s` : '--'}
                  </Typography>
                </MetricCard>
              </Box>
            )}

            {/* STU-105: Failure panel with Cerulea AI explain & fix, or Success state with live address */}
            {failure && (
              <Alert
                severity="error"
                variant="outlined"
                action={
                  <Button
                    size="small"
                    color="error"
                    variant="contained"
                    startIcon={failure.aiLoading ? <CircularProgress size={14} color="inherit" /> : <SmartToyIcon />}
                    onClick={handleAskAiFailure}
                    disabled={failure.aiLoading}
                  >
                    Ask Cerulea AI to explain &amp; fix
                  </Button>
                }
              >
                <Typography variant="subtitle2" fontWeight={800}>
                  Deployment failed at stage: {failure.stage}
                </Typography>
                <Typography variant="body2">{failure.reason}</Typography>
                {failure.aiExplanation && (
                  <Paper variant="outlined" sx={{ mt: 1, p: 1.2, bgcolor: 'background.paper' }}>
                    <Typography variant="caption" fontWeight={700} display="block">Cerulea AI Diagnosis:</Typography>
                    <Typography variant="body2">{failure.aiExplanation}</Typography>
                  </Paper>
                )}
              </Alert>
            )}

            {deployComplete && liveAddress && (
              <Alert severity="success" variant="outlined">
                <Typography variant="subtitle2" fontWeight={800}>
                  Deployment Live — Address: {liveAddress}
                </Typography>
                {measuredDurationMs !== null && (
                  <Typography variant="caption">
                    Measured deployment duration: {(measuredDurationMs / 1000).toFixed(2)}s
                  </Typography>
                )}
              </Alert>
            )}

            <TerminalWindow elevation={10}>
              <TerminalHeader>
                <Stack direction="row" alignItems="center" spacing={1}>
                  <TerminalDot color="#FF5F56" />
                  <TerminalDot color="#FFBD2E" />
                  <TerminalDot color="#27C93F" />
                </Stack>
                <Typography variant="caption" fontFamily="monospace" color="text.secondary">
                  {deployId ? `ID: ${deployId}` : 'READY'} {blueprintHash ? `| HASH: ${blueprintHash.slice(0, 12)}` : ''}
                </Typography>
              </TerminalHeader>

              <Box ref={scrollRef} sx={{ flex: 1, p: 2, overflowY: 'auto', lineHeight: 1.6 }}>
                {logs.length === 0 ? (
                  <Box sx={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', opacity: 0.4 }}>
                    <TerminalIcon sx={{ fontSize: 56, mb: 1.5 }} />
                    <Typography>No runtime logs yet. Run readiness check, simulation, or Deploy Now.</Typography>
                  </Box>
                ) : (
                  logs.map((log, i) => (
                    <div
                      key={i}
                      style={{
                        marginBottom: 2,
                        wordBreak: 'break-all',
                        color: theme.palette.mode === 'light' ? '#333' : '#e0e0e0',
                        fontSize: 13,
                      }}
                    >
                      {log}
                    </div>
                  ))
                )}
              </Box>

              {deploying && (
                <Box sx={{ p: 2, bgcolor: theme.palette.mode === 'light' ? '#eee' : '#111', borderTop: `1px solid ${theme.palette.divider}` }}>
                  <Stack direction="row" justifyContent="space-between" mb={0.5}>
                    <Typography variant="caption" color="text.secondary" fontFamily="monospace">
                      POLLING CERULEA APIS (2s)
                    </Typography>
                    <Typography variant="caption" color="primary" fontFamily="monospace">
                      {progressPct}%
                    </Typography>
                  </Stack>
                  <LinearProgress variant="determinate" value={progressPct} sx={{ height: 4, borderRadius: 2 }} />
                </Box>
              )}
            </TerminalWindow>
          </Grid>
        </Grid>
          </>
        )}
      </Box>

      {/* Docked Stitch Footer */}
      <Box
        sx={{
          bgcolor: 'var(--c-surface-lowest)',
          borderTop: '1px solid var(--c-outline-variant)',
          px: { xs: 2, md: 3 },
          py: 1.5,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 2,
        }}
      >
        <Button
          variant="outlined"
          startIcon={<ArrowBackIcon />}
          onClick={goPrev}
          sx={{
            borderRadius: 2,
            textTransform: 'none',
            fontWeight: 600,
            borderColor: 'var(--c-outline-variant)',
            color: 'var(--c-on-surface)',
          }}
        >
          Back
        </Button>

        {!deploying && !deployComplete ? (
          <Button
            variant="contained"
            onClick={startDeployment}
            startIcon={<RocketLaunchIcon />}
            sx={{ borderRadius: 2, px: 3, textTransform: 'none', fontWeight: 700 }}
          >
            Deploy Now
          </Button>
        ) : deployComplete ? (
          <Stack direction="row" spacing={1.5}>
            {liveAddress && (
              <Button
                variant="outlined"
                onClick={() => {
                  window.open(liveAddress, '_blank', 'noopener,noreferrer');
                }}
                endIcon={<RocketLaunchIcon />}
                sx={{ borderRadius: 2, px: 2.5, textTransform: 'none', fontWeight: 700 }}
              >
                Open Live App
              </Button>
            )}
            <Button
              variant="contained"
              color="success"
              onClick={openDashboard}
              endIcon={<OpenInNewIcon />}
              sx={{ borderRadius: 2, px: 3, textTransform: 'none', fontWeight: 700 }}
            >
              Open Workspace
            </Button>
          </Stack>
        ) : (
          <Button
            variant="outlined"
            disabled
            startIcon={<LockIcon />}
            sx={{ borderRadius: 2, px: 3, textTransform: 'none', fontWeight: 700 }}
          >
            Deploying…
          </Button>
        )}
      </Box>
    </Box>
  );
}
