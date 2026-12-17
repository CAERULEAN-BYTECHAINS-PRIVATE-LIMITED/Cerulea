'use client';

import { useEffect, useState } from 'react';
import {
  Box, Typography, Paper, Stack, Chip, Button,
  Table, TableBody, TableCell, TableContainer, TableHead, TableRow,
  Tooltip, LinearProgress, CircularProgress,
} from '@mui/material';
import Grid from '@mui/material/GridLegacy';
import { alpha, useTheme } from '@mui/material/styles';
import { useSession } from 'next-auth/react';
import AddIcon from '@mui/icons-material/Add';
import VpnKeyIcon from '@mui/icons-material/VpnKey';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import ErrorIcon from '@mui/icons-material/Error';
import ShieldIcon from '@mui/icons-material/Shield';
import HubIcon from '@mui/icons-material/Hub';
import DeviceHubIcon from '@mui/icons-material/DeviceHub';
import DnsIcon from '@mui/icons-material/Dns';

type Node = {
  id: string;
  role: 'Validator' | 'RPC' | 'Archival';
  status: 'Active' | 'Down' | 'Syncing';
  region: string;
  uptime: number;
  network: string;
  cpuPct: number;
  memPct: number;
  trustScore?: number;
  authoredBlocks?: number;
  missedSlots?: number;
};

type ValidatorDetail = {
  account: string;
  trustScore: number;
  uptimePercent: number;
  active: boolean;
  authoredBlocks: number;
  missedSlots: number;
};

type ConsensusProfile = {
  committee_size: number;
  block_time_millis: number;
  epoch_length: number;
};

type BlockDetail = {
  number: number;
  hash: string;
  author: string | null;
  transactionCount: number;
  finalised: boolean;
};

import { fetchNodeRpc } from '@/lib/node-rpc-client';
import { useDashboardProject } from '@/context/DashboardProjectContext';

const ROLE_COLOR: Record<string, string> = { Validator: 'secondary', RPC: 'primary', Archival: 'info' };
const STATUS_COLORS: Record<string, string> = { Active: 'success.main', Down: 'error.main', Syncing: 'warning.main' };

function FaultCard({ label, value, sub, color, icon }: {
  label: string; value: string | number; sub?: string; color: string; icon: React.ReactNode;
}) {
  const theme = useTheme();
  return (
    <Paper variant="outlined" sx={{ p: 2.5, borderRadius: 3, background: alpha(color, 0.05), borderColor: alpha(color, 0.2) }}>
      <Stack direction="row" alignItems="center" justifyContent="space-between">
        <Box>
          <Typography variant="caption" color="text.secondary" fontWeight={700} sx={{ letterSpacing: 0.5 }}>{label.toUpperCase()}</Typography>
          <Typography variant="h4" fontWeight={900} sx={{ color, mt: 0.5 }}>{value}</Typography>
          {sub && <Typography variant="caption" color="text.secondary">{sub}</Typography>}
        </Box>
        <Box sx={{ color, opacity: 0.6 }}>{icon}</Box>
      </Stack>
    </Paper>
  );
}

export default function NodesPage() {
  const theme = useTheme();
  const { data: session } = useSession();
  const { selectedRpcUrl } = useDashboardProject();
  const [nodes, setNodes] = useState<Node[]>([]);
  const [loading, setLoading] = useState(true);
  const [nodeOnline, setNodeOnline] = useState(false);
  const [chainName, setChainName] = useState<string | null>(null);
  const [peers, setPeers] = useState<number | null>(null);
  const [profile, setProfile] = useState<ConsensusProfile | null>(null);
  const [recentBlocks, setRecentBlocks] = useState<BlockDetail[]>([]);

  useEffect(() => {
    if (!session) return;
    (async () => {
      try {
        const rpc = selectedRpcUrl ?? undefined;
        const [healthRes, chainRes, validatorsRes, profileRes, blocksRes] = await Promise.all([
          fetchNodeRpc<{ peers: number; isSyncing: boolean }>('system_health', [], rpc),
          fetchNodeRpc<string>('system_chain', [], rpc),
          fetchNodeRpc<ValidatorDetail[]>('cerulea_getValidatorDetails', [], rpc),
          fetchNodeRpc<ConsensusProfile>('cerulea_getConsensusProfile', [], rpc),
          fetchNodeRpc<BlockDetail[]>('cerulea_getRecentBlocks', [5, null], rpc),
        ]);

        if (healthRes.ok) {
          setNodeOnline(true);
          setPeers(healthRes.result?.peers ?? 0);
          setChainName(chainRes.ok && chainRes.result ? chainRes.result : 'Cerulea Node');
          if (profileRes.ok && profileRes.result) setProfile(profileRes.result);
          if (blocksRes.ok && Array.isArray(blocksRes.result)) {
            setRecentBlocks(blocksRes.result);
          }

          if (validatorsRes.ok && Array.isArray(validatorsRes.result) && validatorsRes.result.length > 0) {
            const liveNodes: Node[] = validatorsRes.result.map((v) => ({
              id: v.account,
              role: 'Validator',
              status: healthRes.result?.isSyncing ? 'Syncing' : v.active ? 'Active' : 'Down',
              region: 'local-rpc',
              uptime: typeof v.uptimePercent === 'number' ? v.uptimePercent : 100,
              network: (chainRes.ok && chainRes.result) || 'Cerulea Node',
              cpuPct: 0,
              memPct: 0,
              trustScore: v.trustScore,
              authoredBlocks: v.authoredBlocks,
              missedSlots: v.missedSlots,
            }));
            setNodes(liveNodes);
          }
        }
      } catch {
        // leave empty if node unreachable
      } finally {
        setLoading(false);
      }
    })();
  }, [session, selectedRpcUrl]);

  const activeNodes = nodes.filter((n) => n.status === 'Active');
  const downNodes = nodes.filter((n) => n.status === 'Down');
  const validators = nodes.filter((n) => n.role === 'Validator');
  const activeValidators = validators.filter((n) => n.status === 'Active');
  const faultTolerance = validators.length ? Math.floor((activeValidators.length / validators.length) * 100) : 0;

  return (
    <Box sx={{ width: '100%', p: { xs: 2, md: 3 }, maxWidth: 1280, mx: 'auto' }}>
      <Stack direction={{ xs: 'column', sm: 'row' }} alignItems={{ sm: 'center' }} justifyContent="space-between" mb={3} gap={2}>
        <Box>
          <Stack direction="row" alignItems="center" spacing={1.5} mb={0.5}>
            <Typography variant="h4" fontWeight={700} sx={{ color: 'var(--c-on-surface)' }}>
              Validator Nodes
            </Typography>
            <Chip
              size="small"
              label={nodeOnline ? `Live: ${chainName || 'Cerulea Node'} (${peers ?? 0} peers)` : 'Node RPC Offline'}
              color={nodeOnline ? 'success' : 'default'}
              variant="outlined"
              sx={{ fontWeight: 700 }}
            />
          </Stack>
          <Typography variant="body2" sx={{ color: 'var(--c-on-surface-variant)' }}>
            Manage your validator, RPC, and archival nodes across all networks.
            {profile ? ` Committee: ${profile.committee_size} seats • Block time: ${profile.block_time_millis}ms • Epoch: ${profile.epoch_length} blocks.` : ''}
          </Typography>
        </Box>
        <Stack direction="row" spacing={1.5}>
          <Tooltip title="Available after deployment" arrow>
            <span>
              <Button variant="contained" startIcon={<AddIcon />} disabled sx={{ borderRadius: 2, fontWeight: 700, textTransform: 'none' }}>
                Provision Node
              </Button>
            </span>
          </Tooltip>
          <Button
            variant="outlined"
            startIcon={<VpnKeyIcon />}
            sx={{ borderRadius: 2, fontWeight: 600, textTransform: 'none', borderColor: 'var(--c-outline-variant)', color: 'var(--c-on-surface)' }}
          >
            Rotate Keys
          </Button>
        </Stack>
      </Stack>

      {loading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}><CircularProgress /></Box>
      ) : nodes.length === 0 ? (
        <Paper variant="outlined" sx={{ borderRadius: 3, py: 10, textAlign: 'center', borderStyle: 'dashed' }}>
          <DnsIcon sx={{ fontSize: 48, color: 'text.disabled', mb: 1 }} />
          <Typography variant="body1" color="text.secondary" gutterBottom>No nodes provisioned yet.</Typography>
          <Typography variant="caption" color="text.secondary">Nodes are automatically provisioned when you deploy a network.</Typography>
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
              { label: 'Total Nodes', value: nodes.length, color: 'var(--c-on-surface)' },
              { label: 'Active', value: activeNodes.length, color: '#0C4300' },
              { label: 'Down / Degraded', value: downNodes.length, color: '#735C00' },
              { label: 'Fault Tolerance', value: `${faultTolerance}% (${activeValidators.length}/${validators.length})`, color: 'var(--c-on-surface)' },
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
                    {['Node ID', 'Network', 'Role', 'Status', 'Region', 'CPU', 'Memory', 'Uptime', 'Actions'].map((h) => (
                      <TableCell key={h} sx={{ fontWeight: 700, color: 'text.secondary', fontSize: '0.75rem', letterSpacing: 0.5 }}>{h.toUpperCase()}</TableCell>
                    ))}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {nodes.map((node) => (
                    <TableRow key={node.id} sx={{ '&:hover': { bgcolor: alpha(theme.palette.action.hover, 0.5) }, ...(node.status === 'Down' && { bgcolor: alpha(theme.palette.error.main, 0.03) }) }}>
                      <TableCell>
                        <Typography variant="body2" fontWeight={700} sx={{ fontFamily: 'monospace' }}>{node.id}</Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2" color="text.secondary">{node.network}</Typography>
                      </TableCell>
                      <TableCell>
                        <Chip label={node.role} size="small" color={ROLE_COLOR[node.role] as any} variant="outlined" sx={{ fontWeight: 700, fontSize: '0.7rem' }} />
                      </TableCell>
                      <TableCell>
                        <Stack direction="row" alignItems="center" spacing={0.75}>
                          <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: STATUS_COLORS[node.status] }} />
                          <Typography variant="body2" fontWeight={600} sx={{ color: STATUS_COLORS[node.status] }}>{node.status}</Typography>
                        </Stack>
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2" color="text.secondary">{node.region}</Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="caption" fontWeight={700} color={node.cpuPct > 80 ? 'error.main' : node.cpuPct > 60 ? 'warning.main' : 'text.secondary'}>
                          {node.status === 'Down' ? 'N/A' : `${node.cpuPct}%`}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="caption" fontWeight={700} color={node.memPct > 85 ? 'error.main' : node.memPct > 70 ? 'warning.main' : 'text.secondary'}>
                          {node.status === 'Down' ? 'N/A' : `${node.memPct}%`}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Box sx={{ minWidth: 90 }}>
                          <Typography variant="caption" fontWeight={700} color={node.uptime >= 99 ? 'success.main' : node.uptime >= 90 ? 'warning.main' : 'error.main'}>
                            {node.uptime.toFixed(2)}%
                          </Typography>
                          <LinearProgress variant="determinate" value={node.uptime} color={node.uptime >= 99 ? 'success' : node.uptime >= 90 ? 'warning' : 'error'} sx={{ mt: 0.5, borderRadius: 999, height: 4 }} />
                        </Box>
                      </TableCell>
                      <TableCell>
                        <Stack direction="row" spacing={1}>
                          <Tooltip title="Available after deployment" arrow>
                            <span><Button size="small" variant="outlined" disabled sx={{ borderRadius: 999, fontSize: '0.7rem' }}>SSH</Button></span>
                          </Tooltip>
                          <Button size="small" variant="outlined" startIcon={<VpnKeyIcon sx={{ fontSize: 12 }} />} sx={{ borderRadius: 999, fontSize: '0.7rem' }}>Rotate</Button>
                        </Stack>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </Paper>

          {recentBlocks.length > 0 && (
            <Paper variant="outlined" sx={{ borderRadius: 3, overflow: 'hidden', mt: 3 }}>
              <Box sx={{ px: 3, py: 2, borderBottom: `1px solid ${theme.palette.divider}` }}>
                <Typography variant="h6" fontWeight={800}>Recent Blocks (Live Node)</Typography>
              </Box>
              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      {['Height', 'Hash', 'Author', 'Tx Count', 'Status'].map((h) => (
                        <TableCell key={h} sx={{ fontWeight: 700, color: 'text.secondary', fontSize: '0.75rem' }}>{h.toUpperCase()}</TableCell>
                      ))}
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {recentBlocks.map((blk) => (
                      <TableRow key={blk.number}>
                        <TableCell><Typography variant="body2" fontWeight={700}>#{blk.number}</Typography></TableCell>
                        <TableCell><Typography variant="caption" sx={{ fontFamily: 'monospace' }}>{blk.hash}</Typography></TableCell>
                        <TableCell><Typography variant="caption" sx={{ fontFamily: 'monospace' }}>{blk.author || 'Genesis'}</Typography></TableCell>
                        <TableCell>{blk.transactionCount}</TableCell>
                        <TableCell>
                          <Chip size="small" label={blk.finalised ? 'Finalised' : 'Included'} color={blk.finalised ? 'success' : 'warning'} variant="outlined" />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            </Paper>
          )}
        </>
      )}
    </Box>
  );
}
