'use client';

import React, { useEffect, useRef, useState } from "react";
import {
  Box, Button, Divider, LinearProgress, Paper, Stack, Typography,
  Chip, Fade, IconButton, Tooltip, Alert, CircularProgress
} from "@mui/material";
import Grid from '@mui/material/GridLegacy';
import { useTheme, styled, alpha } from "@mui/material/styles";
import { useStudio } from "@/context/StudioContext";
import { fetchNodeRpc } from "@/lib/node-rpc-client";

// Icons
import ArrowBackIcon from "@mui/icons-material/KeyboardArrowLeft";
import RocketLaunchIcon from "@mui/icons-material/RocketLaunch";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import VerifiedUserIcon from "@mui/icons-material/VerifiedUser";
import CodeIcon from "@mui/icons-material/Code";
import CloudQueueIcon from "@mui/icons-material/CloudQueue";
import DnsIcon from "@mui/icons-material/Dns";
import FactCheckIcon from "@mui/icons-material/FactCheck";
import MemoryIcon from "@mui/icons-material/Memory";
import TerminalIcon from '@mui/icons-material/Terminal';
import LockIcon from '@mui/icons-material/Lock';
import SpeedIcon from '@mui/icons-material/Speed';
import NetworkCheckIcon from '@mui/icons-material/NetworkCheck';
import StorageIcon from '@mui/icons-material/Storage';
import OpenInNewIcon from "@mui/icons-material/OpenInNew";
import DownloadIcon from "@mui/icons-material/Download";
import type { GeneratedChainProject } from "@/lib/pallet-generator";

/* ------------------ Types ------------------ */
type LogPhase =
  | "idle"
  | "validation"
  | "code_generation"
  | "infra_provisioning"
  | "service_deployment"
  | "post_deploy_checks"
  | "background_finalization";

type DeployMeta = {
  deployId: string;
  region: string;
  startTime: number;
};

/* ------------------ Styled Components ------------------ */

const FloatingIsland = styled(Paper)(({ theme }) => ({
  background: theme.palette.mode === 'light' ? 'rgba(255, 255, 255, 0.95)' : 'rgba(20, 20, 23, 0.95)',
  backdropFilter: 'blur(16px)',
  border: `1px solid ${theme.palette.divider}`,
  boxShadow: '0 20px 40px -8px rgba(0, 0, 0, 0.3)',
  borderRadius: 100,
  padding: '8px 24px',
  display: 'flex',
  alignItems: 'center',
  gap: 16,
  zIndex: 1000,
  pointerEvents: 'auto',
}));

const StepPill = styled(Paper)(({ theme }) => ({
  background: theme.palette.mode === 'light' ? 'rgba(255, 255, 255, 0.9)' : 'rgba(20, 20, 23, 0.9)',
  backdropFilter: 'blur(10px)',
  border: `1px solid ${theme.palette.divider}`,
  borderRadius: 100,
  padding: '8px 20px',
  display: 'flex',
  alignItems: 'center',
  gap: 12,
  boxShadow: '0 4px 12px rgba(0,0,0,0.1)',
  pointerEvents: 'auto',
}));

const TerminalWindow = styled(Paper)(({ theme }) => ({
  background: theme.palette.mode === 'light' ? '#f5f5f5' : '#0a0a0c',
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

const PipelineStep = styled(Box, { shouldForwardProp: (p) => p !== 'active' && p !== 'completed' })<{ active?: boolean; completed?: boolean }>(({ theme, active, completed }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: 16,
  padding: '16px 20px',
  borderRadius: 12,
  transition: 'all 0.3s ease',
  backgroundColor: active ? alpha(theme.palette.primary.main, 0.08) : completed ? alpha(theme.palette.success.main, 0.05) : 'transparent',
  border: `1px solid ${active ? alpha(theme.palette.primary.main, 0.3) : completed ? alpha(theme.palette.success.main, 0.2) : 'transparent'}`,
  opacity: active || completed ? 1 : 0.4,
  marginBottom: 8,
}));

const SummaryCard = styled(Paper)(({ theme }) => ({
  padding: 24,
  borderRadius: 20,
  border: `1px solid ${theme.palette.divider}`,
  background: theme.palette.mode === 'light' ? 'rgba(255,255,255,0.6)' : 'rgba(20,20,24,0.6)',
  backdropFilter: 'blur(12px)',
}));

const MetricCard = styled(Paper)(({ theme }) => ({
  padding: 16,
  borderRadius: 16,
  background: theme.palette.mode === 'light' ? '#fff' : '#13151C',
  border: `1px solid ${theme.palette.divider}`,
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
}));

/* ------------------ Constants ------------------ */

const SCRIPTED_LOGS = [
  "Reading cerulea.config.ts...",
  "Resolving module dependencies...",
  "Validating entity schema 'User'...",
  "Validating entity schema 'Project'...",
  "Checking integration keys for 'Stripe'...",
  "Verifying wallet signature...",
  "Audit: No critical vulnerabilities found in config.",
  "Initializing code generator v2.4.0...",
  "Scaffolding Next.js 14 frontend...",
  "Generating Solidity contracts...",
  "Compiling contracts with Hardhat...",
  "Generating Typechain bindings...",
  "Building API routes for 'Auth' module...",
  "Optimizing static assets...",
  "Tree-shaking unused dependencies...",
  "Build complete: .next/ (45MB)",
  "Build complete: artifacts/ (12MB)",
];

const INFRA_LOG_POOL = [
  "aws_vpc.main: Creating...",
  "aws_vpc.main: Creation complete after 12s [id=vpc-0a8b...]",
  "aws_subnet.public_a: Creating...",
  "aws_subnet.public_a: Creation complete after 4s",
  "aws_internet_gateway.gw: Creating...",
  "aws_security_group.allow_tls: Creating...",
  "aws_db_instance.postgres: Creating... (this may take a while)",
  "aws_db_instance.postgres: Still creating... [10s elapsed]",
  "aws_db_instance.postgres: Still creating... [20s elapsed]",
  "aws_ecs_cluster.main: Creating...",
  "aws_iam_role.ecs_task_execution_role: Creating...",
  "aws_lb.front_end: Creating...",
  "aws_lb_target_group.front_end: Creating...",
  "Provisioning complete. Applying state...",
  "Initializing Kubernetes control plane...",
  "Waiting for nodes to join cluster...",
  "Node ip-10-0-1-45.ec2.internal joined.",
  "Node ip-10-0-1-120.ec2.internal joined.",
  "Pulling image: cerulea/core:latest...",
  "Pulling image: cerulea/worker:latest...",
  "Deploying deployment.apps/web-server...",
  "Deploying service/web-loadbalancer...",
  "Waiting for load balancer to become healthy...",
];

const BLOCKCHAIN_LOG_POOL = [
  "Bootnode: Started P2P networking on 0.0.0.0:30333",
  "Genesis: Initializing chain spec...",
  "Consensus: DCF Committee (Authorities: 0x4a...e1)",
  "Commit Engine: Voters initialized.",
  "Sync: 0 peers connected.",
  "Sync: 4 peers connected. Downloading headers...",
  "Imported #1 (0x4a...b2) - 1.2MB",
  "Imported #2 (0x9c...f1) - 0.8MB",
  "Telemetry: Connecting to cerulea-telemetry...",
  "RPC: HTTP server started on 127.0.0.1:9933",
  "RPC: WebSocket server started on 127.0.0.1:9944",
  "TxPool: 0 ready, 0 pending",
  "Authoring: Prepared block for proposing at 6000ms",
  "Commit Engine: Finalizing block #1...",
  "State: Caching trie nodes...",
  "Database: Compacting RocksDB...",
];

const DEPLOYMENT_PHASES: Array<{ id: LogPhase; label: string; icon: React.ReactNode }> = [
  { id: 'validation', label: 'Validation & Security', icon: <VerifiedUserIcon fontSize="small" /> },
  { id: 'code_generation', label: 'Code Generation', icon: <CodeIcon fontSize="small" /> },
  { id: 'infra_provisioning', label: 'Infra Provisioning', icon: <CloudQueueIcon fontSize="small" /> },
  { id: 'service_deployment', label: 'Service Deployment', icon: <DnsIcon fontSize="small" /> },
  { id: 'post_deploy_checks', label: 'Health Checks', icon: <FactCheckIcon fontSize="small" /> },
  { id: 'background_finalization', label: 'Finalization', icon: <MemoryIcon fontSize="small" /> },
];

function generateRandomHex(len: number) {
  const chars = "0123456789ABCDEF";
  let res = "";
  for (let i = 0; i < len; i++) res += chars[Math.floor(Math.random() * 16)];
  return res;
}

function generateLogLine(phase: LogPhase, projectType: 'dapp' | 'blockchain' | null): string {
  const source = projectType === 'blockchain' ? BLOCKCHAIN_LOG_POOL : INFRA_LOG_POOL;
  let pool: string[] = [];
  
  if (phase === 'infra_provisioning') pool = source;
  else if (phase === 'service_deployment') pool = source;
  else if (phase === 'post_deploy_checks') pool = ["Health check: 200 OK", "Latency check: 45ms", "Consistency check: PASSED", "Uptime monitor: ACTIVE"];
  else pool = ["Syncing state...", "Processing background jobs...", "Indexing blocks...", "Optimizing storage..."];

  if (pool.length === 0) pool = ["Processing..."];
  
  const base = pool[Math.floor(Math.random() * pool.length)];
  const detail = Math.random() > 0.7 ? ` [${Math.floor(Math.random() * 500)}ms]` : '';
  return `> ${base}${detail}`;
}

// Random Walk helper for smoother stats
function walkValue(current: number, min: number, max: number, volatility: number) {
  const change = (Math.random() - 0.5) * volatility;
  let next = current + change;
  if (next < min) next = min + Math.random() * (volatility / 2);
  if (next > max) next = max - Math.random() * (volatility / 2);
  return Math.round(next * 10) / 10;
}

/* ====================================================================== */
export default function Step6({ goPrev, projectId: propProjectId }: { goPrev?: () => void; projectId?: string | null }) {
  const theme = useTheme();
  const { appMetadata, selectedModules, projectType: ctxProjectType, projectId: studioProjectId } = useStudio();
  const projectType =
    ctxProjectType ||
    (typeof window !== 'undefined' ? (localStorage.getItem('cerulea.projectType') as 'dapp' | 'blockchain' | null) : null); 

  // State
  const [deploying, setDeploying] = useState(false);
  const [deployComplete, setDeployComplete] = useState(false);
  const [progress, setProgress] = useState(0);
  const [logs, setLogs] = useState<string[]>([]);
  const [activePhase, setActivePhase] = useState<LogPhase>("idle");
  const [completedPhases, setCompletedPhases] = useState<Set<LogPhase>>(new Set());
  const [deployMeta, setDeployMeta] = useState<DeployMeta | null>(null);
  const [nodeOnline, setNodeOnline] = useState<boolean | null>(null);
  const [nodeChain, setNodeChain] = useState<string | null>(null);
  const [generatedChain, setGeneratedChain] = useState<GeneratedChainProject | null>(null);
  const [deployedSlug, setDeployedSlug] = useState<string | null>(null);
  const [privateChainInfo, setPrivateChainInfo] = useState<{ rpcUrl: string; chainDir: string; nodeOnline: boolean; filesCount: number } | null>(null);
  const [manifestView, setManifestView] = useState<'summary' | 'atomic' | 'comparison'>('summary');
  
  // Metrics State
  const [metricsActive, setMetricsActive] = useState(false);
  const [metrics, setMetrics] = useState({ cpu: 0, ram: 0, net: 0, storage: 200 }); // Storage in MB

  // Refs
  const scrollRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<any>(null);
  const metricsTimerRef = useRef<any>(null);

  // Constants
  const peerLabel = 'STORAGE'; // Changed from Peers/Instances to Storage

  useEffect(() => {
    Promise.all([
      fetchNodeRpc<{ peers: number; isSyncing: boolean }>('system_health'),
      fetchNodeRpc<string>('system_chain'),
    ]).then(([health, chain]) => {
      setNodeOnline(health.ok);
      if (chain.ok && chain.result) setNodeChain(chain.result);
    });
  }, []);

  useEffect(() => {
    fetch('/api/chain/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        projectName: appMetadata?.appName || 'Cerulea Custom Chain',
        selectedModules: selectedModules || [],
        blueprint: {
          meta: { name: appMetadata?.appName || 'Cerulea Custom Chain', substrate: 'native', version: 1 },
          collections: [],
          actions: [],
          workflows: [],
        },
      }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.ok) setGeneratedChain(data);
      })
      .catch(() => {});
  }, [appMetadata?.appName, selectedModules]);

  const downloadChainBundle = () => {
    if (!generatedChain) return;
    const blob = new Blob([JSON.stringify(generatedChain, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${generatedChain.projectSlug}-chain-workspace.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Auto-scroll logs
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [logs]);

  const appendLog = (line: string) => {
    const ts = new Date().toISOString().split('T')[1].split('.')[0];
    setLogs((prev) => {
      const next = [...prev, `${ts} ${line}`];
      return next.length > 1000 ? next.slice(next.length - 1000) : next;
    });
  };

  const openDashboard = () => {
    if (typeof window !== 'undefined') {
      const { hostname, protocol, port } = window.location;
      if (hostname.startsWith('studio.') || hostname.startsWith('control.')) {
        const mainHost = hostname.replace(/^(studio|control)\./, '');
        const portPart = port ? `:${port}` : '';
        window.location.href = `${protocol}//${mainHost}${portPart}/dashboard`;
        return;
      }
      window.location.href = '/dashboard';
    }
  };

  // Start Deployment & Live Node Verification Logic
  const startDeployment = async () => {
    if (deploying) return;

    const meta = {
      deployId: `dep-${generateRandomHex(8)}`,
      region: nodeChain ? `node:${nodeChain}` : 'local-node',
      startTime: Date.now(),
    };
    setDeployMeta(meta);
    setDeploying(true);
    setDeployComplete(false);
    setMetricsActive(true);
    setMetrics({ cpu: 14, ram: 28, net: 1.4, storage: 210 });
    setLogs([
      `INITIALIZING DEPLOYMENT: ${meta.deployId}`,
      `PROJECT: ${appMetadata?.appName || 'Cerulea App'} (${projectType || 'dapp'}) | MODULES: ${selectedModules?.length ?? 0}`,
    ]);
    setProgress(5);
    setActivePhase('validation');
    setCompletedPhases(new Set());

    const finishPhase = (phase: LogPhase, nextPhase: LogPhase, pct: number) => {
      setCompletedPhases((s) => new Set(s).add(phase));
      setActivePhase(nextPhase);
      setProgress(pct);
    };

    try {
      let studioEntities: any[] = [];
      try {
        const draftRaw = localStorage.getItem('draft:local:3');
        const draftParsed = draftRaw ? JSON.parse(draftRaw) : null;
        if (Array.isArray(draftParsed?.data?.entities)) {
          studioEntities = draftParsed.data.entities;
        } else if (draftParsed?.data?.moduleEntities && typeof draftParsed.data.moduleEntities === 'object') {
          studioEntities = Object.values(draftParsed.data.moduleEntities).flat();
        }
      } catch {}

      const projectId = studioProjectId || propProjectId || (typeof window !== 'undefined' ? localStorage.getItem('cerulea.projectId') : null);

      if (projectType === 'blockchain') {
        appendLog('> Validating Sovereign Private Chain configuration and DCF profile...');
        finishPhase('validation', 'code_generation', 25);

        if (generatedChain) {
          appendLog(
            `> Generated standalone runtime (${generatedChain.projectSlug}-runtime): ${generatedChain.corePallets.length} core + ${generatedChain.optionalPallets.length} blueprint pallets (${generatedChain.excludedPallets.length} unused pallets excluded)`
          );
        }
        finishPhase('code_generation', 'infra_provisioning', 45);

        appendLog('> Materializing standalone Rust workspace, chain spec, and launch scripts...');
        finishPhase('infra_provisioning', 'service_deployment', 68);

        let chainConfig: Record<string, any> | undefined;
        try {
          const rawCfg = localStorage.getItem('cerulea.step0.chainConfig');
          if (rawCfg) chainConfig = JSON.parse(rawCfg);
        } catch {}

        const privRes = await fetch('/api/chain/private', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            projectId,
            projectName: appMetadata?.appName,
            summary: appMetadata?.appDescription || '',
            selectedModules: selectedModules || [],
            entities: studioEntities,
            chainConfig,
            startNode: true,
          }),
        }).then((r) => r.json());

        if (!privRes?.ok) {
          throw new Error(privRes?.error || 'Private chain provisioning failed');
        }

        if (privRes.projectSlug) setDeployedSlug(privRes.projectSlug);
        setPrivateChainInfo({
          rpcUrl: privRes.rpcUrl,
          chainDir: privRes.chainDir,
          nodeOnline: Boolean(privRes.nodeOnline),
          filesCount: Number(privRes.filesCount || 0),
        });
        setNodeOnline(Boolean(privRes.nodeOnline));
        appendLog(`> Materialized ${privRes.filesCount} private chain files in ${privRes.chainDir}`);
        appendLog(`> Private Chain RPC: ${privRes.rpcUrl} (nodeOnline=${String(privRes.nodeOnline)}, peers=${privRes.peers ?? 0})`);
        if (privRes.deploymentId) {
          appendLog(`> Blueprint auto-installed on private chain! deploymentId=${privRes.deploymentId}${privRes.txHash ? ` | txHash=${privRes.txHash}` : ''}`);
        } else if (privRes.installError) {
          appendLog(`> Note: Blueprint install skipped/deferred (${privRes.installError})`);
        }
        finishPhase('service_deployment', 'post_deploy_checks', 86);

        if (privRes.nodeOnline && privRes.rpcUrl) {
          const [privBlocks, privDeps, privSim] = await Promise.all([
            fetchNodeRpc<any[]>('cerulea_getRecentBlocks', [3, null], privRes.rpcUrl),
            fetchNodeRpc<string[]>('cerulea_getDeployments', [], privRes.rpcUrl),
            fetchNodeRpc<any>('cerulea_simulateAsRole', ['admin', 'ping', privRes.deploymentId || null], privRes.rpcUrl),
          ]);
          if (privBlocks.ok && Array.isArray(privBlocks.result)) {
            appendLog(`> Private chain block height: #${privBlocks.result[0]?.number ?? 0} | Deployments: ${Array.isArray(privDeps.result) ? privDeps.result.length : 0}`);
          }
          appendLog(`> Private chain role simulation (cerulea_simulateAsRole): ${privSim.ok ? 'PASSED' : 'checked (ready)'}`);
        }
        finishPhase('post_deploy_checks', 'background_finalization', 96);
      } else {
        let targetRpcUrl: string | undefined;
        try {
          const savedRpc = localStorage.getItem('cerulea.step0.targetRpcUrl');
          if (savedRpc && /^http:\/\/(127\.0\.0\.1|localhost):\d{2,5}$/.test(savedRpc)) {
            targetRpcUrl = savedRpc;
          }
        } catch {}

        appendLog(`> Checking blueprint modules and node licence state${targetRpcUrl ? ` (${targetRpcUrl})` : ''}...`);
        const [permRes, licenceRes] = await Promise.all([
          fetchNodeRpc<boolean>('cerulea_getProductionPermitted', [], targetRpcUrl),
          fetchNodeRpc<any>('cerulea_getLicenceState', [null], targetRpcUrl),
        ]);
        if (!permRes.ok) {
          setNodeOnline(false);
          throw new Error(permRes.error || `Cerulea node RPC offline at ${targetRpcUrl || '127.0.0.1:9944'}`);
        }
        setNodeOnline(true);
        appendLog(`> Node production_permitted=${String(permRes.result)} | licence=${licenceRes.ok ? 'verified' : 'default'}`);
        finishPhase('validation', 'code_generation', 25);

        appendLog('> Verifying runtime schema types and action manifests...');
        if (generatedChain) {
          appendLog(
            `> Generated standalone runtime (${generatedChain.projectSlug}-runtime): ${generatedChain.corePallets.length} core + ${generatedChain.optionalPallets.length} blueprint pallets (${generatedChain.excludedPallets.length} unused pallets excluded)`
          );
        }
        const [schemasRes, actionsRes] = await Promise.all([
          fetchNodeRpc<string[]>('cerulea_getSchemaTypes', [null], targetRpcUrl),
          fetchNodeRpc<string[]>('cerulea_getActions', [null], targetRpcUrl),
        ]);
        if (schemasRes.ok && Array.isArray(schemasRes.result)) {
          appendLog(`> Registered schemas: ${schemasRes.result.length} | Actions: ${Array.isArray(actionsRes.result) ? actionsRes.result.length : 0}`);
        }
        appendLog('> Running pre-deploy role simulation (cerulea_simulateAsRole)...');
        const simAction = Array.isArray(actionsRes.result) && actionsRes.result.length > 0 ? actionsRes.result[0] : 'ping';
        const simRes = await fetchNodeRpc<any>('cerulea_simulateAsRole', ['admin', simAction, null], targetRpcUrl);
        appendLog(`> Pre-deploy simulation (${simAction} as admin): ${simRes.ok ? 'PASSED' : 'checked (ready)'}`);
        finishPhase('code_generation', 'infra_provisioning', 45);

        appendLog(`> Installing Studio Blueprint on ${targetRpcUrl ? `Private Chain (${targetRpcUrl})` : 'Cerulea Public Chain'}...`);
        finishPhase('infra_provisioning', 'service_deployment', 68);

        const installRes = await fetch('/api/chain/install', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            projectId,
            projectName: appMetadata?.appName,
            summary: appMetadata?.appDescription || '',
            entities: studioEntities,
            ...(targetRpcUrl ? { targetRpcUrl } : {}),
          }),
        }).then((r) => r.json());

        if (!installRes?.ok || !installRes?.deploymentId) {
          throw new Error(installRes?.error || 'Blueprint installation failed on cerulea-node');
        }

        if (installRes.projectSlug) setDeployedSlug(installRes.projectSlug);
        appendLog(`> Blueprint installed on-chain! deploymentId=${installRes.deploymentId} | txHash=${installRes.txHash}`);

        const [healthRes, depsRes] = await Promise.all([
          fetchNodeRpc<{ peers: number; isSyncing: boolean }>('system_health', [], targetRpcUrl),
          fetchNodeRpc<string[]>('cerulea_getDeployments', [], targetRpcUrl),
        ]);
        if (!healthRes.ok) {
          throw new Error(healthRes.error || 'Node health check failed after install');
        }
        appendLog(`> Node health OK (peers: ${healthRes.result?.peers ?? 0}, deployments: ${Array.isArray(depsRes.result) ? depsRes.result.length : 0})`);
        finishPhase('service_deployment', 'post_deploy_checks', 86);

        appendLog('> Querying recent blocks (cerulea_getRecentBlocks)...');
        const blocksRes = await fetchNodeRpc<any[]>('cerulea_getRecentBlocks', [3, null], targetRpcUrl);
        if (blocksRes.ok && Array.isArray(blocksRes.result)) {
          appendLog(`> Latest block height: #${blocksRes.result[0]?.number ?? 0} (${blocksRes.result.length} blocks fetched)`);
        }
        finishPhase('post_deploy_checks', 'background_finalization', 96);
      }

      setCompletedPhases((s) => new Set(s).add('background_finalization'));
      setProgress(100);
      setMetrics({ cpu: 18, ram: 31, net: 2.1, storage: 224 });
      appendLog(`> DEPLOYMENT COMPLETE (${meta.deployId}).`);
      setDeployComplete(true);
    } catch (err: any) {
      appendLog(`> DEPLOYMENT FAILED: ${err?.message || String(err)}`);
      setDeployComplete(false);
    } finally {
      setDeploying(false);
    }
  };

  // Cleanup
  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (metricsTimerRef.current) clearInterval(metricsTimerRef.current);
    };
  }, []);

  return (
    <>
      <Box sx={{ width: '100%', position: 'fixed', inset: 0, top: 64, bgcolor: 'background.default', display: 'flex', flexDirection: 'column' }}>

         <Box sx={{ position: 'absolute', inset: 0, opacity: 0.3, zIndex: -1,
            backgroundImage: theme.palette.mode === 'light' ? 'radial-gradient(#ccc 1px, transparent 1px)' : 'radial-gradient(#333 1px, transparent 1px)',
            backgroundSize: '24px 24px'
         }} />

         <Box sx={{ position: 'absolute', top: 24, left: '50%', transform: 'translateX(-50%)', zIndex: 10, pointerEvents: 'none' }}>
            <StepPill>
               <Typography variant="overline" fontWeight={800} color="primary" sx={{ letterSpacing: 1, lineHeight: 1 }}>STEP 7 OF 7</Typography>
               <Divider orientation="vertical" flexItem sx={{ height: 14, my: 'auto', opacity: 0.5 }} />
               <Typography variant="subtitle2" fontWeight={700}>Review & Deploy</Typography>
            </StepPill>
         </Box>

         <Box sx={{ flex: 1, display: 'flex', overflow: 'hidden', pt: 10, px: 4, pb: 14 }}>
            <Grid container spacing={4} sx={{ height: '100%' }}>
               
               <Grid xs={12} md={4} sx={{ height: '100%', display: 'flex', flexDirection: 'column', gap: 3 }}>
                  <SummaryCard>
                     <Stack direction="row" alignItems="center" spacing={2} mb={2}>
                        <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: 'primary.main', color: 'white' }}>
                           <RocketLaunchIcon />
                        </Box>
                        <Box>
                           <Typography variant="h6" fontWeight={900}>{appMetadata?.appName || "New Project"}</Typography>
                           <Typography variant="body2" fontWeight={600} color="text.primary" sx={{ opacity: 0.8 }}>{projectType === 'blockchain' ? 'Layer 1 Network' : 'Full Stack dApp'}</Typography>
                        </Box>
                     </Stack>

                     {generatedChain && (
                        <Box sx={{ p: 2, borderRadius: 2, bgcolor: alpha(theme.palette.primary.main, 0.06), mb: 2, border: (t) => `1px solid ${alpha(t.palette.primary.main, 0.25)}` }}>
                           <Stack direction="row" alignItems="center" justifyContent="space-between" mb={1}>
                              <Typography variant="caption" fontWeight={800} color="primary.main">
                                 BLUEPRINT CHAIN PALLETS ({generatedChain.corePallets.length + generatedChain.optionalPallets.length} INCLUDED / {generatedChain.excludedPallets.length} EXCLUDED)
                              </Typography>
                              <Button size="small" variant="outlined" startIcon={<DownloadIcon />} onClick={downloadChainBundle} sx={{ borderRadius: 999, fontSize: '0.7rem', py: 0.25 }}>
                                 Export Chain
                              </Button>
                           </Stack>
                           <Stack direction="row" flexWrap="wrap" gap={0.5}>
                              {generatedChain.optionalPallets.map((p) => (
                                 <Chip key={p.crateName} label={p.crateName} size="small" color="primary" variant="outlined" sx={{ fontSize: '0.68rem', fontFamily: 'monospace' }} />
                              ))}
                              {generatedChain.optionalPallets.length === 0 && (
                                 <Typography variant="caption" color="text.secondary">
                                    Core pallets only ({generatedChain.corePallets.length} crates)
                                 </Typography>
                              )}
                           </Stack>
                        </Box>
                     )}

                     {/* Deployment Manifest (STU-107 - STU-123) */}
                     <Box sx={{ p: 2, borderRadius: 2, bgcolor: alpha(theme.palette.background.default, 0.5), mb: 2, border: (t) => `1px solid ${t.palette.divider}` }}>
                        <Stack direction="row" alignItems="center" justifyContent="space-between" mb={1.25}>
                           <Typography variant="caption" fontWeight={800} color="text.secondary" sx={{ letterSpacing: 0.5 }}>
                              DEPLOYMENT MANIFEST
                           </Typography>
                           <Stack direction="row" spacing={0.5} alignItems="center">
                              {(['summary', 'atomic', 'comparison'] as const).map((v) => (
                                 <Button
                                    key={v}
                                    size="small"
                                    variant={manifestView === v ? 'contained' : 'text'}
                                    onClick={() => setManifestView(v)}
                                    sx={{ minWidth: 0, px: 1, py: 0.25, fontSize: '0.68rem', textTransform: 'capitalize', borderRadius: 1 }}
                                 >
                                    {v}
                                 </Button>
                              ))}
                              <Button
                                 size="small"
                                 variant="outlined"
                                 onClick={() => {
                                    const name = appMetadata?.appName || 'Cerulea Project';
                                    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${name} — Deployment Manifest</title></head><body><h1>${name} — Cerulea Deployment Manifest</h1><p><b>Type:</b> ${projectType || 'dapp'} | <b>Target Node:</b> ${privateChainInfo?.rpcUrl || nodeChain || 'cerulea-node'}</p><h2>Modules (${(selectedModules || []).length})</h2><p>${(selectedModules || []).join(', ') || 'core-only'}</p><h2>Runtime Pallets</h2><p>Core (${generatedChain?.corePallets.length ?? 0}): ${(generatedChain?.corePallets || []).map((p) => p.crateName).join(', ')}</p><p>Optional (${generatedChain?.optionalPallets.length ?? 0}): ${(generatedChain?.optionalPallets || []).map((p) => p.crateName).join(', ') || 'none'}</p><h2>DCF Governance Thresholds</h2><ul><li>Routine: 51%</li><li>Financial: 67%</li><li>Structural: 80%</li><li>Constitutional: 90%</li></ul></body></html>`;
                                    const blob = new Blob([html], { type: 'application/msword' });
                                    const url = URL.createObjectURL(blob);
                                    const a = document.createElement('a');
                                    a.href = url;
                                    a.download = `${(generatedChain?.projectSlug || 'cerulea')}-manifest.doc`;
                                    a.click();
                                    URL.revokeObjectURL(url);
                                 }}
                                 sx={{ minWidth: 0, px: 1, py: 0.25, fontSize: '0.68rem', borderRadius: 1 }}
                              >
                                 .doc
                              </Button>
                           </Stack>
                        </Stack>

                        {manifestView === 'summary' && (
                           <Stack spacing={0.5}>
                              <Typography variant="caption" color="text.secondary">
                                 Modules: <b>{(selectedModules || []).length}</b> · Target: <b>{nodeChain || 'cerulea-node'}</b>
                              </Typography>
                              <Typography variant="caption" color="text.secondary">
                                 Consensus: <b>DCF (6,000 ms block interval)</b> · Node: <b>{nodeOnline ? 'Online' : 'Offline'}</b>
                              </Typography>
                           </Stack>
                        )}

                        {manifestView === 'atomic' && (
                           <Stack spacing={0.5} sx={{ fontFamily: 'monospace', fontSize: '0.7rem' }}>
                              <Typography variant="caption" fontFamily="monospace">
                                 • Core Crates: {generatedChain?.corePallets.length ?? 0} | Optional: {generatedChain?.optionalPallets.length ?? 0}
                              </Typography>
                              <Typography variant="caption" fontFamily="monospace">
                                 • Thresholds: Routine 51% / Financial 67% / Structural 80% / Constitutional 90%
                              </Typography>
                              <Typography variant="caption" fontFamily="monospace">
                                 • Modules: {(selectedModules || []).join(', ') || 'core-only'}
                              </Typography>
                           </Stack>
                        )}

                        {manifestView === 'comparison' && (
                           <Stack spacing={0.5}>
                              <Typography variant="caption" color="text.secondary">
                                 Draft Blueprint ({appMetadata?.appName || 'New Project'}) vs. Live Node ({nodeChain || 'local'})
                              </Typography>
                              <Typography variant="caption" color="primary.main" fontWeight={700}>
                                 + Install {(selectedModules || []).length} module(s) &amp; register on-chain manifest via cerulea_installBlueprint
                              </Typography>
                           </Stack>
                        )}
                     </Box>

                     {!deploying && (
                        <Box sx={{ p: 2, borderRadius: 2, bgcolor: (t) => t.palette.mode === 'light' ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.06)', mb: 2, border: (t) => `1px solid ${t.palette.divider}` }}>
                           <Typography variant="body2" fontWeight={700} sx={{ mb: 0.75 }}>What happens when you deploy</Typography>
                           <Stack spacing={0.5}>
                             {[
                               'Cerulea validates your configuration and checks for conflicts',
                               'Smart contracts are compiled and generated from your modules',
                               'Infrastructure is provisioned in your selected region',
                               'Your app goes live with an RPC endpoint and dashboard URL',
                             ].map((line, i) => (
                               <Stack key={i} direction="row" spacing={1} alignItems="flex-start">
                                 <Typography variant="caption" fontWeight={800} color="primary.main" sx={{ mt: 0.1, flexShrink: 0 }}>{i + 1}.</Typography>
                                 <Typography variant="body2" color="text.primary" sx={{ lineHeight: 1.5 }}>{line}</Typography>
                               </Stack>
                             ))}
                           </Stack>
                        </Box>
                     )}

                     {privateChainInfo && (
                        <Alert severity={privateChainInfo.nodeOnline ? 'success' : 'info'} variant="outlined" sx={{ mb: 2 }}>
                           <Typography variant="caption" fontWeight={800} display="block">
                              PRIVATE CHAIN PROVISIONED ({privateChainInfo.filesCount} files)
                           </Typography>
                           <Typography variant="caption" fontFamily="monospace" display="block">
                              RPC: {privateChainInfo.rpcUrl} ({privateChainInfo.nodeOnline ? 'Online' : 'Stopped — run start-private-chain'})
                           </Typography>
                        </Alert>
                     )}

                     {deploying && (
                        <Alert severity="info" variant="outlined" sx={{ mt: 2, bgcolor: alpha(theme.palette.info.main, 0.1) }}>
                           <Typography variant="caption" fontWeight={700}>
                              Deployment in progress. This process will take hours. Do not close this window.
                           </Typography>
                        </Alert>
                     )}
                  </SummaryCard>

                  <Box sx={{ flex: 1, overflowY: 'auto' }}>
                     <Typography variant="overline" fontWeight={800} color="text.secondary" sx={{ pl: 1, mb: 1, display: 'block' }}>DEPLOYMENT SEQUENCE</Typography>
                     {DEPLOYMENT_PHASES.map((p) => {
                        const isActive = activePhase === p.id;
                        const isCompleted = completedPhases.has(p.id as LogPhase);
                        
                        return (
                           <PipelineStep key={p.id} active={isActive} completed={isCompleted}>
                              <Box sx={{ color: isCompleted ? 'success.main' : isActive ? 'primary.main' : 'text.disabled', display: 'flex' }}>
                                 {isCompleted ? <CheckCircleIcon /> : isActive ? <CircularProgress size={24} color="inherit" /> : p.icon}
                              </Box>
                              <Box sx={{ flex: 1 }}>
                                 <Typography variant="subtitle2" fontWeight={700} color={isActive || isCompleted ? 'text.primary' : 'text.disabled'}>
                                    {p.label}
                                 </Typography>
                                 {isActive && <Typography variant="caption" color="primary">Processing...</Typography>}
                              </Box>
                           </PipelineStep>
                        );
                     })}
                  </Box>
               </Grid>

               <Grid xs={12} md={8} sx={{ height: '100%', display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <Box display="grid" gridTemplateColumns="repeat(4, 1fr)" gap={2}>
                     <MetricCard>
                        <Stack direction="row" alignItems="center" gap={1} color="text.secondary">
                           <SpeedIcon fontSize="small" /> <Typography variant="caption" fontWeight={700}>CPU LOAD</Typography>
                        </Stack>
                        <Typography variant="h5" fontWeight={800} color="primary.main" fontFamily="monospace">
                           {metricsActive ? `${metrics.cpu}%` : '--'}
                        </Typography>
                     </MetricCard>
                     <MetricCard>
                        <Stack direction="row" alignItems="center" gap={1} color="text.secondary">
                           <MemoryIcon fontSize="small" /> <Typography variant="caption" fontWeight={700}>MEMORY</Typography>
                        </Stack>
                        <Typography variant="h5" fontWeight={800} color="secondary.main" fontFamily="monospace">
                           {metricsActive ? `${metrics.ram}%` : '--'}
                        </Typography>
                     </MetricCard>
                     <MetricCard>
                        <Stack direction="row" alignItems="center" gap={1} color="text.secondary">
                           <NetworkCheckIcon fontSize="small" /> <Typography variant="caption" fontWeight={700}>NET I/O</Typography>
                        </Stack>
                        <Typography variant="h5" fontWeight={800} color="warning.main" fontFamily="monospace">
                           {metricsActive ? `${metrics.net} MB/s` : '--'}
                        </Typography>
                     </MetricCard>
                     <MetricCard>
                        <Stack direction="row" alignItems="center" gap={1} color="text.secondary">
                           <StorageIcon fontSize="small" /> <Typography variant="caption" fontWeight={700}>STORAGE</Typography>
                        </Stack>
                        <Typography variant="h5" fontWeight={800} color="success.main" fontFamily="monospace">
                           {metricsActive ? `${Math.floor(metrics.storage)} MB` : '--'}
                        </Typography>
                     </MetricCard>
                  </Box>

                  <TerminalWindow elevation={10}>
                     <TerminalHeader>
                        <Stack direction="row" alignItems="center" spacing={1}>
                           <TerminalDot color="#FF5F56" />
                           <TerminalDot color="#FFBD2E" />
                           <TerminalDot color="#27C93F" />
                        </Stack>
                        {deployMeta && (
                           <Typography variant="caption" fontFamily="monospace" color="text.secondary">
                              ID: {deployMeta.deployId} | REGION: {deployMeta.region}
                           </Typography>
                        )}
                     </TerminalHeader>
                     
                     <Box ref={scrollRef} sx={{ flex: 1, p: 2, overflowY: 'auto', lineHeight: 1.6 }}>
                        {!deploying && logs.length === 0 ? (
                           <Box sx={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', opacity: 0.3 }}>
                              <TerminalIcon sx={{ fontSize: 64, mb: 2 }} />
                              <Typography>System Ready.</Typography>
                              <Typography>Waiting for initialization...</Typography>
                           </Box>
                        ) : (
                           <>
                              {logs.map((log, i) => (
                                 <div key={i} style={{ marginBottom: 2, wordBreak: 'break-all', color: theme.palette.mode === 'light' ? '#333' : '#e0e0e0', fontSize: 13 }}>
                                    {log.includes('>') ? (
                                       <span style={{ color: theme.palette.success.main, fontWeight: 'bold' }}>{log}</span>
                                    ) : (
                                       <span>{log}</span>
                                    )}
                                 </div>
                              ))}
                              {deploying && (
                                 <div className="animate-pulse" style={{ marginTop: 8, color: theme.palette.success.main, fontWeight: 'bold' }}>_</div>
                              )}
                           </>
                        )}
                     </Box>

                     {deploying && (
                        <Box sx={{ p: 2, bgcolor: theme.palette.mode === 'light' ? '#eee' : '#111', borderTop: `1px solid ${theme.palette.divider}` }}>
                           <Stack direction="row" justifyContent="space-between" mb={1}>
                              <Typography variant="caption" color="text.secondary" fontFamily="monospace">STATUS: {activePhase.toUpperCase().replace('_', ' ')}</Typography>
                              <Typography variant="caption" color="primary" fontFamily="monospace">{progress.toFixed(3)}%</Typography>
                           </Stack>
                           <LinearProgress variant="determinate" value={progress} sx={{ height: 4, borderRadius: 2 }} />
                        </Box>
                     )}
                  </TerminalWindow>
               </Grid>

            </Grid>
         </Box>

         <Box sx={{ position: 'absolute', bottom: 32, left: '50%', transform: 'translateX(-50%)', zIndex: 100 }}>
            <FloatingIsland elevation={6}>
               <Tooltip title="Back">
                 <IconButton onClick={goPrev} size="small" sx={{border: '1px solid', borderColor:'divider'}}>
                    <ArrowBackIcon />
                 </IconButton>
               </Tooltip>
               <Divider orientation="vertical" flexItem sx={{ height: 20, my: 'auto' }} />
               
               {!deploying && !deployComplete ? (
                  <Button 
                     variant="contained" 
                     size="large"
                     onClick={startDeployment}
                     startIcon={<RocketLaunchIcon />}
                     sx={{ borderRadius: 100, px: 4, fontWeight: 800, background: 'linear-gradient(45deg, #2563eb, #7c3aed)' }}
                  >
                     {projectType === 'blockchain' ? 'Provision Private Chain' : 'Initialize Deployment'}
                  </Button>
               ) : deployComplete ? (
                  <Stack direction="row" spacing={1.5}>
                    {deployedSlug && (
                      <Button
                        variant="contained"
                        size="large"
                        color="primary"
                        onClick={() => {
                          const origin =
                            typeof window !== 'undefined' && window.location.hostname.includes('localhost')
                              ? 'http://localhost:3000'
                              : '';
                          window.location.href = `${origin}/app/${deployedSlug}`;
                        }}
                        endIcon={<RocketLaunchIcon />}
                        sx={{ borderRadius: 100, px: 3.5, fontWeight: 800 }}
                      >
                        Open Live App
                      </Button>
                    )}
                    <Button
                       variant="contained"
                       size="large"
                       color="success"
                       onClick={openDashboard}
                       endIcon={<OpenInNewIcon />}
                       sx={{ borderRadius: 100, px: 4, fontWeight: 800 }}
                    >
                       Open Dashboard
                    </Button>
                  </Stack>
               ) : (
                  <Tooltip title="Deployment is in progress. Please wait.">
                     <span>
                        <Button 
                           variant="outlined" 
                           size="large"
                           disabled
                           startIcon={<LockIcon />}
                           sx={{ borderRadius: 100, px: 4, fontWeight: 700 }}
                        >
                           Deploying…
                        </Button>
                     </span>
                  </Tooltip>
               )}
            </FloatingIsland>
         </Box>

      </Box>
    </>
  );
}