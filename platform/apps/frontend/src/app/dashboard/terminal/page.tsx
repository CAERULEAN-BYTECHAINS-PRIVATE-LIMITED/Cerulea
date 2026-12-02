'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Box,
  Button,
  Chip,
  FormControl,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  Switch,
  FormControlLabel,
  Typography,
} from '@mui/material';
import RefreshIcon from '@mui/icons-material/Refresh';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import TravelExploreIcon from '@mui/icons-material/TravelExplore';
import TerminalIcon from '@mui/icons-material/Terminal';
import Link from 'next/link';
import { useDashboardProject } from '@/context/DashboardProjectContext';

export default function PrivateChainTerminalPage() {
  const { projects, selectedProjectId, setSelectedProjectId } = useDashboardProject();
  const privateChains = projects.filter((p) => p.projectType === 'blockchain');

  const activeChainId =
    privateChains.find((p) => p.id === selectedProjectId)?.id || privateChains[0]?.id || '';

  const [info, setInfo] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [starting, setStarting] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);

  const loadLogs = useCallback(async () => {
    if (!activeChainId) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/chain/private/logs?projectId=${encodeURIComponent(activeChainId)}`);
      if (res.ok) {
        const data = await res.json();
        if (data?.ok) setInfo(data);
      }
    } finally {
      setLoading(false);
    }
  }, [activeChainId]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  useEffect(() => {
    if (!autoRefresh || !activeChainId) return;
    const timer = setInterval(loadLogs, 3000);
    return () => clearInterval(timer);
  }, [autoRefresh, activeChainId, loadLogs]);

  const handleStartNode = async () => {
    if (!activeChainId) return;
    setStarting(true);
    try {
      await fetch('/api/chain/private/logs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId: activeChainId, action: 'start' }),
      });
      await loadLogs();
    } finally {
      setStarting(false);
    }
  };

  return (
    <Stack spacing={3}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={2}>
        <Box>
          <Stack direction="row" alignItems="center" spacing={1.5}>
            <TerminalIcon color="primary" />
            <Typography variant="h4" fontWeight={900}>Private Chain Terminal</Typography>
            {info && (
              <Chip
                label={info.nodeOnline ? `Online · Block #${info.blockNumber ?? 0}` : 'Offline'}
                color={info.nodeOnline ? 'success' : 'default'}
                size="small"
                variant="outlined"
              />
            )}
          </Stack>
          <Typography variant="body2" color="text.secondary">
            Live node output, RPC endpoints, and runtime controls for your sovereign private chains.
          </Typography>
        </Box>

        <Stack direction="row" spacing={1.5} alignItems="center">
          <FormControl size="small" sx={{ minWidth: 220 }}>
            <InputLabel>Private Chain</InputLabel>
            <Select
              label="Private Chain"
              value={activeChainId}
              onChange={(e) => setSelectedProjectId(String(e.target.value))}
            >
              {privateChains.map((c) => (
                <MenuItem key={c.id} value={c.id}>{c.name}</MenuItem>
              ))}
            </Select>
          </FormControl>

          <FormControlLabel
            control={<Switch size="small" checked={autoRefresh} onChange={(e) => setAutoRefresh(e.target.checked)} />}
            label={<Typography variant="caption">Live (3s)</Typography>}
          />

          <Button variant="outlined" startIcon={<RefreshIcon />} onClick={loadLogs} disabled={loading || !activeChainId} sx={{ borderRadius: 999 }}>
            Refresh
          </Button>
        </Stack>
      </Stack>

      {privateChains.length === 0 ? (
        <Paper variant="outlined" sx={{ p: 4, borderRadius: 3, textAlign: 'center' }}>
          <Typography variant="h6" fontWeight={700} gutterBottom>
            No Private Chains Provisioned Yet
          </Typography>
          <Typography variant="body2" color="text.secondary" mb={2}>
            Create a project using &ldquo;Create Private Chain&rdquo; in Studio and provision it to view its live terminal and explorer here.
          </Typography>
          <Button component={Link} href="/studio" variant="contained" sx={{ borderRadius: 999 }}>
            Create Private Chain
          </Button>
        </Paper>
      ) : (
        <>
          {info && (
            <Paper variant="outlined" sx={{ p: 2.5, borderRadius: 3 }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={2}>
                <Stack spacing={0.5}>
                  <Typography variant="caption" color="text.secondary">
                    <b>RPC Endpoint:</b> <code>{info.rpcUrl}</code> · <b>P2P Port:</b> <code>{info.p2pPort}</code> · <b>Peers:</b> {info.peers}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    <b>Workspace:</b> <code>{info.chainDir}</code>
                  </Typography>
                  <Stack direction="row" flexWrap="wrap" gap={0.5} pt={0.5}>
                    {(info.corePallets || []).map((p: string) => (
                      <Chip key={p} label={p} size="small" variant="outlined" sx={{ fontSize: '0.68rem', fontFamily: 'monospace' }} />
                    ))}
                    {(info.optionalPallets || []).map((p: string) => (
                      <Chip key={p} label={p} size="small" color="primary" variant="outlined" sx={{ fontSize: '0.68rem', fontFamily: 'monospace' }} />
                    ))}
                  </Stack>
                </Stack>

                <Stack direction="row" spacing={1}>
                  {!info.nodeOnline && (
                    <Button
                      variant="contained"
                      color="success"
                      startIcon={<PlayArrowIcon />}
                      onClick={handleStartNode}
                      disabled={starting}
                      sx={{ borderRadius: 999 }}
                    >
                      {starting ? 'Starting...' : 'Start Node'}
                    </Button>
                  )}
                  <Button
                    component={Link}
                    href={`/explorer?rpc=${encodeURIComponent(info.rpcUrl)}`}
                    variant="contained"
                    startIcon={<TravelExploreIcon />}
                    sx={{ borderRadius: 999 }}
                  >
                    Open in Block Explorer
                  </Button>
                </Stack>
              </Stack>
            </Paper>
          )}

          <Paper
            variant="outlined"
            sx={{
              p: 2.5,
              borderRadius: 3,
              bgcolor: '#0b0e14',
              color: '#d4d8e0',
              fontFamily: 'monospace',
              fontSize: '0.78rem',
              lineHeight: 1.55,
              minHeight: 420,
              maxHeight: 560,
              overflowY: 'auto',
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
            }}
          >
            {info?.logs || 'Loading node logs...'}
          </Paper>
        </>
      )}
    </Stack>
  );
}
