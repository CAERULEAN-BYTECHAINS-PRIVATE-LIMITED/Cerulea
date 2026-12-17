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
import { fetchNodeRpc } from '@/lib/node-rpc-client';
import { useDashboardProject } from '@/context/DashboardProjectContext';

type Network = {
  id: string;
  name: string;
  type: 'L1' | 'dApp';
  status: 'live' | 'deploying' | 'paused';
  blockHeight: number;
  tps: number;
  lastBlock: string;
  region: string;
  consensusHealth: number;
};

const STATUS_COLOR: Record<string, 'success' | 'warning' | 'default'> = {
  live: 'success',
  deploying: 'warning',
  paused: 'default',
};

function MetricCard({ label, value, unit, icon, color }: {
  label: string; value: string | number; unit?: string; icon: React.ReactNode; color: string;
}) {
  const theme = useTheme();
  return (
    <Paper variant="outlined" sx={{ p: 2.5, borderRadius: 3, background: alpha(color, 0.05), borderColor: alpha(color, 0.2) }}>
      <Stack direction="row" alignItems="flex-start" justifyContent="space-between">
        <Box>
          <Typography variant="caption" color="text.secondary" fontWeight={700} sx={{ letterSpacing: 0.5 }}>
            {label.toUpperCase()}
          </Typography>
          <Stack direction="row" alignItems="baseline" spacing={0.5} mt={0.5}>
            <Typography variant="h4" fontWeight={900} sx={{ color }}>{value}</Typography>
            {unit && <Typography variant="caption" color="text.secondary" fontWeight={600}>{unit}</Typography>}
          </Stack>
        </Box>
        <Box sx={{ color, opacity: 0.6 }}>{icon}</Box>
      </Stack>
    </Paper>
  );
}

type Project = { id: string; name: string; projectType: string; status: string };

export default function NetworksPage() {
  const theme = useTheme();
  const { data: session } = useSession();
  const { selectedProjectId, selectedRpcUrl } = useDashboardProject();
  const [networks, setNetworks] = useState<Network[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    (async () => {
      try {
        const rpc = selectedRpcUrl ?? undefined;
        const [projRes, blocksRes, chainRes, healthRes, validatorsRes] = await Promise.all([
          fetch('/api/projects'),
          fetchNodeRpc<any[]>('cerulea_getRecentBlocks', [5, null], rpc),
          fetchNodeRpc<string>('system_chain', [], rpc),
          fetchNodeRpc<{ peers: number; isSyncing: boolean }>('system_health', [], rpc),
          fetchNodeRpc<any[]>('cerulea_getValidatorDetails', [], rpc),
        ]);
        if (!projRes.ok) return;
        const j = await projRes.json();
        const userProjects: Project[] = j.projects || [];

        const blocks = blocksRes.ok && Array.isArray(blocksRes.result) ? blocksRes.result : [];
        const latestBlock = blocks[0];
        const blockHeight = typeof latestBlock?.number === 'number' ? latestBlock.number : 0;

        let lastBlock = 'N/A';
        if (typeof latestBlock?.sealedAt === 'number' && latestBlock.sealedAt > 0) {
          const diffSec = Math.max(0, Math.floor((Date.now() - latestBlock.sealedAt) / 1000));
          lastBlock = diffSec < 60 ? `${diffSec} sec ago` : `${Math.floor(diffSec / 60)} min ago`;
        } else if (blockHeight > 0) {
          lastBlock = `#${blockHeight}`;
        }

        let tps = 0;
        if (blocks.length >= 2) {
          const totalTx = blocks.reduce((sum, b) => sum + (Number(b?.transactionCount) || 0), 0);
          const newestMs = Number(blocks[0]?.sealedAt) || 0;
          const oldestMs = Number(blocks[blocks.length - 1]?.sealedAt) || 0;
          const elapsedSec = Math.max(1, (newestMs - oldestMs) / 1000);
          tps = Number((totalTx / elapsedSec).toFixed(2));
        }

        const chainLabel = chainRes.ok && chainRes.result ? chainRes.result : 'local-node';
        const nodeUp = healthRes.ok;
        const activeValidators =
          validatorsRes.ok && Array.isArray(validatorsRes.result) ? validatorsRes.result.length : 0;
        const consensusHealth = !nodeUp ? 0 : activeValidators > 0 || blockHeight > 0 ? 100 : 0;

        const derived: Network[] = userProjects
          .filter((p) => (p.status === 'active' || p.status === 'deploying') && (selectedProjectId === 'all' || p.id === selectedProjectId))
          .map((p) => ({
            id: `net-${p.id}`,
            name: p.name,
            type: p.projectType === 'blockchain' ? 'L1' : 'dApp',
            status: p.status === 'deploying' ? 'deploying' : nodeUp ? 'live' : 'paused',
            blockHeight: p.status === 'active' && nodeUp ? blockHeight : 0,
            tps: p.status === 'active' && nodeUp ? tps : 0,
            lastBlock: p.status === 'active' && nodeUp ? lastBlock : 'N/A',
            region: chainLabel,
            consensusHealth: p.status === 'active' ? consensusHealth : 0,
          }));
        if (!cancelled) setNetworks(derived);
      } catch {
        // leave empty if request fails
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [session, selectedProjectId, selectedRpcUrl]);

  const liveNets = networks.filter((n) => n.status === 'live');
  const totalTPS = liveNets.reduce((s, n) => s + n.tps, 0);
  const avgConsensus = liveNets.length > 0
    ? (liveNets.reduce((s, n) => s + n.consensusHealth, 0) / liveNets.length).toFixed(1)
    : 'N/A';

  return (
    <Box sx={{ width: '100%', p: { xs: 2, md: 3 }, maxWidth: 1280, mx: 'auto' }}>
      <Stack direction={{ xs: 'column', sm: 'row' }} alignItems={{ sm: 'center' }} justifyContent="space-between" mb={3} gap={2}>
        <Box>
          <Typography variant="caption" fontWeight={700} sx={{ color: 'var(--c-primary)', letterSpacing: 0.8 }}>
            FLEET MANAGEMENT
          </Typography>
          <Typography variant="h4" fontWeight={700} sx={{ color: 'var(--c-on-surface)' }}>
            Networks
          </Typography>
        </Box>
        <Button
          variant="contained"
          startIcon={<AddIcon />}
          sx={{ borderRadius: 2, fontWeight: 700, textTransform: 'none', px: 2.5 }}
          onClick={() => {
            const isLocal = window.location.hostname.includes('localhost');
            window.location.href = isLocal ? 'http://studio.localhost:3000' : 'https://studio.cerulea.app';
          }}
        >
          Deploy New Network
        </Button>
      </Stack>

      {loading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
          <CircularProgress />
        </Box>
      ) : networks.length === 0 ? (
        <Paper variant="outlined" sx={{ borderRadius: 3, py: 10, textAlign: 'center', borderStyle: 'dashed' }}>
          <NetworkCheckIcon sx={{ fontSize: 48, color: 'text.disabled', mb: 1 }} />
          <Typography variant="body1" color="text.secondary" gutterBottom>No deployed networks yet.</Typography>
          <Button
            variant="contained"
            startIcon={<AddIcon />}
            sx={{ mt: 1, borderRadius: 999 }}
            onClick={() => {
              const isLocal = window.location.hostname.includes('localhost');
              window.location.href = isLocal ? 'http://studio.localhost:3000' : 'https://studio.cerulea.app';
            }}
          >
            Deploy Your First Network
          </Button>
        </Paper>
      ) : (
        <>
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: 'repeat(2, 1fr)', md: 'repeat(4, 1fr)' },
              gap: 2,
              mb: 3,
            }}
          >
            {[
              { label: 'Live Networks', value: liveNets.length, color: '#0C4300' },
              { label: 'Total Networks', value: networks.length, color: 'var(--c-on-surface)' },
              { label: 'Combined Rate', value: `${totalTPS} tx/s`, color: 'var(--c-on-surface)' },
              { label: 'Consensus Health', value: avgConsensus === 'N/A' ? 'N/A' : `${avgConsensus}%`, color: '#0C4300' },
            ].map((m) => (
              <Paper
                key={m.label}
                variant="outlined"
                sx={{
                  p: 2,
                  borderRadius: 2.5,
                  bgcolor: 'var(--c-surface-lowest)',
                  borderColor: 'var(--c-outline-variant)',
                }}
              >
                <Typography variant="caption" fontWeight={600} sx={{ color: 'var(--c-on-surface-variant)', display: 'block', mb: 0.5 }}>
                  {m.label}
                </Typography>
                <Typography variant="h5" fontWeight={700} sx={{ color: m.color, fontVariantNumeric: 'tabular-nums' }}>
                  {m.value}
                </Typography>
              </Paper>
            ))}
          </Box>

          <Paper variant="outlined" sx={{ borderRadius: 2.5, overflow: 'hidden', bgcolor: 'var(--c-surface-lowest)', borderColor: 'var(--c-outline-variant)' }}>
            <TableContainer>
              <Table>
                <TableHead sx={{ bgcolor: 'var(--c-surface-low)' }}>
                  <TableRow>
                    {['Network', 'Type', 'Status', 'Block Height', 'TPS', 'Consensus', 'Last Block', 'Region', ''].map((h) => (
                      <TableCell key={h} sx={{ fontWeight: 700, color: 'text.secondary', fontSize: '0.75rem', letterSpacing: 0.5 }}>
                        {h.toUpperCase()}
                      </TableCell>
                    ))}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {networks.map((net) => (
                    <TableRow key={net.id} sx={{ '&:hover': { bgcolor: alpha(theme.palette.action.hover, 0.5) } }}>
                      <TableCell>
                        <Typography variant="body2" fontWeight={700}>{net.name}</Typography>
                        <Typography variant="caption" color="text.secondary">{net.id}</Typography>
                      </TableCell>
                      <TableCell>
                        <Chip label={net.type} size="small" variant="outlined" sx={{ fontWeight: 700, fontSize: '0.7rem', borderColor: alpha(theme.palette.primary.main, 0.4), color: 'primary.main' }} />
                      </TableCell>
                      <TableCell>
                        <Chip label={net.status} size="small" color={STATUS_COLOR[net.status]} variant="filled" sx={{ fontWeight: 700, fontSize: '0.7rem', textTransform: 'capitalize' }} />
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2" fontWeight={600}>
                          {net.blockHeight > 0 ? net.blockHeight.toLocaleString() : 'N/A'}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2" fontWeight={600}>
                          {net.tps > 0 ? `${net.tps} tx/s` : 'N/A'}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2" color={net.consensusHealth >= 99 ? 'success.main' : net.consensusHealth >= 90 ? 'warning.main' : 'error.main'} fontWeight={600}>
                          {net.consensusHealth > 0 ? `${net.consensusHealth.toFixed(1)}%` : 'N/A'}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2" color="text.secondary">{net.lastBlock}</Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2" color="text.secondary">{net.region}</Typography>
                      </TableCell>
                      <TableCell align="right">
                        <Button size="small" variant="outlined" sx={{ borderRadius: 999, fontSize: '0.7rem' }} disabled={net.status !== 'live'}>
                          View
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </Paper>
        </>
      )}
    </Box>
  );
}
