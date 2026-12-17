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
  guard: Record<string, unknown> | null;
  action?: string;
  timerMs?: number;
}

export interface WorkflowDef {
  id: string;
  name: string;
  collection: string;
  stateField: string;
  states: WorkflowStateNode[];
  transitions: WorkflowTransition[];
  deadlines?: Array<{ id: string; state: string; due: Record<string, unknown>; onMiss: { MoveTo?: string; Run?: string; Emit?: string } }>;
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
    id: 'approval_workflow',
    name: 'Approval Workflow',
    collection: '',
    stateField: 'state',
    states: [
      { id: 'draft', name: 'Draft', isInitial: true },
      { id: 'review', name: 'In Review' },
      { id: 'approved', name: 'Approved', isTerminal: true },
    ],
    transitions: [],
  };

  const [newStateName, setNewStateName] = useState('');
  const [fromId, setFromId] = useState(activeWf.states[0]?.id || '');
  const [toId, setToId] = useState(activeWf.states[1]?.id || '');
  const [guardExpr, setGuardExpr] = useState('{"Literal":{"Bool":true}}');
  const [timerMs, setTimerMs] = useState(0);
  const [transitionAction, setTransitionAction] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [deadlineState, setDeadlineState] = useState(activeWf.states[0]?.id || '');
  const [deadlineDue, setDeadlineDue] = useState('{"Field":{"base":{"Bound":"record"},"field":"due_at"}}');
  const [deadlineAction, setDeadlineAction] = useState<'MoveTo' | 'Run' | 'Emit'>('MoveTo');
  const [deadlineTarget, setDeadlineTarget] = useState(activeWf.states[1]?.id || '');

  const commit = (updated: WorkflowDef) => {
    if (workflows.length === 0) onChange([updated]);
    else onChange([updated, ...workflows.slice(1)]);
  };

  const diagnostics = useMemo(() => analyzeWorkflow(activeWf), [activeWf]);

  const addState = () => {
    const trimmed = newStateName.trim();
    if (!trimmed) return;
    const id = `s_${Date.now().toString(36)}`;
    commit({
      ...activeWf,
      states: [...activeWf.states, { id, name: trimmed, isTerminal: false }],
    });
    setNewStateName('');
  };

  const addTransition = () => {
    if (!fromId || !toId) return;
    let guard: Record<string, unknown> | null = null;
    if (!timerMs) {
      try {
        const parsed = JSON.parse(guardExpr);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || Object.keys(parsed).length !== 1) throw new Error('The guard must be one typed expression.');
        guard = parsed;
      } catch (error) {
        setFormError(error instanceof Error ? error.message : 'Invalid guard expression.');
        return;
      }
    }
    setFormError(null);
    commit({
      ...activeWf,
      transitions: [
        ...activeWf.transitions,
        {
          id: `t_${Date.now().toString(36)}`,
          from: fromId,
          to: toId,
          guard,
          action: timerMs ? undefined : transitionAction.trim() || undefined,
          timerMs: Number(timerMs) || 0,
        },
      ],
    });
  };

  const addDeadline = () => {
    try {
      const due = JSON.parse(deadlineDue);
      if (!due || typeof due !== 'object' || Array.isArray(due) || Object.keys(due).length !== 1) throw new Error('Deadline due time must be one typed expression.');
      if (!deadlineState || !deadlineTarget.trim()) throw new Error('Choose a watched state and an action target.');
      commit({ ...activeWf, deadlines: [...(activeWf.deadlines ?? []), {
        id: `deadline_${Date.now().toString(36)}`, state: deadlineState, due,
        onMiss: { [deadlineAction]: deadlineTarget.trim() },
      }] });
      setFormError(null);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Invalid deadline.');
    }
  };

  return (
    <Box sx={{ p: 4, height: '100%', overflowY: 'auto', display: 'flex', justifyContent: 'center' }}>
      <Box sx={{ width: '100%', maxWidth: 1000 }}>
        <Typography variant="h5" fontWeight={800}>Workflows</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 3, mt: 0.5 }}>
          Define workflow states, guarded transitions, timers, and deadlines. Unreachable and dead-end states are reported automatically.
        </Typography>
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} sx={{ mb: 2 }}>
          <TextField size="small" label="Workflow ID" value={activeWf.id} onChange={(e) => commit({ ...activeWf, id: e.target.value })} />
          <TextField size="small" label="Collection" value={activeWf.collection} onChange={(e) => commit({ ...activeWf, collection: e.target.value })} />
          <TextField size="small" label="State field" value={activeWf.stateField} onChange={(e) => commit({ ...activeWf, stateField: e.target.value })} />
        </Stack>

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
                        Guard: {t.guard ? JSON.stringify(t.guard) : 'timer'} · Timer: {t.timerMs || 0}ms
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
              label="Typed guard expression (JSON)"
              value={guardExpr}
              onChange={(e) => setGuardExpr(e.target.value)}
              sx={{ flex: 1 }}
            />
            <TextField size="small" label="Action ID" value={transitionAction} onChange={(e) => setTransitionAction(e.target.value)} />
            <TextField
              size="small"
              type="number"
              label="Timer (ms)"
              value={timerMs}
              onChange={(e) => setTimerMs(Number(e.target.value))}
              sx={{ width: 120 }}
            />
            <Button variant="contained" onClick={addTransition}>
              Add Transition
            </Button>
          </Stack>
          {formError && <Alert severity="error" sx={{ mt: 2 }}>{formError}</Alert>}
        </Paper>
        <Paper variant="outlined" sx={{ p: 3, borderRadius: 3, mt: 3 }}>
          <Typography variant="subtitle1" fontWeight={800} mb={2}>Absolute deadlines</Typography>
          {(activeWf.deadlines ?? []).map((deadline) => <Stack key={deadline.id} direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }}>
            <Typography variant="body2">{deadline.id}: {deadline.state} → {JSON.stringify(deadline.onMiss)}</Typography>
            <Button size="small" color="error" onClick={() => commit({ ...activeWf, deadlines: (activeWf.deadlines ?? []).filter((entry) => entry.id !== deadline.id) })}>Remove</Button>
          </Stack>)}
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5}>
            <TextField select size="small" label="Watched state" value={deadlineState} onChange={(e) => setDeadlineState(e.target.value)} SelectProps={{ native: true }}>
              {activeWf.states.map((state) => <option key={state.id} value={state.id}>{state.name}</option>)}
            </TextField>
            <TextField size="small" label="Typed due time (JSON)" value={deadlineDue} onChange={(e) => setDeadlineDue(e.target.value)} sx={{ flex: 1 }} />
            <TextField select size="small" label="On miss" value={deadlineAction} onChange={(e) => setDeadlineAction(e.target.value as 'MoveTo' | 'Run' | 'Emit')} SelectProps={{ native: true }}>
              <option value="MoveTo">Move to state</option><option value="Run">Run action</option><option value="Emit">Emit event</option>
            </TextField>
            <TextField size="small" label="Target ID" value={deadlineTarget} onChange={(e) => setDeadlineTarget(e.target.value)} />
            <Button variant="outlined" onClick={addDeadline}>Add deadline</Button>
          </Stack>
        </Paper>
      </Box>
    </Box>
  );
}
