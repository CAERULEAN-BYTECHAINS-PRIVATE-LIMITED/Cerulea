'use client';

import { useEffect, useState } from 'react';
import {
  Box, Typography, Paper, Stack, Chip, Button,
  Table, TableBody, TableCell, TableContainer, TableHead, TableRow,
  CircularProgress,
} from '@mui/material';
import Grid from '@mui/material/GridLegacy';
import { alpha, useTheme } from '@mui/material/styles';
import { useSession } from 'next-auth/react';
import AddIcon from '@mui/icons-material/Add';
import MemoryIcon from '@mui/icons-material/Memory';
import StorageIcon from '@mui/icons-material/Storage';
import SpeedIcon from '@mui/icons-material/Speed';
import HubIcon from '@mui/icons-material/Hub';
import NetworkCheckIcon from '@mui/icons-material/NetworkCheck';
import FiberManualRecordIcon from '@mui/icons-material/FiberManualRecord';

type Network = {
  id: string;
  name: string;
  type: string;
  visibility: 'public' | 'private';
  status: string;
  blockHeight: number | null;
  tps: number | null;
  lastBlock: string;
  region: string;
  rpcUrl: string | null;
  rpcPort: number | null;
  consensusHealth: number | null;
  explorerQuery: string | null;
};

const STATUS_META: Record<string, { color: string; label: string }> = {
  live:      { color: '#10b981', label: 'Live' },
  deploying: { color: '#f59e0b', label: 'Deploying' },
  paused:    { color: '#6b7db3', label: 'Paused' },
  building:  { color: '#6b7db3', label: 'Building' },
};

type Project = { id: string; name: string; projectType: string; status: string };

export default function NetworksPage() {
  const theme = useTheme();
  const { data: session } = useSession();
  const [networks, setNetworks] = useState<Network[]>([]);
  const [filter, setFilter] = useState<'all' | 'public' | 'private'>('all');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    const load = () =>
      fetch('/api/dashboard/networks')
        .then(r => r.json())
        .then(j => {
          if (cancelled) return;
          const raw: any[] = j.networks || [];
          const derived: Network[] = raw.map(n => ({
            id: n.id,
            name: n.name,
            type: n.type ?? (n.visibility === 'public' ? 'Public L1' : 'Private L1'),
            visibility: n.visibility === 'public' ? 'public' : 'private',
            status: n.status ?? 'building',
            blockHeight: n.blockHeight ?? null,
            tps: n.tps ?? null,
            lastBlock: n.blockHeight !== null && n.blockHeight !== undefined ? (n.rpcPort ? `:${n.rpcPort}` : 'live') : 'not deployed',
            region: n.region ?? 'local',
            rpcUrl: n.rpcUrl ?? null,
            rpcPort: n.rpcPort ?? null,
            consensusHealth: n.consensusHealth ?? null,
            explorerQuery: n.explorerQuery ?? null,
          }));
          setNetworks(derived);
        })
        .catch(() => {})
        .finally(() => { if (!cancelled) setLoading(false); });
    load();
    const timer = setInterval(load, 5000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [session]);

  const visibleNetworks = filter === 'all' ? networks : networks.filter((n) => n.visibility === filter);
  const publicCount = networks.filter((n) => n.visibility === 'public').length;
  const privateCount = networks.filter((n) => n.visibility === 'private').length;
  const liveNets = networks.filter((n) => n.status === 'live');

  const openExplorer = (net: Network) => {
    const isLocal = window.location.hostname.includes('localhost');
    const base = isLocal ? 'http://localhost:3002' : 'https://explorer.cerulea.io';
    const params = new URLSearchParams();
    if (net.explorerQuery) params.set('chain', net.explorerQuery);
    if (net.rpcUrl) params.set('rpc', net.rpcUrl);
    const qs = params.toString();
    window.open(qs ? `${base}?${qs}` : base, '_blank', 'noopener,noreferrer');
  };
  const totalTPS = liveNets.reduce((s, n) => s + (n.tps ?? 0), 0);
  const avgConsensus = liveNets.length > 0
    ? (liveNets.reduce((s, n) => s + (n.consensusHealth ?? 0), 0) / liveNets.length).toFixed(1)
    : 'N/A';

  const goToStudio = () => {
    const isLocal = window.location.hostname.includes('localhost');
    window.location.href = isLocal ? 'http://studio.localhost:3000' : 'https://studio.cerulea.io';
  };

  const statCards = [
    { label: 'Live Networks', value: liveNets.length, color: '#10b981', icon: <NetworkCheckIcon sx={{ fontSize: 26 }} /> },
    { label: 'Total Networks', value: networks.length, color: '#4F46E5', icon: <HubIcon sx={{ fontSize: 26 }} /> },
    { label: 'Combined TPS', value: `${totalTPS}`, unit: 'tx/s', color: '#f59e0b', icon: <SpeedIcon sx={{ fontSize: 26 }} /> },
    { label: 'Consensus Health', value: avgConsensus, unit: '%', color: '#8b5cf6', icon: <MemoryIcon sx={{ fontSize: 26 }} /> },
  ];

  return (
    <Box sx={{ p: 4, maxWidth: 1200, mx: 'auto' }}>
      {/* Header */}
      <Stack direction="row" alignItems="flex-start" justifyContent="space-between" mb={4}>
        <Box>
          <Typography variant="overline" sx={{ color: 'primary.main', fontWeight: 800, letterSpacing: 1.5, fontSize: '0.62rem' }}>
            FLEET MANAGEMENT
          </Typography>
          <Typography variant="h4" fontWeight={900} sx={{
            background: `linear-gradient(135deg, ${theme.palette.mode === 'dark' ? '#e0e7ff' : '#1e1b4b'} 0%, #a5b4fc 60%)`,
            WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent', letterSpacing: -0.5, mt: 0.5,
          }}>
            Networks / Fleet
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75 }}>
            Real-time telemetry across all your deployed blockchain networks.
          </Typography>
        </Box>
        <Button variant="contained" startIcon={<AddIcon />} onClick={goToStudio}
          sx={{ fontWeight: 700, bgcolor: 'primary.main' }}>
          Deploy New Network
        </Button>
      </Stack>

      {loading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}><CircularProgress /></Box>
      ) : networks.length === 0 ? (
        <Paper variant="outlined" sx={{ borderRadius: 3, py: 12, textAlign: 'center', borderStyle: 'dashed' }}>
          <Box sx={{ width: 72, height: 72, borderRadius: 3, bgcolor: alpha('#4F46E5', 0.07), display: 'flex', alignItems: 'center', justifyContent: 'center', mx: 'auto', mb: 2.5 }}>
            <NetworkCheckIcon sx={{ fontSize: 36, color: '#4F46E5', opacity: 0.5 }} />
          </Box>
          <Typography variant="subtitle1" fontWeight={700} gutterBottom>No deployed networks yet</Typography>
          <Button variant="contained" startIcon={<AddIcon />} onClick={goToStudio} sx={{ mt: 1.5, borderRadius: 1 }}>
            Deploy Your First Network
          </Button>
        </Paper>
      ) : (
        <>
          {/* Stat strip */}
          <Grid container spacing={2.5} mb={4}>
            {statCards.map((s) => (
              <Grid key={s.label} xs={12} sm={6} md={3}>
                <Paper variant="outlined" sx={{ p: 2.5, borderRadius: 3, bgcolor: alpha(s.color, 0.05), borderColor: alpha(s.color, 0.18) }}>
                  <Stack direction="row" alignItems="flex-start" justifyContent="space-between">
                    <Box>
                      <Typography variant="caption" sx={{ color: s.color, fontWeight: 800, letterSpacing: 0.8, fontSize: '0.62rem' }}>{s.label.toUpperCase()}</Typography>
                      <Stack direction="row" alignItems="baseline" spacing={0.5} mt={0.5}>
                        <Typography variant="h3" fontWeight={900} sx={{ color: s.color, lineHeight: 1 }}>{s.value}</Typography>
                        {s.unit && <Typography variant="caption" color="text.secondary" fontWeight={600}>{s.unit}</Typography>}
                      </Stack>
                    </Box>
                    <Box sx={{ color: s.color, opacity: 0.5 }}>{s.icon}</Box>
                  </Stack>
                </Paper>
              </Grid>
            ))}
          </Grid>

          {/* Networks table */}
          <Paper variant="outlined" sx={{ borderRadius: 3, overflow: 'hidden' }}>
            <Box sx={{ px: 3, py: 2, borderBottom: '1px solid', borderColor: 'divider', bgcolor: alpha('#4F46E5', 0.02) }}>
              <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1.5}>
                <Stack direction="row" alignItems="center" spacing={1.5}>
                  <HubIcon sx={{ fontSize: 16, color: 'primary.main' }} />
                  <Typography variant="overline" sx={{ fontSize: '0.62rem', fontWeight: 800, letterSpacing: 1, color: 'primary.main' }}>DEPLOYED NETWORKS</Typography>
                  <Chip label={visibleNetworks.length} size="small" sx={{ height: 18, fontSize: '0.62rem', fontWeight: 700, bgcolor: alpha('#4F46E5', 0.1), color: '#4F46E5', border: 'none' }} />
                </Stack>
                <Stack direction="row" spacing={0.75}>
                  {([
                    { key: 'all', label: `All (${networks.length})` },
                    { key: 'public', label: `Public (${publicCount})` },
                    { key: 'private', label: `Private (${privateCount})` },
                  ] as const).map((tab) => (
                    <Button
                      key={tab.key}
                      size="small"
                      variant={filter === tab.key ? 'contained' : 'outlined'}
                      onClick={() => setFilter(tab.key)}
                      sx={{ borderRadius: 1.5, fontSize: '0.68rem', fontWeight: 700, py: 0.25, px: 1.25 }}
                    >
                      {tab.label}
                    </Button>
                  ))}
                </Stack>
              </Stack>
            </Box>
            <TableContainer>
              <Table>
                <TableHead>
                  <TableRow sx={{ bgcolor: alpha('#4F46E5', 0.02) }}>
                    {['Network', 'Type', 'Status', 'Block Height', 'TPS', 'Consensus', 'RPC / Port', 'Region', ''].map((h) => (
                      <TableCell key={h} sx={{ fontWeight: 800, color: 'text.disabled', fontSize: '0.62rem', letterSpacing: 0.8, py: 1.5 }}>{h.toUpperCase()}</TableCell>
                    ))}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {visibleNetworks.map((net) => {
                    const sm = STATUS_META[net.status] ?? STATUS_META['building'];
                    const typeColor = net.visibility === 'public' ? '#10b981' : '#8b5cf6';
                    return (
                      <TableRow key={net.id} sx={{
                        borderLeft: `3px solid ${alpha(sm.color, 0.4)}`,
                        '&:hover': { bgcolor: alpha(sm.color, 0.03) },
                      }}>
                        <TableCell>
                          <Typography variant="body2" fontWeight={700}>{net.name}</Typography>
                          <Typography variant="caption" color="text.disabled" sx={{ fontFamily: 'monospace', fontSize: '0.65rem' }}>{net.id}</Typography>
                        </TableCell>
                        <TableCell>
                          <Box sx={{ display: 'inline-flex', px: 1.25, py: 0.4, borderRadius: 1.5, bgcolor: alpha(typeColor, 0.1), color: typeColor, fontSize: '0.65rem', fontWeight: 700 }}>
                            {net.type}
                          </Box>
                        </TableCell>
                        <TableCell>
                          <Stack direction="row" alignItems="center" spacing={0.75}>
                            <FiberManualRecordIcon sx={{ fontSize: 8, color: sm.color }} />
                            <Typography variant="body2" fontWeight={600} sx={{ color: sm.color }}>{sm.label}</Typography>
                          </Stack>
                        </TableCell>
                        <TableCell>
                          <Typography variant="body2" fontWeight={600}>{(net.blockHeight ?? 0) > 0 ? net.blockHeight!.toLocaleString() : '—'}</Typography>
                        </TableCell>
                        <TableCell>
                          <Typography variant="body2" fontWeight={600}>{(net.tps ?? 0) > 0 ? `${net.tps} tx/s` : '—'}</Typography>
                        </TableCell>
                        <TableCell>
                          <Typography variant="body2" fontWeight={600}
                            sx={{ color: (net.consensusHealth ?? 0) >= 99 ? '#10b981' : (net.consensusHealth ?? 0) >= 90 ? '#f59e0b' : (net.consensusHealth ?? 0) > 0 ? '#ef4444' : 'text.disabled' }}>
                            {(net.consensusHealth ?? 0) > 0 ? `${net.consensusHealth!.toFixed(1)}%` : '—'}
                          </Typography>
                        </TableCell>
                        <TableCell>
                          <Typography variant="body2" color="text.secondary" sx={{ fontFamily: 'monospace', fontSize: '0.72rem' }}>
                            {net.rpcPort ? `127.0.0.1:${net.rpcPort}` : net.lastBlock}
                          </Typography>
                        </TableCell>
                        <TableCell>
                          <Typography variant="body2" color="text.secondary">{net.region}</Typography>
                        </TableCell>
                        <TableCell align="right">
                          <Button size="small" variant="outlined" disabled={net.status !== 'live'} onClick={() => openExplorer(net)} sx={{ borderRadius: 1, fontSize: '0.68rem' }}>
                            Explorer
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </TableContainer>
          </Paper>
        </>
      )}
    </Box>
  );
}
