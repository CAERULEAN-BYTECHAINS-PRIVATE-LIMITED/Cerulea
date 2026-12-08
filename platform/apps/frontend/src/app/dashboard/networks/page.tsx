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
    <Box sx={{ p: 4, maxWidth: 1200 }}>
      <Stack direction="row" alignItems="flex-start" justifyContent="space-between" mb={4}>
        <Box>
          <Typography variant="overline" fontWeight={800} color="primary.main" sx={{ letterSpacing: 1 }}>
            FLEET MANAGEMENT
          </Typography>
          <Typography variant="h4" fontWeight={900} gutterBottom>Networks</Typography>
          <Typography variant="body1" color="text.secondary">
            Monitor deployed blockchain networks and their real-time telemetry.
          </Typography>
        </Box>
        <Button
          variant="contained"
          startIcon={<AddIcon />}
          sx={{ borderRadius: 999, fontWeight: 700 }}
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
          <Grid container spacing={2.5} mb={4}>
            <Grid xs={12} sm={6} md={3}>
              <MetricCard label="Live Networks" value={liveNets.length} icon={<NetworkCheckIcon sx={{ fontSize: 32 }} />} color={theme.palette.success.main} />
            </Grid>
            <Grid xs={12} sm={6} md={3}>
              <MetricCard label="Total Networks" value={networks.length} icon={<HubIcon sx={{ fontSize: 32 }} />} color={theme.palette.primary.main} />
            </Grid>
            <Grid xs={12} sm={6} md={3}>
              <MetricCard label="Combined TPS" value={totalTPS} unit="tx/s" icon={<SpeedIcon sx={{ fontSize: 32 }} />} color={theme.palette.warning.main} />
            </Grid>
            <Grid xs={12} sm={6} md={3}>
              <MetricCard label="Consensus Health" value={avgConsensus} unit="%" icon={<MemoryIcon sx={{ fontSize: 32 }} />} color={theme.palette.secondary.main} />
            </Grid>
          </Grid>

          <Paper variant="outlined" sx={{ borderRadius: 3, overflow: 'hidden' }}>
            <Box sx={{ px: 3, py: 2, borderBottom: `1px solid ${theme.palette.divider}` }}>
              <Typography variant="h6" fontWeight={800}>Deployed Networks</Typography>
            </Box>
            <TableContainer>
              <Table>
                <TableHead>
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
