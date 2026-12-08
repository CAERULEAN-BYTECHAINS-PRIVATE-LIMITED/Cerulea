'use client';

import React, { useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';

export interface WorkflowStateNode {
  id: string;
  name: string;
  isInitial?: boolean;
  isTerminal?: boolean;
}

export interface WorkflowTransition {
  id: string;
  from: string;
  to: string;
  guard: string;
  timerMs?: number;
  deadlineMs?: number;
}

export interface WorkflowDef {
  id: string;
  name: string;
  states: WorkflowStateNode[];
  transitions: WorkflowTransition[];
}

interface WorkflowCanvasProps {
  workflows: WorkflowDef[];
  onChange: (next: WorkflowDef[]) => void;
}

export function analyzeWorkflow(wf: WorkflowDef): {
  unreachable: string[];
  deadEnd: string[];
} {
  const initial = wf.states.find((s) => s.isInitial) || wf.states[0];
  const reachable = new Set<string>();
  if (initial) {
    const queue = [initial.id];
    reachable.add(initial.id);
    while (queue.length > 0) {
      const cur = queue.shift()!;
      for (const t of wf.transitions) {
        if (t.from === cur && !reachable.has(t.to)) {
          reachable.add(t.to);
          queue.push(t.to);
        }
      }
    }
  }

  const unreachable = wf.states.filter((s) => !reachable.has(s.id)).map((s) => s.name);
  const deadEnd = wf.states
    .filter((s) => !s.isTerminal && !wf.transitions.some((t) => t.from === s.id))
    .map((s) => s.name);

  return { unreachable, deadEnd };
}

/**
 * STU-070: Workflow canvas for states, guarded transitions, timers, and deadlines,
 * reporting unreachable and dead-end states by name.
 */
export default function WorkflowCanvas({ workflows, onChange }: WorkflowCanvasProps) {
  const activeWf: WorkflowDef = workflows[0] || {
    id: 'wf-default',
    name: 'Approval Workflow',
    states: [
      { id: 's-draft', name: 'Draft', isInitial: true },
      { id: 's-review', name: 'In Review' },
      { id: 's-approved', name: 'Approved', isTerminal: true },
    ],
    transitions: [
      { id: 't-1', from: 's-draft', to: 's-review', guard: 'submitted == true', timerMs: 0, deadlineMs: 86400000 },
      { id: 't-2', from: 's-review', to: 's-approved', guard: 'approvals >= 1', timerMs: 0, deadlineMs: 172800000 },
    ],
  };

  const [newStateName, setNewStateName] = useState('');
  const [fromId, setFromId] = useState(activeWf.states[0]?.id || '');
  const [toId, setToId] = useState(activeWf.states[1]?.id || '');
  const [guardExpr, setGuardExpr] = useState('role == "reviewer"');
  const [timerMs, setTimerMs] = useState(0);
  const [deadlineMs, setDeadlineMs] = useState(86400000);

  const commit = (updated: WorkflowDef) => {
    if (workflows.length === 0) onChange([updated]);
    else onChange([updated, ...workflows.slice(1)]);
  };

  const diagnostics = useMemo(() => analyzeWorkflow(activeWf), [activeWf]);

  const addState = () => {
    const trimmed = newStateName.trim();
    if (!trimmed) return;
    const id = `s-${Date.now().toString(36)}`;
    commit({
      ...activeWf,
      states: [...activeWf.states, { id, name: trimmed, isTerminal: false }],
    });
    setNewStateName('');
  };

  const addTransition = () => {
    if (!fromId || !toId) return;
    commit({
      ...activeWf,
      transitions: [
        ...activeWf.transitions,
        {
          id: `t-${Date.now().toString(36)}`,
          from: fromId,
          to: toId,
          guard: guardExpr.trim() || 'true',
          timerMs: Number(timerMs) || 0,
          deadlineMs: Number(deadlineMs) || 0,
        },
      ],
    });
  };

  return (
    <Box sx={{ p: 4, height: '100%', overflowY: 'auto', display: 'flex', justifyContent: 'center' }}>
      <Box sx={{ width: '100%', maxWidth: 1000 }}>
        <Typography variant="h5" fontWeight={800}>Workflows</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 3, mt: 0.5 }}>
          Define workflow states, guarded transitions, timers, and deadlines. Unreachable and dead-end states are reported automatically.
        </Typography>

        {(diagnostics.unreachable.length > 0 || diagnostics.deadEnd.length > 0) && (
          <Alert severity="warning" sx={{ mb: 3 }}>
            {diagnostics.unreachable.length > 0 && (
              <div>Unreachable states: <strong>{diagnostics.unreachable.join(', ')}</strong>.</div>
            )}
            {diagnostics.deadEnd.length > 0 && (
              <div>Dead-end non-terminal states: <strong>{diagnostics.deadEnd.join(', ')}</strong>.</div>
            )}
          </Alert>
        )}

        <Paper variant="outlined" sx={{ p: 3, borderRadius: 3, mb: 3 }}>
          <Typography variant="subtitle1" fontWeight={800} mb={1.5}>States</Typography>
          <Stack direction="row" spacing={1} flexWrap="wrap" mb={2}>
            {activeWf.states.map((s) => (
              <Chip
                key={s.id}
                label={`${s.name}${s.isInitial ? ' (Initial)' : ''}${s.isTerminal ? ' (Terminal)' : ''}`}
                color={s.isInitial ? 'primary' : s.isTerminal ? 'success' : 'default'}
                onDelete={
                  s.isInitial
                    ? undefined
                    : () =>
                        commit({
                          ...activeWf,
                          states: activeWf.states.filter((x) => x.id !== s.id),
                          transitions: activeWf.transitions.filter((t) => t.from !== s.id && t.to !== s.id),
                        })
                }
              />
            ))}
          </Stack>
          <Stack direction="row" spacing={1.5}>
            <TextField
              size="small"
              label="New state name"
              value={newStateName}
              onChange={(e) => setNewStateName(e.target.value)}
            />
            <Button variant="outlined" startIcon={<AddIcon />} onClick={addState}>
              Add State
            </Button>
          </Stack>
        </Paper>

        <Paper variant="outlined" sx={{ p: 3, borderRadius: 3 }}>
          <Typography variant="subtitle1" fontWeight={800} mb={2}>Guarded Transitions, Timers &amp; Deadlines</Typography>
          <Stack spacing={1.5} mb={3}>
            {activeWf.transitions.map((t) => {
              const fromName = activeWf.states.find((s) => s.id === t.from)?.name || t.from;
              const toName = activeWf.states.find((s) => s.id === t.to)?.name || t.to;
              return (
                <Paper key={t.id} variant="outlined" sx={{ p: 1.5, borderRadius: 2 }}>
                  <Stack direction={{ xs: 'column', sm: 'row' }} alignItems={{ sm: 'center' }} justifyContent="space-between" spacing={1}>
                    <Box>
                      <Typography variant="body2" fontWeight={700}>
                        {fromName} → {toName}
                      </Typography>
                      <Typography variant="caption" color="text.secondary" sx={{ fontFamily: 'monospace' }}>
                        Guard: {t.guard} · Timer: {t.timerMs || 0}ms · Deadline: {t.deadlineMs || 0}ms
                      </Typography>
                    </Box>
                    <Button
                      size="small"
                      color="error"
                      startIcon={<DeleteOutlineIcon />}
                      onClick={() =>
                        commit({
                          ...activeWf,
                          transitions: activeWf.transitions.filter((x) => x.id !== t.id),
                        })
                      }
                    >
                      Remove
                    </Button>
                  </Stack>
                </Paper>
              );
            })}
          </Stack>

          <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5}>
            <TextField
              select
              size="small"
              label="From"
              value={fromId}
              onChange={(e) => setFromId(e.target.value)}
              SelectProps={{ native: true }}
              sx={{ minWidth: 130 }}
            >
              {activeWf.states.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </TextField>
            <TextField
              select
              size="small"
              label="To"
              value={toId}
              onChange={(e) => setToId(e.target.value)}
              SelectProps={{ native: true }}
              sx={{ minWidth: 130 }}
            >
              {activeWf.states.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </TextField>
            <TextField
              size="small"
              label="Guard formula"
              value={guardExpr}
              onChange={(e) => setGuardExpr(e.target.value)}
              sx={{ flex: 1 }}
            />
            <TextField
              size="small"
              type="number"
              label="Timer (ms)"
              value={timerMs}
              onChange={(e) => setTimerMs(Number(e.target.value))}
              sx={{ width: 120 }}
            />
            <TextField
              size="small"
              type="number"
              label="Deadline (ms)"
              value={deadlineMs}
              onChange={(e) => setDeadlineMs(Number(e.target.value))}
              sx={{ width: 130 }}
            />
            <Button variant="contained" onClick={addTransition}>
              Add Transition
            </Button>
          </Stack>
        </Paper>
      </Box>
    </Box>
  );
}
