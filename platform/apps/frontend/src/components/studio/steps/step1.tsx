'use client';

import * as React from 'react';
import StepGuidance from '@/components/studio/StepGuidance';
import { useTheme, alpha, styled } from '@mui/material/styles';
import {
  Box, Stack, Paper, Typography, TextField, Chip, Button,
  Divider, CircularProgress, Alert, MenuItem, Select, InputLabel, FormControl,
  IconButton, Tooltip, Collapse, Fade, Dialog, DialogTitle, DialogContent, DialogActions
} from '@mui/material';

// Icons
import KeyboardArrowLeftIcon from '@mui/icons-material/KeyboardArrowLeft';
import KeyboardArrowRightIcon from '@mui/icons-material/KeyboardArrowRight';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import SaveIcon from '@mui/icons-material/Save';
import SearchIcon from '@mui/icons-material/Search';
import LayersIcon from '@mui/icons-material/Layers';
import AddIcon from '@mui/icons-material/Add';
import CloseIcon from '@mui/icons-material/Close';
import BoltIcon from '@mui/icons-material/Bolt';
import AutoFixHighIcon from '@mui/icons-material/AutoFixHigh';
import QuestionMarkIcon from '@mui/icons-material/QuestionMark';
import UndoIcon from '@mui/icons-material/Undo';
import RedoIcon from '@mui/icons-material/Redo';

import ReactFlow, {
  ReactFlowProvider, useReactFlow,
  Background, BackgroundVariant,
  MiniMap, Controls,
  useNodesState, useEdgesState,
  Node, Edge, addEdge,
  Connection, Position, Handle,
  BaseEdge, EdgeLabelRenderer, getSmoothStepPath, EdgeProps, MarkerType
} from 'reactflow';
import 'reactflow/dist/style.css';

import { useStudio } from '@/context/StudioContext';
import { saveBlueprintWithVersion } from '@/lib/project-state';
import {
  OUTCOME_CATALOGUE,
  resolveDependencyClosure,
  detectConflictsAndCycles,
  getDependantsOf,
  getValidConnectionPairs,
  type OutcomeEntry,
} from '@/lib/blueprint-canvas-engine';

/* ------------------ Types ------------------ */
type ProjectType = 'dapp' | 'blockchain';

type Module = {
  moduleId: string;
  title: string;
  projectType: ProjectType;
  category?: string;
  tags: string[];
  blurb?: string;
  longDescription?: string[];
  dependsOn?: string[];
  recommends?: string[];
  reasonByDepId?: Record<string, string>;
  configSchema?: any;
  __custom?: boolean;
};

type EdgeRel = 'requires' | 'feeds' | 'triggers' | 'governs';
type EdgeData = { rel: EdgeRel; derived?: boolean };

/* ---------------- Styled Components ---------------- */

// 1. The Floating Dock
const FloatingIsland = styled(Paper)(() => ({
  background: 'var(--c-surface-lowest)',
  border: '1px solid var(--c-outline-variant)',
  boxShadow: '0 8px 24px -4px rgba(0, 29, 50, 0.12)',
  borderRadius: 16,
  overflow: 'hidden',
  transition: 'all 150ms ease-out',
}));

// 2. The Step Indicator Pill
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

// 3. The Spotlight (Add Module)
const SpotlightDialog = styled(Dialog)(() => ({
  '& .MuiDialog-paper': {
    background: 'var(--c-surface-lowest)',
    borderRadius: 16,
    border: '1px solid var(--c-outline-variant)',
    boxShadow: '0 16px 40px rgba(0, 29, 50, 0.16)',
    width: '100%',
    maxWidth: 600,
    margin: 16,
    position: 'absolute',
    top: 100,
  },
}));

// 4. The Help Dialog
const HelpDialog = styled(Dialog)(() => ({
  '& .MuiDialog-paper': {
    background: 'var(--c-surface-lowest)',
    backgroundImage: 'none',
    borderRadius: 16,
    border: '1px solid var(--c-outline-variant)',
    boxShadow: '0 16px 40px rgba(0, 29, 50, 0.16)',
  },
}));

const ScrollBox = styled(Box)(({ theme }) => ({
  overflowY: 'auto',
  '&::-webkit-scrollbar': { width: '6px' },
  '&::-webkit-scrollbar-track': { background: 'transparent' },
  '&::-webkit-scrollbar-thumb': {
    backgroundColor: theme.palette.mode === 'light' ? 'rgba(0,0,0,0.1)' : 'rgba(255,255,255,0.1)',
    borderRadius: '3px',
  },
}));

/* ---------------- Helpers ---------------- */
async function safeJson<T = any>(r: Response): Promise<T> {
  const txt = await r.text();
  if (!txt) throw new Error(`Empty response (status ${r.status})`);
  try { return JSON.parse(txt) as T; } catch { throw new Error(`Non-JSON response (status ${r.status})`); }
}
function blurbFromJson(m: Module): string {
  if (m.blurb && m.blurb.trim()) return m.blurb.trim();
  const firstPara = (m.longDescription?.[0] || '').trim();
  if (firstPara) return firstPara.length > 140 ? firstPara.slice(0, 137) + '…' : firstPara;
  return m.title;
}

const EDGE_LABEL: Record<EdgeRel, string> = {
  requires: 'REQUIRES',
  feeds: 'FEEDS',
  triggers: 'TRIGGERS',
  governs: 'GOVERNS',
};

const EDGE_STYLE: Record<EdgeRel, { stroke: string; dash?: string }> = {
  requires: { stroke: '#64748b' },
  feeds: { stroke: '#004AAD' },
  triggers: { stroke: '#EEC000', dash: '6 4' },
  governs: { stroke: '#30B700', dash: '2 4' },
};

/* ---------------- Custom Node ---------------- */
type ModuleNodeData = {
  moduleId: string;
  title: string;
  group?: string;
  blurb?: string;
  category?: string;
  tags?: string[];
  outcomeStatement?: string;
  removalImpact?: string;
  config?: Record<string, any>;
};

function ModuleNode({ data, selected }: { data: ModuleNodeData; selected: boolean }) {
  const theme = useTheme();
  const isLight = theme.palette.mode === 'light';

  const accentColor = React.useMemo(() => {
    const colors = ['#6366f1', '#ec4899', '#14b8a6', '#f59e0b', '#8b5cf6'];
    let hash = 0;
    for (let i = 0; i < data.moduleId.length; i++) hash += data.moduleId.charCodeAt(i);
    return colors[hash % colors.length];
  }, [data.moduleId]);

  const tooltipContent = (
    <Box sx={{ maxWidth: 280, p: 0.5 }}>
      <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 1 }}>
        <Box sx={{ width: 28, height: 28, borderRadius: 1.5, bgcolor: alpha(accentColor, 0.15), display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <BoltIcon sx={{ fontSize: 16, color: accentColor }} />
        </Box>
        <Box>
          <Typography variant="subtitle2" fontWeight={800} sx={{ lineHeight: 1.2 }}>{data.title}</Typography>
          {data.category && (
            <Typography variant="caption" sx={{ color: accentColor, fontWeight: 700, fontSize: '0.62rem', textTransform: 'uppercase', letterSpacing: 0.3 }}>
              {data.category}
            </Typography>
          )}
        </Box>
      </Stack>
      {data.outcomeStatement && (
        <Typography variant="caption" sx={{ display: 'block', mb: 0.75, color: 'primary.main', fontWeight: 700 }}>
          Outcome: {data.outcomeStatement}
        </Typography>
      )}
      {data.blurb && (
        <Typography variant="body2" sx={{ lineHeight: 1.55, mb: 0.75, color: 'text.primary', fontSize: '0.8rem' }}>
          Contributes: {data.blurb}
        </Typography>
      )}
      <Typography variant="caption" sx={{ display: 'block', mb: 1, color: 'text.secondary' }}>
        If removed: {data.removalImpact || 'Features depending on this module will stop working.'}
      </Typography>
      {data.tags && data.tags.length > 0 && (
        <Box sx={{ mb: 1 }}>
          <Typography variant="caption" fontWeight={800} sx={{ opacity: 0.5, letterSpacing: 0.5, display: 'block', mb: 0.5 }}>GENERATES</Typography>
          <Stack direction="row" flexWrap="wrap" gap={0.5}>
            {data.tags.slice(0, 5).map((t) => (
              <Chip key={t} label={t} size="small"
                sx={{ height: 17, fontSize: '0.58rem', fontWeight: 700, bgcolor: alpha(accentColor, 0.1), color: accentColor, border: 'none' }} />
            ))}
          </Stack>
        </Box>
      )}
      <Box sx={{ mt: 1, pt: 1, borderTop: '1px solid', borderColor: 'divider' }}>
        <Typography variant="caption" sx={{ opacity: 0.55, fontStyle: 'italic' }}>
          Click the node to configure parameters
        </Typography>
      </Box>
    </Box>
  );

  return (
    <Box sx={{ position: 'relative' }}>
      <Handle type="target" position={Position.Left} style={{ width: 10, height: 10, left: -5, border: '2px solid white', background: accentColor }} />
      <Tooltip title={tooltipContent} placement="right" arrow enterDelay={400} enterNextDelay={200}
        componentsProps={{
          tooltip: {
            sx: {
              bgcolor: isLight ? 'rgba(255,255,255,0.97)' : 'rgba(20,20,24,0.97)',
              color: 'text.primary',
              border: '1px solid',
              borderColor: 'divider',
              backdropFilter: 'blur(12px)',
              boxShadow: '0 8px 32px rgba(0,0,0,0.25)',
              borderRadius: 2,
              p: 1.5,
            },
          },
          arrow: { sx: { color: isLight ? 'rgba(255,255,255,0.97)' : 'rgba(20,20,24,0.97)' } },
        }}
      >
        <Paper
          elevation={selected ? 12 : 2}
          sx={{
            minWidth: 260,
            borderRadius: 3,
            overflow: 'hidden',
            border: '1px solid',
            borderColor: selected ? accentColor : (isLight ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.08)'),
            transition: 'all 0.3s cubic-bezier(0.25, 0.8, 0.25, 1)',
            background: isLight ? 'rgba(255,255,255,0.95)' : 'rgba(24,24,27,0.95)',
            backdropFilter: 'blur(10px)',
            boxShadow: selected ? `0 12px 30px ${alpha(accentColor, 0.3)}` : '0 4px 6px rgba(0,0,0,0.04)',
            transform: selected ? 'scale(1.02)' : 'scale(1)',
          }}
        >
          <Stack direction="row" alignItems="center" spacing={1.5} sx={{ p: 2, borderBottom: '1px solid', borderColor: 'divider' }}>
            <Box sx={{
              width: 32, height: 32, borderRadius: 2,
              bgcolor: alpha(accentColor, 0.1), color: accentColor,
              display: 'flex', alignItems: 'center', justifyContent: 'center'
            }}>
              <BoltIcon fontSize="small" />
            </Box>
            <Box sx={{ overflow: 'hidden' }}>
              <Typography variant="subtitle2" fontWeight={800} noWrap sx={{ fontSize: '0.9rem' }}>{data.title}</Typography>
              <Typography variant="caption" sx={{ fontFamily: 'monospace', opacity: 0.5, fontSize: '0.7rem' }}>{data.moduleId}</Typography>
            </Box>
          </Stack>
          {data.group && (
            <Box sx={{ px: 2, py: 1, bgcolor: alpha(accentColor, 0.04) }}>
              <Chip
                label={data.group} size="small"
                sx={{ height: 20, fontSize: '0.65rem', fontWeight: 700, borderRadius: 1, bgcolor: alpha(accentColor, 0.1), color: accentColor }}
              />
            </Box>
          )}
        </Paper>
      </Tooltip>
      <Handle type="source" position={Position.Right} style={{ width: 10, height: 10, right: -5, border: '2px solid white', background: accentColor }} />
    </Box>
  );
}
const nodeTypes = { module: ModuleNode };

/* -------------- Custom Edge -------------- */
function RelationEdge(props: EdgeProps<EdgeData>) {
  const { id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, markerEnd, data, selected } = props;
  const [edgePath, labelX, labelY] = getSmoothStepPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, borderRadius: 16 });
  const rel = (data?.rel ?? 'feeds') as EdgeRel;
  const edgeStyle = EDGE_STYLE[rel] || EDGE_STYLE.feeds;

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        markerEnd={rel === 'feeds' || rel === 'triggers' ? markerEnd : undefined}
        style={{
          strokeWidth: selected ? 3 : 2,
          stroke: selected ? '#6366f1' : edgeStyle.stroke,
          strokeDasharray: edgeStyle.dash,
          transition: 'all 0.2s',
        }}
      />
      <EdgeLabelRenderer>
        <div style={{ position: 'absolute', transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`, pointerEvents: 'all', zIndex: 10 }}>
          <Box sx={{
             bgcolor: selected ? edgeStyle.stroke : (t => t.palette.background.paper),
             color: selected ? 'white' : 'text.secondary',
             border: '1px solid', borderColor: selected ? 'transparent' : edgeStyle.stroke,
             borderRadius: 20, px: 1, py: 0.2, fontSize: '0.62rem', fontWeight: 800, letterSpacing: 0.5,
             boxShadow: '0 2px 8px rgba(0,0,0,0.08)'
          }}>
             {EDGE_LABEL[rel]}
          </Box>
        </div>
      </EdgeLabelRenderer>
    </>
  );
}
const edgeTypes = { relation: RelationEdge };

import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';

/* ---- Config Form ---- */
function FieldHelp({ description, example }: { description?: string; example?: string }) {
  if (!description && !example) return null;
  return (
    <Tooltip
      title={
        <Box sx={{ maxWidth: 220 }}>
          {description && <Typography variant="caption" sx={{ display: 'block', mb: example ? 0.5 : 0 }}>{description}</Typography>}
          {example && <Typography variant="caption" sx={{ opacity: 0.7 }}>Example: {example}</Typography>}
        </Box>
      }
      placement="top"
      arrow
    >
      <InfoOutlinedIcon sx={{ fontSize: 14, opacity: 0.5, cursor: 'help', flexShrink: 0, '&:hover': { opacity: 1 } }} />
    </Tooltip>
  );
}

function SchemaForm({ schema, value, onChange }: { schema: any; value: Record<string, any>; onChange: (patch: Record<string, any>) => void; }) {
  const props = schema?.properties || {};
  const entries = Object.entries<any>(props);
  if (!entries.length) return (
    <Box sx={{ textAlign: 'center', py: 2 }}>
      <Typography variant="caption" sx={{ opacity: 0.5, display: 'block' }}>No configuration needed</Typography>
      <Typography variant="caption" sx={{ opacity: 0.35, display: 'block', mt: 0.5 }}>This module works with its default settings.</Typography>
    </Box>
  );

  return (
    <Stack spacing={2}>
      {entries.map(([key, def]) => {
        const label = def.title || key;
        const description = def.description;
        const example = def.examples?.[0] ?? def.default;
        const v = value?.[key];

        if (def.enum) {
          return (
            <Box key={key}>
              <Stack direction="row" alignItems="center" spacing={0.5} sx={{ mb: 0.5 }}>
                <Typography variant="caption" fontWeight={700} sx={{ opacity: 0.7 }}>{label}</Typography>
                <FieldHelp description={description} example={String(example ?? '')} />
              </Stack>
              <FormControl fullWidth size="small">
                <Select value={v ?? ''} displayEmpty onChange={(e) => onChange({ [key]: e.target.value })}>
                  <MenuItem value="" disabled><em>Select {label}</em></MenuItem>
                  {def.enum.map((opt: string) => <MenuItem key={opt} value={opt}>{opt}</MenuItem>)}
                </Select>
              </FormControl>
            </Box>
          );
        }
        if (def.type === 'boolean') {
          return (
            <Stack key={key} direction="row" alignItems="center" justifyContent="space-between" sx={{ p: 1.5, borderRadius: 1.5, border: '1px solid', borderColor: 'divider' }}>
              <Stack direction="row" alignItems="center" spacing={0.5}>
                <Typography variant="body2">{label}</Typography>
                <FieldHelp description={description} />
              </Stack>
              <Button size="small" variant={v ? 'contained' : 'outlined'} onClick={() => onChange({ [key]: !v })}>{v ? 'ON' : 'OFF'}</Button>
            </Stack>
          );
        }
        return (
          <Box key={key}>
            <Stack direction="row" alignItems="center" spacing={0.5} sx={{ mb: 0.5 }}>
              <Typography variant="caption" fontWeight={700} sx={{ opacity: 0.7 }}>{label}</Typography>
              <FieldHelp description={description} example={String(example ?? '')} />
            </Stack>
            <TextField
              fullWidth size="small"
              type={def.type === 'integer' ? 'number' : 'text'}
              value={v ?? ''}
              placeholder={def.default !== undefined ? `Default: ${def.default}` : undefined}
              onChange={(e) => onChange({ [key]: def.type === 'integer' ? Number(e.target.value) : e.target.value })}
            />
          </Box>
        );
      })}
    </Stack>
  );
}

/* =======================
   Step 1 Logic
======================= */
const GRID_COLS = 4;
const GRID_GAP_X = 280;
const GRID_GAP_Y = 160;
const GRID_START = { x: 50, y: 50 };

function gridPos(index: number) {
  const col = index % GRID_COLS;
  const row = Math.floor(index / GRID_COLS);
  return { x: GRID_START.x + col * GRID_GAP_X, y: GRID_START.y + row * GRID_GAP_Y };
}
const uniq = <T,>(arr: T[]) => Array.from(new Set(arr));

function Step1Inner({ goPrev, goNext }: { goPrev?: () => void; goNext?: () => void; }) {
  const theme = useTheme();
  const {
    projectType: ctxProjectType,
    projectId: ctxProjectId,
    selectedModules: ctxSelectedModules,
    selectedOutcomes: ctxSelectedOutcomes,
    step1Graph: ctxStep1Graph,
    blueprintVersion: ctxBlueprintVersion,
    setStudioState,
    saveDraftToApi,
  } = useStudio();
  const projectType = (ctxProjectType || 'dapp') as ProjectType;

  // Data
  const [library, setLibrary] = React.useState<Module[]>([]);
  const [nodes, setNodes, onNodesChange] = useNodesState<ModuleNodeData>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<EdgeData>([]);
  
  // Selection
  const [selectedNodeId, setSelectedNodeId] = React.useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = React.useState<string | null>(null);

  // UI State
  const [isSpotlightOpen, setIsSpotlightOpen] = React.useState(false);
  const [isHelpOpen, setIsHelpOpen] = React.useState(false);
  const [q, setQ] = React.useState('');
  const [selectedOutcomeIds, setSelectedOutcomeIds] = React.useState<string[]>(ctxSelectedOutcomes);
  const [outcomeSearch, setOutcomeSearch] = React.useState('');
  const [outcomeArea, setOutcomeArea] = React.useState('All');
  const [outcomesOpen, setOutcomesOpen] = React.useState(true);
  const [pendingConn, setPendingConn] = React.useState<Connection | null>(null);
  const [confirmClearOpen, setConfirmClearOpen] = React.useState(false);
  const [confirmRemoveId, setConfirmRemoveId] = React.useState<string | null>(null);

  // 50-state Undo / Redo history stack (STU-052)
  const MAX_HISTORY = 50;
  const historyRef = React.useRef<Array<{ nodes: Node<ModuleNodeData>[]; edges: Edge<EdgeData>[] }>>([]);
  const historyIndexRef = React.useRef<number>(-1);
  const isRestoringHistoryRef = React.useRef<boolean>(false);
  const lastSnapshotSigRef = React.useRef<string>('');
  const [historyState, setHistoryState] = React.useState({ canUndo: false, canRedo: false });

  React.useEffect(() => {
    const sig = JSON.stringify({
      n: nodes.map((n) => ({ id: n.id, p: n.position, d: n.data })),
      e: edges.map((e) => ({ id: e.id, s: e.source, t: e.target, d: e.data })),
    });
    if (isRestoringHistoryRef.current) {
      lastSnapshotSigRef.current = sig;
      isRestoringHistoryRef.current = false;
      return;
    }
    if (sig === lastSnapshotSigRef.current) return;
    const timer = window.setTimeout(() => {
      const next = historyRef.current.slice(0, historyIndexRef.current + 1);
      next.push({
        nodes: nodes.map((n) => ({ ...n, position: { ...n.position }, data: { ...n.data } })),
        edges: edges.map((e) => ({ ...e, data: e.data ? { ...e.data } : undefined })),
      });
      if (next.length > MAX_HISTORY) next.shift();
      historyRef.current = next;
      historyIndexRef.current = next.length - 1;
      lastSnapshotSigRef.current = sig;
      setHistoryState({
        canUndo: historyIndexRef.current > 0,
        canRedo: false,
      });
    }, 150);
    return () => window.clearTimeout(timer);
  }, [nodes, edges]);

  const handleUndo = React.useCallback(() => {
    if (historyIndexRef.current <= 0) return;
    const targetIdx = historyIndexRef.current - 1;
    const snap = historyRef.current[targetIdx];
    if (!snap) return;
    historyIndexRef.current = targetIdx;
    isRestoringHistoryRef.current = true;
    setNodes(snap.nodes.map((n) => ({ ...n, position: { ...n.position }, data: { ...n.data } })));
    setEdges(snap.edges.map((e) => ({ ...e, data: e.data ? { ...e.data } : undefined })));
    setSelectedNodeId(null);
    setSelectedEdgeId(null);
    setHistoryState({
      canUndo: targetIdx > 0,
      canRedo: targetIdx < historyRef.current.length - 1,
    });
  }, [setNodes, setEdges]);

  const handleRedo = React.useCallback(() => {
    if (historyIndexRef.current >= historyRef.current.length - 1) return;
    const targetIdx = historyIndexRef.current + 1;
    const snap = historyRef.current[targetIdx];
    if (!snap) return;
    historyIndexRef.current = targetIdx;
    isRestoringHistoryRef.current = true;
    setNodes(snap.nodes.map((n) => ({ ...n, position: { ...n.position }, data: { ...n.data } })));
    setEdges(snap.edges.map((e) => ({ ...e, data: e.data ? { ...e.data } : undefined })));
    setSelectedNodeId(null);
    setSelectedEdgeId(null);
    setHistoryState({
      canUndo: targetIdx > 0,
      canRedo: targetIdx < historyRef.current.length - 1,
    });
  }, [setNodes, setEdges]);

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        const key = e.key.toLowerCase();
        if (key === 'z' && !e.shiftKey) {
          e.preventDefault();
          handleUndo();
        } else if ((key === 'z' && e.shiftKey) || key === 'y') {
          e.preventDefault();
          handleRedo();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo]);
  
  const rf = useReactFlow();

  // Load Library
  React.useEffect(() => {
    (async () => {
      try {
        const r = await fetch(`/api/modules?projectType=${projectType}`);
        const data = await safeJson<Module[]>(r);
        setLibrary(data);
      } catch (e) { console.warn(e); }
    })();
  }, [projectType]);

  const libById = React.useMemo(() => new Map(library.map((m) => [m.moduleId, m] as const)), [library]);

  /* ------ Persistence (STU-055, STU-057) ------ */
  async function persistBlueprintNow(): Promise<boolean> {
    if (!ctxProjectId || !seededRef.current) return false;
    const moduleIds = nodes.map((n) => n.data?.moduleId).filter(Boolean) as string[];
    try {
      const currentResponse = await fetch(`/api/projects/${encodeURIComponent(ctxProjectId)}/blueprint`, { cache: 'no-store' });
      if (!currentResponse.ok) throw new Error('The current Blueprint could not be loaded.');
      const current = await currentResponse.json() as { version: number; blueprint: Record<string, unknown> };
      if (ctxBlueprintVersion > 0 && current.version !== ctxBlueprintVersion) {
        setStudioState({ draftSaveError: `A newer Blueprint version (${current.version}) exists. Reload the project and reapply your changes.` });
        return false;
      }
      const existingOutcomes = new Map((Array.isArray(current.blueprint.outcomes) ? current.blueprint.outcomes : []).map((entry: any) => [entry.id, entry]));
      const existingModules = new Map((Array.isArray(current.blueprint.modules) ? current.blueprint.modules : []).map((entry: any) => [entry.id, entry]));
      const nodeModules = new Map(nodes.map((node) => [node.id, String(node.data?.moduleId ?? '')]));
      const { graph: _legacyGraph, ...document } = current.blueprint;
      const blueprint = {
        ...document,
        outcomes: selectedOutcomeIds.map((id) => existingOutcomes.get(id) ?? { id }),
        modules: nodes.filter((node) => node.data?.moduleId).map((node) => {
          const id = String(node.data.moduleId);
          const previous = (existingModules.get(id) ?? {}) as { params?: Record<string, unknown>; name?: string };
          return {
            ...previous,
            id,
            name: previous.name ?? String(node.data.title ?? id),
            params: {
              ...previous.params,
              nodeId: node.id,
              x: Math.round(node.position.x),
              y: Math.round(node.position.y),
            },
          };
        }),
        links: edges.filter((edge) => nodeModules.get(edge.source) && nodeModules.get(edge.target)).map((edge) => ({
          source: nodeModules.get(edge.source)!,
          target: nodeModules.get(edge.target)!,
          kind: edge.data?.rel ?? 'requires',
        })),
      };
      const saved = await saveBlueprintWithVersion({ projectId: ctxProjectId, blueprint, expectedVersion: current.version });
      if (!saved.ok) {
        setStudioState({ draftSaveError: saved.error ?? 'The Blueprint could not be saved.' });
        return false;
      }
      const savedVersion = saved.version ?? current.version;
      setStudioState({ blueprintVersion: savedVersion, draftSaveError: undefined });
      const stateResponse = await fetch(`/api/projects/${encodeURIComponent(ctxProjectId)}/build-state`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          compose: { outcomes: selectedOutcomeIds, moduleIds, graph: { nodes, edges } },
          stepFlags: { blueprint: moduleIds.length > 0 },
        }),
      });
      if (!stateResponse.ok) throw new Error(`The Blueprint was saved, but the step marker failed (HTTP ${stateResponse.status}).`);
      return await saveDraftToApi(
        1,
        { step1Graph: { nodes, edges }, selectedModules: moduleIds, outcomes: selectedOutcomeIds },
        ctxProjectId,
        savedVersion,
      );
    } catch (err) {
      setStudioState({ draftSaveError: err instanceof Error ? err.message : 'The Blueprint could not be saved.' });
      return false;
    }
  }

  React.useEffect(() => {
    if (nodes.length > 0) {
       const moduleIds = nodes.map(n => n.data?.moduleId).filter(Boolean) as string[];
       setStudioState({ selectedModules: moduleIds, selectedOutcomes: selectedOutcomeIds, step1Graph: { nodes, edges } });
    }
    const timer = setTimeout(persistBlueprintNow, 600);
    return () => clearTimeout(timer);
  }, [nodes, edges, selectedOutcomeIds]);

  // Seed canvas & Check if help needed
  const seededRef = React.useRef(false);
  React.useEffect(() => {
    if (seededRef.current) return;
    if (!library.length) return;

    (async () => {
       // 1. Restore graph from StudioContext (hydrated from API)
       if (ctxStep1Graph?.nodes?.length) {
          setNodes(ctxStep1Graph.nodes);
          setEdges(ctxStep1Graph.edges || []);
          setSelectedOutcomeIds(ctxSelectedOutcomes);
          seededRef.current = true;
          return;
       }

       // 2. Restore graph from Blueprint API if projectId is active
       if (ctxProjectId) {
          try {
            const res = await fetch(`/api/projects/${encodeURIComponent(ctxProjectId)}/blueprint`);
            if (res.ok) {
              const data = await res.json();
              const bp = data?.blueprint;
              if (bp?.graph?.nodes?.length) {
                setNodes(bp.graph.nodes);
                setEdges(bp.graph.edges || []);
                setSelectedOutcomeIds(Array.isArray(bp.outcomes) ? bp.outcomes.map((outcome: { id?: string }) => outcome.id).filter(Boolean) : []);
                seededRef.current = true;
                return;
              }
            }
          } catch {}
       }

       // 3. Load from template modules in StudioContext (Fresh Start)
       const ids: string[] = Array.isArray(ctxSelectedModules) ? ctxSelectedModules : [];

       if (ids.length > 0) {
          const toPlace = uniq(ids).map(id => libById.get(id)).filter(Boolean) as Module[];
          const newNodes = toPlace.map((m, i) => ({
             id: `n_${m.moduleId}`,
             type: 'module',
             position: gridPos(i),
             data: { moduleId: m.moduleId, title: m.title }
          }));
          setNodes(newNodes);
          seededRef.current = true;
       } else {
          // If totally empty, show help
          setIsHelpOpen(true);
       }
    })();
  }, [library]);

  /* ------ Graph Logic ------ */
  function nodeIdFor(modId: string) { return `n_${modId}`; }
  function modIdFromNodeId(nodeId: string) { return nodeId.startsWith('n_') ? nodeId.slice(2) : nodeId; }
  
  function addModule(moduleId: string, causingOutcome?: string) {
    const closure = resolveDependencyClosure([moduleId], libById);
    const center = rf.project({
      x: (window.innerWidth / 2) - 130,
      y: (window.innerHeight / 2) - 50,
    });

    setNodes((prevNodes) => {
      const existingIds = new Set(prevNodes.map((n) => n.id));
      const added: Node<ModuleNodeData>[] = [];
      closure.forEach((cid, idx) => {
        const mod = libById.get(cid);
        if (!mod) return;
        const nid = nodeIdFor(cid);
        if (existingIds.has(nid)) return;
        existingIds.add(nid);
        const dependants = getDependantsOf(cid, closure, libById);
        added.push({
          id: nid,
          type: 'module',
          position: {
            x: (center.x || 120) + idx * 40,
            y: (center.y || 120) + (idx % 2) * 40,
          },
          data: {
            moduleId: mod.moduleId,
            title: mod.title,
            blurb: blurbFromJson(mod),
            category: mod.category,
            tags: mod.tags,
            outcomeStatement: causingOutcome || (cid === moduleId ? 'Added from Spotlight' : `Required by ${libById.get(moduleId)?.title || moduleId}`),
            removalImpact: dependants.length
              ? `Stops ${dependants.join(', ')} from working.`
              : `Removes ${mod.title} capabilities from this Blueprint.`,
          },
        });
      });
      return [...prevNodes, ...added];
    });

    // Derive fixed Requires edges for dependency closure
    setEdges((prevEdges) => {
      const next = [...prevEdges];
      const existingPairs = new Set(prevEdges.map((e) => `${e.source}->${e.target}:${e.data?.rel}`));
      for (const cid of closure) {
        const mod = libById.get(cid);
        for (const dep of mod?.dependsOn ?? []) {
          if (!libById.has(dep)) continue;
          const s = nodeIdFor(cid);
          const t = nodeIdFor(dep);
          const key = `${s}->${t}:requires`;
          if (!existingPairs.has(key)) {
            existingPairs.add(key);
            next.push({
              id: `req_${s}_${t}`,
              source: s,
              target: t,
              type: 'relation',
              data: { rel: 'requires', derived: true },
            });
          }
        }
      }
      return next;
    });

    setIsSpotlightOpen(false);
    setSelectedNodeId(nodeIdFor(moduleId));
  }

  function applyOutcome(outcome: OutcomeEntry) {
    const already = selectedOutcomeIds.includes(outcome.id);
    if (already) {
      setSelectedOutcomeIds((prev) => prev.filter((id) => id !== outcome.id));
      return;
    }
    setSelectedOutcomeIds((prev) => [...prev, outcome.id]);
    for (const modId of outcome.modules) {
      if (libById.has(modId)) {
        addModule(modId, outcome.statement);
      }
    }
  }

  // STU-054: Cerulea AI typed canvas action bridge
  React.useEffect(() => {
    const onAiAction = (e: Event) => {
      const detail = (e as CustomEvent<{ action: 'place' | 'remove' | 'connect'; moduleId?: string; source?: string; target?: string; rel?: 'feeds' | 'triggers' }>).detail;
      if (!detail) return;
      if (detail.action === 'place' && detail.moduleId) {
        addModule(detail.moduleId, 'Proposed by Cerulea AI');
      } else if (detail.action === 'remove' && detail.moduleId) {
        const nid = nodeIdFor(detail.moduleId);
        setNodes((nds) => nds.filter((n) => n.id !== nid));
        setEdges((eds) => eds.filter((ed) => ed.source !== nid && ed.target !== nid));
      } else if (detail.action === 'connect' && detail.source && detail.target) {
        const s = nodeIdFor(detail.source);
        const t = nodeIdFor(detail.target);
        setEdges((eds) => addEdge({ id: `ai_${s}_${t}_${Date.now()}`, source: s, target: t, type: 'relation', markerEnd: { type: MarkerType.ArrowClosed }, data: { rel: detail.rel || 'feeds' } }, eds) as any);
      }
    };
    window.addEventListener('cerulea:canvas-action', onAiAction);
    return () => window.removeEventListener('cerulea:canvas-action', onAiAction);
  });

  // STU-048: Guided connection picker offering only valid Feeds and Triggers pairs
  const onConnect = (c: Connection) => {
    if (!c.source || !c.target || c.source === c.target) return;
    setPendingConn(c);
  };
  const onNodeClick = (_: any, n: Node) => { setSelectedEdgeId(null); setSelectedNodeId(n.id); };
  const onEdgeClick = (_: any, e: Edge) => { setSelectedNodeId(null); setSelectedEdgeId(e.id); };
  const onPaneClick = () => { setSelectedNodeId(null); setSelectedEdgeId(null); };

  /* ------ Selectors ------ */
  const selectedNode = React.useMemo(() => nodes.find(n => n.id === selectedNodeId) || null, [nodes, selectedNodeId]);
  const selectedModule = React.useMemo(() => selectedNode ? libById.get(modIdFromNodeId(selectedNode.id)) : null, [selectedNode, libById]);
  const selectedEdge = React.useMemo(() => edges.find(e => e.id === selectedEdgeId) || null, [edges, selectedEdgeId]);

  function updateNodeData(patch: any) {
    if(!selectedNodeId) return;
    setNodes(nds => nds.map(n => n.id === selectedNodeId ? { ...n, data: { ...n.data, ...patch } } : n));
  }

  function addMissing(depId: string) {
    addModule(depId);
  }

  const installedIds = React.useMemo(
    () => nodes.map((n) => modIdFromNodeId(n.id)),
    [nodes],
  );
  const conflictReport = React.useMemo(
    () => detectConflictsAndCycles(installedIds, libById, edges),
    [installedIds, libById, edges],
  );
  const outcomeAreas = React.useMemo(
    () => ['All', ...Array.from(new Set(OUTCOME_CATALOGUE.map((o) => o.area)))],
    [],
  );
  const filteredOutcomes = React.useMemo(() => {
    return OUTCOME_CATALOGUE.filter((o) => {
      if (outcomeArea !== 'All' && o.area !== outcomeArea) return false;
      if (outcomeSearch.trim() && !o.statement.toLowerCase().includes(outcomeSearch.toLowerCase())) return false;
      return true;
    });
  }, [outcomeArea, outcomeSearch]);

  const [saving, setSaving] = React.useState(false);
  const [savedNotice, setSavedNotice] = React.useState(false);

  const handleSaveNow = async () => {
    setSaving(true);
    try {
      if (await persistBlueprintNow()) {
        setSavedNotice(true);
        setTimeout(() => setSavedNotice(false), 2000);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleNext = async () => { if (await persistBlueprintNow()) goNext?.(); };

  // Filter Spotlight
  const filteredLib = React.useMemo(() => {
    if (!q) return library;
    return library.filter(m => (m.title + m.moduleId).toLowerCase().includes(q.toLowerCase()));
  }, [library, q]);

  return (
    <Box
      sx={{
        width: '100%',
        flex: 1,
        minHeight: 660,
        display: 'flex',
        flexDirection: 'column',
        bgcolor: 'var(--c-surface)',
        borderRadius: '12px',
        border: '1px solid var(--c-outline-variant)',
        overflow: 'hidden',
      }}
    >
      <StepGuidance
        stepKey="step1"
        title="Blueprint Builder"
        subtitle="STEP 2 OF 6"
        description="Select plain-language outcomes or add modules on the canvas to compose your Blueprint."
        steps={[
          { first: 'Select outcomes', next: 'Choose outcomes from the left catalogue to install module bundles with their dependencies.' },
          { first: 'Connect modules', next: 'Drag between handles to create Feeds or Triggers links. Requires and Governs links are derived automatically.' },
          { first: 'Configure parameters', next: 'Click any module node to inspect its three sentences and edit its schema parameters.' },
        ]}
        tip="Start with outcomes or use the Spotlight search (Add Extra Modules). Every change autosaves to your build state and Blueprint."
      />

      {/* Screen 9: Top Canvas Toolbar */}
      <Box
        sx={{
          bgcolor: 'var(--c-surface-lowest)',
          borderBottom: '1px solid var(--c-outline-variant)',
          px: 2.5,
          py: 1.25,
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 1.5,
        }}
      >
        <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap">
          <Typography variant="subtitle1" sx={{ fontFamily: '"Red Hat Text", sans-serif', fontWeight: 700 }}>
            Step 2: Blueprint
          </Typography>
          <Stack
            direction="row"
            spacing={0.5}
            alignItems="center"
            sx={{ px: 0.75, py: 0.25, borderRadius: '8px', bgcolor: 'var(--c-surface-container)' }}
          >
            <Tooltip title="Undo (Ctrl+Z)">
              <span>
                <IconButton size="small" onClick={handleUndo} disabled={!historyState.canUndo} aria-label="Undo">
                  <UndoIcon fontSize="small" />
                </IconButton>
              </span>
            </Tooltip>
            <Tooltip title="Redo (Ctrl+Shift+Z)">
              <span>
                <IconButton size="small" onClick={handleRedo} disabled={!historyState.canRedo} aria-label="Redo">
                  <RedoIcon fontSize="small" />
                </IconButton>
              </span>
            </Tooltip>
            <Tooltip title="Clear Canvas">
              <IconButton size="small" onClick={() => setConfirmClearOpen(true)} color="error" aria-label="Clear Canvas">
                <DeleteOutlineIcon fontSize="small" />
              </IconButton>
            </Tooltip>
            <Tooltip title="Help & Guide">
              <IconButton size="small" onClick={() => setIsHelpOpen(true)} color="primary" aria-label="Help">
                <QuestionMarkIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          </Stack>
          <TextField
            size="small"
            placeholder="Spotlight module..."
            onClick={() => setIsSpotlightOpen(true)}
            onFocus={() => setIsSpotlightOpen(true)}
            InputProps={{
              readOnly: true,
              startAdornment: <SearchIcon sx={{ fontSize: 16, mr: 0.75, color: 'var(--c-on-surface-variant)' }} />,
            }}
            sx={{ width: 190, cursor: 'pointer' }}
          />
        </Stack>

        <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
          <Chip
            label={`${nodes.length} modules · ${edges.length} links`}
            size="small"
            sx={{
              bgcolor: 'var(--c-surface-container)',
              fontFamily: '"Source Code Pro", monospace',
              fontSize: '0.7rem',
              fontWeight: 600,
            }}
          />
          <Button
            size="small"
            variant="outlined"
            startIcon={<SaveIcon fontSize="small" />}
            disabled={saving}
            onClick={handleSaveNow}
            sx={{ borderRadius: '8px', fontWeight: 600 }}
          >
            {saving ? 'Saving…' : savedNotice ? 'Saved!' : 'Save'}
          </Button>
          <Button
            size="small"
            variant="contained"
            endIcon={<KeyboardArrowRightIcon />}
            onClick={handleNext}
            sx={{ borderRadius: '8px', fontWeight: 600 }}
          >
            Save &amp; Next
          </Button>
        </Stack>
      </Box>

      {/* Screen 9: One-Action Conflict Resolution Banner */}
      {conflictReport.length > 0 && (
        <Box
          role="alert"
          sx={{
            bgcolor: '#FFCF20',
            color: '#231A00',
            px: 2.5,
            py: 1,
            borderBottom: '1px solid var(--c-outline-variant)',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 1,
          }}
        >
          <Typography variant="body2" sx={{ fontSize: '0.8125rem' }}>
            <strong>Dependency notice:</strong> {conflictReport[0].message}
          </Typography>
          {conflictReport[0].fixModuleId && (
            <Button
              size="small"
              variant="contained"
              onClick={() => addModule(conflictReport[0].fixModuleId!)}
              sx={{ bgcolor: '#00357F', color: '#FFFFFF', borderRadius: '6px', fontSize: '0.75rem', fontWeight: 600 }}
            >
              {conflictReport[0].fixLabel}
            </Button>
          )}
          {conflictReport[0].removeEdgeIds && (
            <Button
              size="small"
              variant="contained"
              onClick={() => setEdges((eds) => eds.filter((e) => !conflictReport[0].removeEdgeIds!.includes(e.id)))}
              sx={{ bgcolor: '#00357F', color: '#FFFFFF', borderRadius: '6px', fontSize: '0.75rem', fontWeight: 600 }}
            >
              {conflictReport[0].fixLabel}
            </Button>
          )}
        </Box>
      )}

      {/* Screen 9: Docked Outcome Catalogue (Left) + Dot-Grid ReactFlow Canvas (Center) */}
      <Box sx={{ flex: 1, display: 'flex', minHeight: 560, overflow: 'hidden' }}>
        {/* Left Outcome Catalogue Panel (no overlap) */}
        <Box
          sx={{
            width: outcomesOpen ? 290 : 44,
            flexShrink: 0,
            borderRight: '1px solid var(--c-outline-variant)',
            bgcolor: 'var(--c-surface-lowest)',
            display: 'flex',
            flexDirection: 'column',
            p: outcomesOpen ? 2 : 0.75,
            transition: 'width 150ms ease-out',
            overflow: 'hidden',
          }}
        >
          <Stack direction="row" alignItems="center" justifyContent="space-between" mb={outcomesOpen ? 1.5 : 0}>
            {outcomesOpen && (
              <Typography variant="subtitle2" sx={{ fontFamily: '"Red Hat Text", sans-serif', fontWeight: 700 }}>
                Outcome Catalogue
              </Typography>
            )}
            <IconButton size="small" onClick={() => setOutcomesOpen((o) => !o)} aria-label="Toggle outcomes panel">
              {outcomesOpen ? <KeyboardArrowLeftIcon fontSize="small" /> : <KeyboardArrowRightIcon fontSize="small" />}
            </IconButton>
          </Stack>

          {outcomesOpen && (
            <>
              <TextField
                size="small"
                fullWidth
                placeholder="Search outcomes..."
                value={outcomeSearch}
                onChange={(e) => setOutcomeSearch(e.target.value)}
                sx={{ mb: 1 }}
              />
              <FormControl size="small" fullWidth sx={{ mb: 1.5 }}>
                <InputLabel>Area</InputLabel>
                <Select label="Area" value={outcomeArea} onChange={(e) => setOutcomeArea(e.target.value)}>
                  {outcomeAreas.map((a) => (
                    <MenuItem key={a} value={a}>{a}</MenuItem>
                  ))}
                </Select>
              </FormControl>

              <Paper variant="outlined" sx={{ p: 1.25, mb: 1.5, borderRadius: '8px', bgcolor: 'var(--c-surface-low)', borderColor: 'var(--c-outline-variant)' }}>
                <Typography variant="caption" fontWeight={700} color="primary" display="block">
                  Read-back summary
                </Typography>
                <Typography variant="caption" sx={{ color: 'var(--c-on-surface-variant)' }}>
                  {nodes.length} module{nodes.length === 1 ? '' : 's'} installed across {selectedOutcomeIds.length} outcome{selectedOutcomeIds.length === 1 ? '' : 's'}.
                </Typography>
              </Paper>

              <ScrollBox sx={{ flex: 1 }}>
                <Stack spacing={1}>
                  {filteredOutcomes.map((o) => {
                    const active = selectedOutcomeIds.includes(o.id);
                    return (
                      <Paper
                        key={o.id}
                        variant="outlined"
                        onClick={() => applyOutcome(o)}
                        sx={{
                          p: 1.25,
                          borderRadius: '8px',
                          cursor: 'pointer',
                          borderColor: active ? '#004AAD' : 'var(--c-outline-variant)',
                          bgcolor: active ? 'var(--c-surface-low)' : 'var(--c-surface-lowest)',
                        }}
                      >
                        <Stack direction="row" justifyContent="space-between" alignItems="center" mb={0.5}>
                          <Chip label={o.area} size="small" sx={{ height: 18, fontSize: '0.62rem', fontWeight: 600 }} />
                          {active && <Chip label="Added" size="small" color="primary" sx={{ height: 18, fontSize: '0.62rem' }} />}
                        </Stack>
                        <Typography variant="caption" fontWeight={600} display="block" sx={{ lineHeight: 1.4 }}>
                          {o.statement}
                        </Typography>
                      </Paper>
                    );
                  })}
                </Stack>
              </ScrollBox>

              {/* Link Legend (4 link types) */}
              <Box sx={{ pt: 1.5, mt: 1.5, borderTop: '1px solid var(--c-outline-variant)' }}>
                <Typography variant="caption" sx={{ fontWeight: 600, color: 'var(--c-on-surface-variant)', display: 'block', mb: 0.75 }}>
                  Link Types
                </Typography>
                <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 0.5, fontSize: '0.7rem' }}>
                  <span>— Requires</span>
                  <span>-- Feeds</span>
                  <span>··· Triggers</span>
                  <span>━ Governs</span>
                </Box>
              </Box>
            </>
          )}
        </Box>

        {/* Center Dot-Grid ReactFlow Canvas */}
        <Box sx={{ flex: 1, position: 'relative', minHeight: 560 }}>
          <ReactFlow
            nodes={nodes} edges={edges}
            onNodesChange={onNodesChange} onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onNodeClick={onNodeClick} onEdgeClick={onEdgeClick}
            onPaneClick={onPaneClick}
            nodeTypes={nodeTypes} edgeTypes={edgeTypes}
            fitView snapToGrid snapGrid={[20, 20]}
            minZoom={0.2} maxZoom={2}
          >
            <Background variant={BackgroundVariant.Dots} gap={20} size={1.25} color={theme.palette.mode === 'light' ? '#C3C6D5' : '#434653'} />
            <Controls position="top-left" />
            <MiniMap position="top-right" style={{ borderRadius: 8, overflow: 'hidden' }} zoomable pannable />
          </ReactFlow>

          {nodes.length === 0 && (
            <Box sx={{
              position: 'absolute', top: '50%', left: '50%',
              transform: 'translate(-50%, -50%)',
              zIndex: 5, pointerEvents: 'none', textAlign: 'center',
            }}>
              <Box sx={{
                p: 3, borderRadius: '12px',
                bgcolor: 'var(--c-surface-lowest)',
                border: '1px dashed var(--c-outline-variant)',
                maxWidth: 400,
              }}>
                <Typography variant="h6" sx={{ fontFamily: '"Red Hat Text", sans-serif', fontWeight: 700, mb: 1 }}>
                  Build your application blueprint
                </Typography>
                <Typography variant="body2" sx={{ color: 'var(--c-on-surface-variant)', lineHeight: 1.6 }}>
                  Select an outcome on the left or use <strong>Spotlight module...</strong> above to install capabilities.
                </Typography>
              </Box>
            </Box>
          )}
        </Box>

        {/* Screen 9: Docked Right Inspector (3rd Pane — zero canvas overlap) */}
        <Box
          sx={{
            width: { xs: '100%', lg: 300 },
            flexShrink: 0,
            borderLeft: { lg: '1px solid var(--c-outline-variant)' },
            borderTop: { xs: '1px solid var(--c-outline-variant)', lg: 'none' },
            bgcolor: 'var(--c-surface-lowest)',
            display: 'flex',
            flexDirection: 'column',
            p: 2,
            gap: 2,
            overflowY: 'auto',
          }}
        >
          {selectedNode && selectedModule ? (
            <>
              <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1}>
                <Box sx={{ minWidth: 0 }}>
                  <Typography variant="subtitle2" sx={{ fontFamily: '"Red Hat Text", sans-serif', fontWeight: 700 }} noWrap>
                    Inspector: {selectedModule.title}
                  </Typography>
                  <Typography variant="caption" sx={{ fontFamily: '"Source Code Pro", monospace', color: 'var(--c-primary)' }}>
                    {selectedModule.moduleId}
                  </Typography>
                </Box>
                <IconButton size="small" onClick={onPaneClick} aria-label="Clear selection">
                  <CloseIcon fontSize="small" />
                </IconButton>
              </Stack>

              <Paper variant="outlined" sx={{ p: 1.5, borderRadius: '8px', bgcolor: 'var(--c-surface-low)', borderColor: 'var(--c-outline-variant)' }}>
                <Typography variant="caption" fontWeight={700} color="primary" display="block" gutterBottom>
                  {selectedNode.data.outcomeStatement || 'Installed Module'}
                </Typography>
                <Typography variant="caption" sx={{ color: 'var(--c-on-surface-variant)', display: 'block', lineHeight: 1.5 }}>
                  {selectedModule.blurb || selectedModule.longDescription?.[0] || selectedModule.title}
                </Typography>
              </Paper>

              {selectedModule.tags && selectedModule.tags.length > 0 && (
                <Stack direction="row" flexWrap="wrap" gap={0.5}>
                  {selectedModule.tags.slice(0, 6).map((t) => (
                    <Chip
                      key={t}
                      label={t}
                      size="small"
                      sx={{ height: 20, fontSize: '0.65rem', fontWeight: 600, bgcolor: 'var(--c-surface-container)' }}
                    />
                  ))}
                </Stack>
              )}

              <Box sx={{ mt: 'auto', pt: 2, borderTop: '1px solid var(--c-outline-variant)' }}>
                <Button
                  fullWidth
                  variant="outlined"
                  color="error"
                  size="small"
                  onClick={() => setConfirmRemoveId(selectedNode.id)}
                  sx={{ borderRadius: '8px', fontWeight: 600 }}
                >
                  Remove Module
                </Button>
              </Box>
            </>
          ) : selectedEdge ? (
            <>
              <Stack direction="row" justifyContent="space-between" alignItems="center">
                <Typography variant="subtitle2" sx={{ fontFamily: '"Red Hat Text", sans-serif', fontWeight: 700 }}>
                  Link Relationship
                </Typography>
                <IconButton size="small" onClick={onPaneClick} aria-label="Clear selection">
                  <CloseIcon fontSize="small" />
                </IconButton>
              </Stack>
              <FormControl fullWidth size="small">
                <InputLabel>Link Type</InputLabel>
                <Select
                  label="Link Type"
                  value={selectedEdge.data?.rel || 'feeds'}
                  onChange={(e) => {
                    const rel = e.target.value as EdgeRel;
                    setEdges((eds) => eds.map((ed) => (ed.id === selectedEdgeId ? { ...ed, data: { ...ed.data, rel } } : ed)));
                  }}
                >
                  <MenuItem value="requires" disabled>REQUIRES (derived)</MenuItem>
                  <MenuItem value="feeds">FEEDS (data handoff)</MenuItem>
                  <MenuItem value="triggers">TRIGGERS (event action)</MenuItem>
                  <MenuItem value="governs" disabled>GOVERNS (policy)</MenuItem>
                </Select>
              </FormControl>
              {selectedEdge.data?.rel !== 'requires' && selectedEdge.data?.rel !== 'governs' && (
                <Button
                  color="error"
                  variant="outlined"
                  size="small"
                  onClick={() => { setEdges((e) => e.filter((x) => x.id !== selectedEdgeId)); setSelectedEdgeId(null); }}
                  sx={{ borderRadius: '8px', fontWeight: 600 }}
                >
                  Delete Connection
                </Button>
              )}
            </>
          ) : (
            <Box sx={{ my: 'auto', textAlign: 'center', p: 2 }}>
              <Typography variant="subtitle2" sx={{ fontFamily: '"Red Hat Text", sans-serif', fontWeight: 600, mb: 0.75 }}>
                Module Inspector
              </Typography>
              <Typography variant="caption" sx={{ color: 'var(--c-on-surface-variant)', lineHeight: 1.5, display: 'block' }}>
                Click any module or link on the canvas to inspect its parameters and dependencies.
              </Typography>
            </Box>
          )}
        </Box>
      </Box>

      {/* 4. The "Spotlight" Library Modal */}
      <SpotlightDialog 
        open={isSpotlightOpen} 
        onClose={() => setIsSpotlightOpen(false)}
        transitionDuration={200}
      >
        <Box sx={{ p: 2 }}>
           <TextField
             autoFocus
             fullWidth
             placeholder="Search for modules..."
             value={q} onChange={e => setQ(e.target.value)}
             InputProps={{
               startAdornment: <SearchIcon sx={{ mr: 2, color: 'text.secondary' }} />,
               sx: { fontSize: '1.2rem', '& fieldset': { border: 'none' } }
             }}
           />
        </Box>
        <Divider />
        <DialogContent sx={{ p: 0, height: 400 }}>
           <ScrollBox sx={{ height: '100%' }}>
             {filteredLib.map(m => (
               <Box 
                 key={m.moduleId} 
                 onClick={() => addModule(m.moduleId)}
                 sx={{ 
                   p: 2, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 2,
                   '&:hover': { bgcolor: alpha(theme.palette.primary.main, 0.08) },
                   borderBottom: '1px solid', borderColor: 'divider'
                 }}
               >
                  <Box sx={{ p: 1, borderRadius: 1, bgcolor: alpha(theme.palette.primary.main, 0.1), color: 'primary.main' }}>
                     <LayersIcon />
                  </Box>
                  <Box>
                     <Typography variant="subtitle1" fontWeight={700}>{m.title}</Typography>
                     <Typography variant="caption" color="text.secondary">{blurbFromJson(m)}</Typography>
                  </Box>
                  <Box sx={{ ml: 'auto' }}>
                    <Chip label="Add" size="small" clickable onClick={() => addModule(m.moduleId)} />
                  </Box>
               </Box>
             ))}
           </ScrollBox>
        </DialogContent>
      </SpotlightDialog>

      {/* 5. Help / Info Dialog */}
      <HelpDialog 
         open={isHelpOpen} 
         onClose={() => setIsHelpOpen(false)}
         PaperProps={{ sx: { borderRadius: 4, maxWidth: 500 } }}
      >
         <Box sx={{ p: 3 }}>
            <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 2 }}>
              <Typography variant="h6" fontWeight={800}>Blueprint Studio Guide</Typography>
              <IconButton onClick={() => setIsHelpOpen(false)} size="small"><CloseIcon /></IconButton>
            </Stack>
            
            <Stack spacing={2} sx={{ color: 'text.secondary' }}>
               <Box>
                  <Typography variant="subtitle2" fontWeight={700} color="text.primary">1. Module Library</Typography>
                  <Typography variant="body2">Click <b>"Add Extra Modules"</b> to search the catalog. A module can be a smart contract, a backend service, or a UI feature.</Typography>
               </Box>
               <Divider />
               <Box>
                  <Typography variant="subtitle2" fontWeight={700} color="text.primary">2. Configuration</Typography>
                  <Typography variant="body2">Select any module on the canvas to open the <b>Inspector</b>. Here you can configure parameters and see dependencies.</Typography>
               </Box>
               <Divider />
               <Box>
                  <Typography variant="subtitle2" fontWeight={700} color="text.primary">3. Connections</Typography>
                  <Typography variant="body2">Drag from one module&apos;s handle to another to create <i>Feeds</i> or <i>Triggers</i> links. <i>Requires</i> and <i>Governs</i> links are derived automatically.</Typography>
               </Box>
            </Stack>
            
            <Button fullWidth variant="contained" size="large" onClick={() => setIsHelpOpen(false)} sx={{ mt: 3, borderRadius: 2 }}>
               Got it
            </Button>
         </Box>
      </HelpDialog>

      {/* STU-048: Guided Connection Picker Dialog */}
      <Dialog open={Boolean(pendingConn)} onClose={() => setPendingConn(null)}>
        <DialogTitle>Choose Link Type</DialogTitle>
        <DialogContent>
          <Stack spacing={1.5} sx={{ mt: 1, minWidth: 320 }}>
            {(() => {
              const sMod = pendingConn?.source ? libById.get(modIdFromNodeId(pendingConn.source)) : null;
              const tMod = pendingConn?.target ? libById.get(modIdFromNodeId(pendingConn.target)) : null;
              return getValidConnectionPairs(sMod, tMod).map((pair) => (
                <Paper
                  key={pair.rel}
                  variant="outlined"
                  onClick={() => {
                    if (!pendingConn) return;
                    setEdges((eds) =>
                      addEdge(
                        {
                          ...pendingConn,
                          type: 'relation',
                          markerEnd: { type: MarkerType.ArrowClosed },
                          data: { rel: pair.rel },
                        },
                        eds,
                      ) as any,
                    );
                    setPendingConn(null);
                  }}
                  sx={{ p: 1.5, borderRadius: 2, cursor: 'pointer', '&:hover': { borderColor: 'primary.main' } }}
                >
                  <Typography variant="subtitle2" fontWeight={800}>{pair.label}</Typography>
                  <Typography variant="caption" color="text.secondary">{pair.description}</Typography>
                </Paper>
              ));
            })()}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setPendingConn(null)}>Cancel</Button>
        </DialogActions>
      </Dialog>

      {/* STU-050: Confirm Remove Module naming every dependant */}
      <Dialog open={Boolean(confirmRemoveId)} onClose={() => setConfirmRemoveId(null)}>
        <DialogTitle>Remove Module?</DialogTitle>
        <DialogContent>
          {(() => {
            const modId = confirmRemoveId ? modIdFromNodeId(confirmRemoveId) : '';
            const modTitle = libById.get(modId)?.title || modId;
            const dependants = getDependantsOf(modId, installedIds, libById);
            return (
              <Stack spacing={1.5} sx={{ mt: 0.5 }}>
                <Typography variant="body2">
                  Removing <strong>{modTitle}</strong> removes its capabilities from this Blueprint.
                </Typography>
                {dependants.length > 0 && (
                  <Alert severity="warning">
                    The following dependants will stop working: <strong>{dependants.join(', ')}</strong>.
                  </Alert>
                )}
              </Stack>
            );
          })()}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmRemoveId(null)}>Cancel</Button>
          <Button
            color="error"
            variant="contained"
            onClick={() => {
              if (confirmRemoveId) {
                setNodes((n) => n.filter((x) => x.id !== confirmRemoveId));
                setEdges((ed) => ed.filter((e) => e.source !== confirmRemoveId && e.target !== confirmRemoveId));
                if (selectedNodeId === confirmRemoveId) setSelectedNodeId(null);
              }
              setConfirmRemoveId(null);
            }}
          >
            Remove
          </Button>
        </DialogActions>
      </Dialog>

      {/* STU-052: Confirm Clear Canvas */}
      <Dialog open={confirmClearOpen} onClose={() => setConfirmClearOpen(false)}>
        <DialogTitle>Clear Canvas?</DialogTitle>
        <DialogContent>
          <Typography variant="body2">
            This removes all modules and links from the canvas. You can undo this action with Ctrl+Z.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmClearOpen(false)}>Cancel</Button>
          <Button
            color="error"
            variant="contained"
            onClick={() => {
              setNodes([]);
              setEdges([]);
              setSelectedOutcomeIds([]);
              setSelectedNodeId(null);
              setSelectedEdgeId(null);
              setConfirmClearOpen(false);
            }}
          >
            Clear Canvas
          </Button>
        </DialogActions>
      </Dialog>

    </Box>
  );
}

export default function Step1(props: { goPrev?: () => void; goNext?: () => void; }) {
  return (
    <ReactFlowProvider>
      <Step1Inner {...props} />
    </ReactFlowProvider>
  );
}
