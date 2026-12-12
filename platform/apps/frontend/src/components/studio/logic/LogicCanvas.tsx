// FILE: src/components/studio/logic/LogicCanvas.tsx
'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Divider,
  MenuItem,
  Paper,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import {
  Background,
  Connection,
  Controls,
  Edge,
  Handle,
  MiniMap,
  Node,
  Position,
  ReactFlow,
  ReactFlowProvider,
  addEdge,
  useEdgesState,
  useNodesState,
} from 'reactflow';
import 'reactflow/dist/style.css';
import FormulaBar from './FormulaBar';

export interface PaletteBlock {
  id: string;
  label: string;
  category: string;
  primitive: string;
  formula?: string;
}

export interface LogicEdgeData {
  label?: string;
  condition?: string;
  retries?: number;
  timeoutMs?: number;
  onError?: 'abort' | 'compensate' | 'retry';
}

function wouldCreateCycle(
  edges: Edge[],
  source: string,
  target: string,
): boolean {
  if (source === target) return true;
  const adj = new Map<string, string[]>();
  for (const e of edges) {
    const list = adj.get(e.source) ?? [];
    list.push(e.target);
    adj.set(e.source, list);
  }
  const stack = [target];
  const visited = new Set<string>();
  while (stack.length > 0) {
    const cur = stack.pop()!;
    if (cur === source) return true;
    if (visited.has(cur)) continue;
    visited.add(cur);
    for (const nxt of adj.get(cur) ?? []) {
      stack.push(nxt);
    }
  }
  return false;
}

function LogicBlockNode({ data, selected }: { data: any; selected: boolean }) {
  return (
    <Paper
      variant="outlined"
      sx={{
        minWidth: 190,
        p: 1.25,
        borderRadius: 2,
        borderColor: selected ? 'primary.main' : 'divider',
        bgcolor: 'background.paper',
      }}
    >
      <Handle type="target" position={Position.Left} />
      <Chip label={data.primitive || 'rule'} size="small" sx={{ height: 18, fontSize: '0.6rem', mb: 0.5 }} />
      <Typography variant="subtitle2" fontWeight={700} noWrap>
        {data.label}
      </Typography>
      {data.formula && (
        <Typography variant="caption" color="text.secondary" sx={{ fontFamily: 'monospace', display: 'block' }} noWrap>
          {data.formula}
        </Typography>
      )}
      <Handle type="source" position={Position.Right} />
    </Paper>
  );
}

const nodeTypes = { logicBlock: LogicBlockNode };

interface LogicCanvasProps {
  initialNodes?: Node[];
  initialEdges?: Edge<LogicEdgeData>[];
  onChange?: (graph: { nodes: Node[]; edges: Edge<LogicEdgeData>[] }) => void;
}

function LogicCanvasInner({ initialNodes = [], initialEdges = [], onChange }: LogicCanvasProps) {
  const [nodes, setNodes, onNodesChange] = useNodesState(initialNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState<LogicEdgeData>(initialEdges);
  const [palette, setPalette] = useState<PaletteBlock[]>([]);
  const [search, setSearch] = useState('');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [cycleError, setCycleError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      fetch('/api/static/logic-palette?track=dapp').then((r) => (r.ok ? r.json() : { items: [] })),
      fetch('/api/static/logic-palette?track=blockchain').then((r) => (r.ok ? r.json() : { items: [] })),
    ])
      .then(([dRes, bRes]) => {
        const merged = [...(dRes?.items || []), ...(bRes?.items || [])];
        const byId = new Map<string, PaletteBlock>();
        for (const item of merged) {
          const id = String(item.id || item.type || item.label);
          if (!byId.has(id)) {
            byId.set(id, {
              id,
              label: String(item.label || item.title || id),
              category: String(item.category || 'Blueprint'),
              primitive: String(item.primitive || item.kind || 'action'),
              formula: typeof item.formula === 'string' ? item.formula : '',
            });
          }
        }
        setPalette(Array.from(byId.values()));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    onChange?.({ nodes, edges });
  }, [nodes, edges, onChange]);

  const onConnect = useCallback(
    (conn: Connection) => {
      if (!conn.source || !conn.target) return;
      if (wouldCreateCycle(edges, conn.source, conn.target)) {
        setCycleError('Connection refused: a loop is not permitted in Blueprint logic.');
        return;
      }
      setCycleError(null);
      setEdges((eds) =>
        addEdge(
          {
            ...conn,
            type: 'smoothstep',
            label: 'then',
            data: { label: 'then', condition: 'true', retries: 0, timeoutMs: 5000, onError: 'abort' },
          },
          eds,
        ),
      );
    },
    [edges, setEdges],
  );

  const addBlock = (b: PaletteBlock) => {
    const id = `lb_${Date.now().toString(36)}`;
    setNodes((nds) => [
      ...nds,
      {
        id,
        type: 'logicBlock',
        position: { x: 120 + (nds.length % 4) * 210, y: 80 + Math.floor(nds.length / 4) * 110 },
        data: { label: b.label, primitive: b.primitive, formula: b.formula || '' },
      },
    ]);
    setSelectedNodeId(id);
    setSelectedEdgeId(null);
  };

  const selectedNode = useMemo(() => nodes.find((n) => n.id === selectedNodeId) || null, [nodes, selectedNodeId]);
  const selectedEdge = useMemo(() => edges.find((e) => e.id === selectedEdgeId) || null, [edges, selectedEdgeId]);

  const filteredPalette = useMemo(() => {
    if (!search.trim()) return palette;
    const q = search.toLowerCase();
    return palette.filter((p) => `${p.label} ${p.category} ${p.primitive}`.toLowerCase().includes(q));
  }, [palette, search]);

  return (
    <Box sx={{ display: 'flex', height: '100%', minHeight: 380, border: '1px solid', borderColor: 'divider', borderRadius: 2, overflow: 'hidden' }}>
      {/* Palette */}
      <Box sx={{ width: 220, borderRight: '1px solid', borderColor: 'divider', p: 1.25, display: 'flex', flexDirection: 'column', gap: 1, overflowY: 'auto' }}>
        <Typography variant="caption" fontWeight={800}>
          LOGIC PALETTE ({palette.length})
        </Typography>
        <TextField size="small" placeholder="Search blocks..." value={search} onChange={(e) => setSearch(e.target.value)} />
        <Stack spacing={0.75}>
          {filteredPalette.map((b) => (
            <Button
              key={b.id}
              size="small"
              variant="outlined"
              startIcon={<AddIcon fontSize="small" />}
              onClick={() => addBlock(b)}
              sx={{ justifyContent: 'flex-start', textAlign: 'left', fontSize: '0.72rem' }}
            >
              {b.label}
            </Button>
          ))}
        </Stack>
      </Box>

      {/* Flow Canvas */}
      <Box sx={{ flex: 1, position: 'relative' }}>
        {cycleError && (
          <Alert severity="error" onClose={() => setCycleError(null)} sx={{ position: 'absolute', top: 8, left: 8, right: 8, zIndex: 20 }}>
            {cycleError}
          </Alert>
        )}
        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          onNodeClick={(_, n) => { setSelectedNodeId(n.id); setSelectedEdgeId(null); }}
          onEdgeClick={(_, e) => { setSelectedEdgeId(e.id); setSelectedNodeId(null); }}
          onPaneClick={() => { setSelectedNodeId(null); setSelectedEdgeId(null); }}
          nodeTypes={nodeTypes}
          fitView
        >
          <Background />
          <Controls />
          <MiniMap />
        </ReactFlow>
      </Box>

      {/* Block / Edge Inspector (STU-068, STU-071) */}
      {(selectedNode || selectedEdge) && (
        <Box sx={{ width: 270, borderLeft: '1px solid', borderColor: 'divider', p: 1.5, overflowY: 'auto' }}>
          {selectedNode && (
            <Stack spacing={1.5}>
              <Typography variant="subtitle2" fontWeight={800}>Block Properties</Typography>
              <TextField
                size="small"
                label="Label"
                value={selectedNode.data.label || ''}
                onChange={(e) =>
                  setNodes((nds) => nds.map((n) => (n.id === selectedNode.id ? { ...n, data: { ...n.data, label: e.target.value } } : n)))
                }
              />
              <FormulaBar
                label="Expression"
                value={selectedNode.data.formula || ''}
                onChange={(val) =>
                  setNodes((nds) => nds.map((n) => (n.id === selectedNode.id ? { ...n, data: { ...n.data, formula: val } } : n)))
                }
              />
              <Button
                size="small"
                color="error"
                startIcon={<DeleteOutlineIcon />}
                onClick={() => {
                  setNodes((nds) => nds.filter((n) => n.id !== selectedNode.id));
                  setEdges((eds) => eds.filter((e) => e.source !== selectedNode.id && e.target !== selectedNode.id));
                  setSelectedNodeId(null);
                }}
              >
                Remove Block
              </Button>
            </Stack>
          )}

          {selectedEdge && (
            <Stack spacing={1.5}>
              <Typography variant="subtitle2" fontWeight={800}>Edge Properties</Typography>
              <TextField
                size="small"
                label="Label"
                value={selectedEdge.data?.label || ''}
                onChange={(e) =>
                  setEdges((eds) => eds.map((ed) => (ed.id === selectedEdge.id ? { ...ed, label: e.target.value, data: { ...ed.data, label: e.target.value } } : ed)))
                }
              />
              <FormulaBar
                label="Condition"
                expectedType="bool"
                value={selectedEdge.data?.condition || ''}
                onChange={(val) =>
                  setEdges((eds) => eds.map((ed) => (ed.id === selectedEdge.id ? { ...ed, data: { ...ed.data, condition: val } } : ed)))
                }
              />
              <TextField
                size="small"
                type="number"
                label="Retries"
                value={selectedEdge.data?.retries ?? 0}
                onChange={(e) =>
                  setEdges((eds) => eds.map((ed) => (ed.id === selectedEdge.id ? { ...ed, data: { ...ed.data, retries: Number(e.target.value) } } : ed)))
                }
              />
              <TextField
                size="small"
                type="number"
                label="Timeout (ms)"
                value={selectedEdge.data?.timeoutMs ?? 5000}
                onChange={(e) =>
                  setEdges((eds) => eds.map((ed) => (ed.id === selectedEdge.id ? { ...ed, data: { ...ed.data, timeoutMs: Number(e.target.value) } } : ed)))
                }
              />
              <Select
                size="small"
                value={selectedEdge.data?.onError || 'abort'}
                onChange={(e) =>
                  setEdges((eds) => eds.map((ed) => (ed.id === selectedEdge.id ? { ...ed, data: { ...ed.data, onError: e.target.value as any } } : ed)))
                }
              >
                <MenuItem value="abort">On error: Abort</MenuItem>
                <MenuItem value="compensate">On error: Compensate</MenuItem>
                <MenuItem value="retry">On error: Retry</MenuItem>
              </Select>
              <Divider />
              <Button
                size="small"
                color="error"
                onClick={() => {
                  setEdges((eds) => eds.filter((ed) => ed.id !== selectedEdge.id));
                  setSelectedEdgeId(null);
                }}
              >
                Delete Edge
              </Button>
            </Stack>
          )}
        </Box>
      )}
    </Box>
  );
}

export default function LogicCanvas(props: LogicCanvasProps) {
  return (
    <ReactFlowProvider>
      <LogicCanvasInner {...props} />
    </ReactFlowProvider>
  );
}
