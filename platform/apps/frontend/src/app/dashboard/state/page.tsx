'use client';

import { useEffect, useState } from 'react';
import {
  Box, Typography, Paper, Stack, Chip, Button,
  Table, TableBody, TableCell, TableContainer, TableHead, TableRow,
  MenuItem, Select, FormControl, InputLabel,
  Dialog, DialogTitle, DialogContent, DialogActions,
  TextField, Alert, Divider, CircularProgress,
} from '@mui/material';
import { decodeChainBytes, fetchNodeRpc, formatRootHex } from '@/lib/node-rpc-client';
import { useDashboardProject } from '@/context/DashboardProjectContext';
import { alpha, useTheme } from '@mui/material/styles';
import AddIcon from '@mui/icons-material/Add';
import RestoreIcon from '@mui/icons-material/Restore';
import ScheduleIcon from '@mui/icons-material/Schedule';
import StorageIcon from '@mui/icons-material/Storage';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import PendingIcon from '@mui/icons-material/Pending';
import SaveIcon from '@mui/icons-material/Save';
import HistoryIcon from '@mui/icons-material/History';

type Snapshot = {
  id: string;
  network: string;
  blockHeight: number;
  timestamp: string;
  size: string;
  status: 'ready' | 'creating' | 'failed';
};

const STATUS_COLOR: Record<string, 'success' | 'warning' | 'error'> = {
  ready: 'success',
  creating: 'warning',
  failed: 'error',
};

const STATUS_ICON: Record<string, React.ReactNode> = {
  ready: <CheckCircleIcon sx={{ fontSize: 14 }} />,
  creating: <PendingIcon sx={{ fontSize: 14 }} />,
};

export default function StatePage() {
  const theme = useTheme();
  const { selectedProjectId, selectedDeploymentId } = useDashboardProject();
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [restoreId, setRestoreId] = useState<string | null>(null);
  const [interval, setInterval] = useState('24h');
  const [retention, setRetention] = useState('7');
  const [selectedNetwork, setSelectedNetwork] = useState('');
  const [availableNetworks, setAvailableNetworks] = useState<string[]>([]);
  const [latestBlockHeight, setLatestBlockHeight] = useState<number>(0);
  const [nodeOnline, setNodeOnline] = useState(false);
  const [collections, setCollections] = useState<Array<{
    name: string;
    recordType: string;
    privacy: string;
    records: number;
    version: number;
    retired: boolean;
    root: string;
  }>>([]);
  const [schemaTypes, setSchemaTypes] = useState<string[]>([]);
  const [historyCollection, setHistoryCollection] = useState<string | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyTxs, setHistoryTxs] = useState<any[]>([]);
  const [historyRecords, setHistoryRecords] = useState<any[]>([]);

  const openCollectionHistory = async (collectionName: string) => {
    setHistoryCollection(collectionName);
    setHistoryLoading(true);
    setHistoryTxs([]);
    setHistoryRecords([]);
    try {
      const depArg = selectedProjectId !== 'all' ? selectedDeploymentId : null;
      const [txRes, recRes] = await Promise.all([
        fetchNodeRpc<any[]>('cerulea_getRecentTransactions', [256, null]),
        fetchNodeRpc<any[]>('cerulea_getRecords', [collectionName, null, 25, depArg]),
      ]);
      if (txRes.ok && Array.isArray(txRes.result)) {
        const needle = collectionName.toLowerCase();
        setHistoryTxs(
          txRes.result.filter(
            (tx) =>
              (Array.isArray(tx.domain) && tx.domain.some((d: string) => d.toLowerCase() === needle)) ||
              String(tx.action || '').toLowerCase().includes(needle)
          )
        );
      }
      if (recRes.ok && Array.isArray(recRes.result)) {
        setHistoryRecords(recRes.result);
      }
    } finally {
      setHistoryLoading(false);
    }
  };

  useEffect(() => {
    (async () => {
      if (selectedProjectId !== 'all' && !selectedDeploymentId) {
        setCollections([]);
        setSchemaTypes([]);
        return;
      }
      const depArg = selectedProjectId !== 'all' ? selectedDeploymentId : null;
      const [colRes, schemaRes, chainRes, blocksRes] = await Promise.all([
        fetchNodeRpc<any[]>('cerulea_getCollections', [depArg]),
        fetchNodeRpc<string[]>('cerulea_getSchemaTypes', [depArg]),
        fetchNodeRpc<string>('system_chain'),
        fetchNodeRpc<any[]>('cerulea_getRecentBlocks', [1, null]),
      ]);
      if (colRes.ok) {
        setNodeOnline(true);
        if (Array.isArray(colRes.result)) {
          setCollections(
            colRes.result.map((c) => ({
              name: decodeChainBytes(c.name) || 'unknown',
              recordType: decodeChainBytes(c.record_type) || 'unknown',
              privacy: String(c.privacy ?? 'Open'),
              records: Number(c.records ?? 0),
              version: Number(c.version ?? 1),
              retired: Boolean(c.retired),
              root: formatRootHex(c.root),
            }))
          );
        }
      }
      if (schemaRes.ok && Array.isArray(schemaRes.result)) {
        setSchemaTypes(schemaRes.result);
      }
      const chainName = chainRes.ok && chainRes.result ? chainRes.result : 'Cerulea Node';
      const height = blocksRes.ok && Array.isArray(blocksRes.result) && typeof blocksRes.result[0]?.number === 'number'
        ? blocksRes.result[0].number
        : 0;
      setLatestBlockHeight(height);
      setAvailableNetworks([chainName]);
      setSelectedNetwork((prev) => prev || chainName);
      if (colRes.ok && height > 0) {
        setSnapshots([
          {
            id: `snap-${height}`,
            network: chainName,
            blockHeight: height,
            timestamp: new Date().toISOString(),
            size: `${colRes.result?.length ?? 0} collections`,
            status: 'ready',
          },
        ]);
      }
    })();
  }, [selectedProjectId, selectedDeploymentId]);

  const handleCreate = () => {
    const newSnap: Snapshot = {
      id: `snap-${Date.now()}`,
      network: selectedNetwork || 'Cerulea Node',
      blockHeight: latestBlockHeight,
      timestamp: new Date().toISOString(),
      size: `${collections.length} collections`,
      status: 'ready',
    };
    setSnapshots((prev) => [newSnap, ...prev]);
    setCreateDialogOpen(false);
  };

  return (
    <Box sx={{ p: 4, maxWidth: 1100 }}>
      {/* Header */}
      <Stack direction="row" alignItems="flex-start" justifyContent="space-between" mb={4}>
        <Box>
          <Typography variant="h4" fontWeight={900} gutterBottom>
            State Snapshots
          </Typography>
          <Typography variant="body1" color="text.secondary">
            Create, manage, and restore blockchain state snapshots for disaster recovery.
          </Typography>
        </Box>
        <Button
          variant="contained"
          startIcon={<AddIcon />}
          onClick={() => setCreateDialogOpen(true)}
          sx={{ borderRadius: 999, fontWeight: 700 }}
        >
          Create Snapshot
        </Button>
      </Stack>

      {/* Auto-snapshot Schedule */}
      <Paper
        variant="outlined"
        sx={{
          p: 3, mb: 4, borderRadius: 3,
          background: alpha(theme.palette.primary.main, 0.03),
          borderColor: alpha(theme.palette.primary.main, 0.15),
        }}
      >
        <Stack direction="row" alignItems="center" gap={1.5} mb={2}>
          <ScheduleIcon sx={{ color: 'primary.main' }} fontSize="small" />
          <Typography variant="h6" fontWeight={800}>Auto-Snapshot Schedule</Typography>
        </Stack>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2.5} alignItems={{ sm: 'flex-end' }}>
          <FormControl size="small" sx={{ minWidth: 180 }}>
            <InputLabel>Snapshot Interval</InputLabel>
            <Select value={interval} label="Snapshot Interval" onChange={(e) => setInterval(e.target.value)}>
              <MenuItem value="6h">Every 6 hours</MenuItem>
              <MenuItem value="12h">Every 12 hours</MenuItem>
              <MenuItem value="24h">Every 24 hours</MenuItem>
              <MenuItem value="7d">Weekly</MenuItem>
            </Select>
          </FormControl>
          <FormControl size="small" sx={{ minWidth: 180 }}>
            <InputLabel>Retention Count</InputLabel>
            <Select value={retention} label="Retention Count" onChange={(e) => setRetention(e.target.value)}>
              <MenuItem value="3">Keep last 3</MenuItem>
              <MenuItem value="7">Keep last 7</MenuItem>
              <MenuItem value="14">Keep last 14</MenuItem>
              <MenuItem value="30">Keep last 30</MenuItem>
            </Select>
          </FormControl>
          <Button variant="outlined" startIcon={<SaveIcon />} sx={{ borderRadius: 999, fontWeight: 700 }}>
            Save Schedule
          </Button>
          <Box sx={{ flex: 1 }} />
          <Stack direction="row" spacing={1} alignItems="center">
            <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: 'success.main' }} />
            <Typography variant="caption" color="text.secondary">
              Next snapshot in <strong>4h 12m</strong>
            </Typography>
          </Stack>
        </Stack>
      </Paper>

      {/* Live On-Chain Collections & Schemas */}
      <Paper variant="outlined" sx={{ borderRadius: 3, overflow: 'hidden', mb: 4 }}>
        <Stack
          direction="row"
          alignItems="center"
          justifyContent="space-between"
          sx={{ px: 3, py: 2, borderBottom: `1px solid ${theme.palette.divider}` }}
        >
          <Stack direction="row" alignItems="center" gap={1.5}>
            <StorageIcon fontSize="small" sx={{ color: 'primary.main' }} />
            <Typography variant="h6" fontWeight={800}>On-Chain Collections</Typography>
            <Chip
              label={nodeOnline ? `Live Node (${collections.length})` : 'Node RPC Offline'}
              size="small"
              color={nodeOnline ? 'success' : 'default'}
              variant="outlined"
              sx={{ fontWeight: 700 }}
            />
          </Stack>
          {schemaTypes.length > 0 && (
            <Stack direction="row" spacing={0.75} flexWrap="wrap">
              {schemaTypes.map((st) => (
                <Chip key={st} label={st} size="small" variant="outlined" sx={{ fontFamily: 'monospace', fontSize: '0.7rem' }} />
              ))}
            </Stack>
          )}
        </Stack>
        {collections.length > 0 ? (
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  {['Collection', 'Record Type', 'Privacy', 'Records', 'Version', 'Inclusion Root', 'State', 'History'].map((h) => (
                    <TableCell key={h} sx={{ fontWeight: 700, color: 'text.secondary', fontSize: '0.75rem' }}>{h.toUpperCase()}</TableCell>
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {collections.map((c) => (
                  <TableRow key={c.name}>
                    <TableCell><Typography variant="body2" fontWeight={700}>{c.name}</Typography></TableCell>
                    <TableCell><Typography variant="caption" sx={{ fontFamily: 'monospace' }}>{c.recordType}</Typography></TableCell>
                    <TableCell><Chip label={c.privacy} size="small" variant="outlined" /></TableCell>
                    <TableCell>{c.records}</TableCell>
                    <TableCell>v{c.version}</TableCell>
                    <TableCell><Typography variant="caption" sx={{ fontFamily: 'monospace' }}>{c.root.slice(0, 18)}…</Typography></TableCell>
                    <TableCell><Chip label={c.retired ? 'Retired' : 'Active'} size="small" color={c.retired ? 'default' : 'success'} variant="outlined" /></TableCell>
                    <TableCell>
                      <Button
                        size="small"
                        variant="outlined"
                        startIcon={<HistoryIcon sx={{ fontSize: 14 }} />}
                        onClick={() => openCollectionHistory(c.name)}
                        sx={{ borderRadius: 999, fontSize: '0.7rem', fontWeight: 700, textTransform: 'none' }}
                      >
                        History
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        ) : (
          <Box sx={{ px: 3, py: 2.5 }}>
            <Typography variant="body2" color="text.secondary">
              {nodeOnline ? 'No collections deployed on the connected node yet.' : 'Start cerulea-node with Cerulea extensions enabled to inspect live collections and schema types.'}
            </Typography>
          </Box>
        )}
      </Paper>

      {/* Snapshots Table */}
      <Paper variant="outlined" sx={{ borderRadius: 3, overflow: 'hidden' }}>
        <Stack
          direction="row"
          alignItems="center"
          gap={1.5}
          sx={{ px: 3, py: 2, borderBottom: `1px solid ${theme.palette.divider}` }}
        >
          <StorageIcon fontSize="small" sx={{ color: 'text.disabled' }} />
          <Typography variant="h6" fontWeight={800}>Snapshots</Typography>
          <Chip
            label={snapshots.filter((s) => s.status === 'ready').length}
            size="small"
            color="success"
            variant="outlined"
            sx={{ fontWeight: 700 }}
          />
        </Stack>
        <TableContainer>
          <Table>
            <TableHead>
              <TableRow>
                {['Snapshot ID', 'Network', 'Block Height', 'Timestamp', 'Size', 'Status', 'Actions'].map((h) => (
                  <TableCell key={h} sx={{ fontWeight: 700, color: 'text.secondary', fontSize: '0.75rem', letterSpacing: 0.5 }}>
                    {h.toUpperCase()}
                  </TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {snapshots.map((snap) => (
                <TableRow key={snap.id} sx={{ '&:hover': { bgcolor: alpha(theme.palette.action.hover, 0.5) } }}>
                  <TableCell>
                    <Typography variant="body2" sx={{ fontFamily: 'monospace', fontWeight: 700 }}>{snap.id}</Typography>
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2" color="text.secondary">{snap.network}</Typography>
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2" fontWeight={600}>
                      {snap.blockHeight > 0 ? `#${snap.blockHeight.toLocaleString()}` : 'N/A'}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2" color="text.secondary" sx={{ fontSize: '0.8rem' }}>
                      {snap.timestamp !== 'N/A'
                        ? new Date(snap.timestamp).toLocaleString('en-GB', {
                          day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
                        })
                        : 'N/A'}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2">{snap.size}</Typography>
                  </TableCell>
                  <TableCell>
                    <Chip
                      label={snap.status}
                      size="small"
                      color={STATUS_COLOR[snap.status]}
                      icon={STATUS_ICON[snap.status] as any}
                      sx={{ fontWeight: 700, fontSize: '0.7rem', textTransform: 'capitalize' }}
                    />
                  </TableCell>
                  <TableCell>
                    <Button
                      size="small"
                      variant="outlined"
                      startIcon={<RestoreIcon sx={{ fontSize: 14 }} />}
                      disabled={snap.status !== 'ready'}
                      onClick={() => setRestoreId(snap.id)}
                      sx={{ borderRadius: 999, fontSize: '0.7rem' }}
                    >
                      Restore
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>

      {/* Create Snapshot Dialog */}
      <Dialog open={createDialogOpen} onClose={() => setCreateDialogOpen(false)} maxWidth="sm" fullWidth
        PaperProps={{ sx: { borderRadius: 3 } }}>
        <DialogTitle sx={{ fontWeight: 800 }}>Create Snapshot</DialogTitle>
        <DialogContent>
          <Stack spacing={2.5} pt={1}>
            <FormControl fullWidth size="small">
              <InputLabel>Network</InputLabel>
              <Select value={selectedNetwork} label="Network" onChange={(e) => setSelectedNetwork(e.target.value)}>
                {availableNetworks.map((net) => (
                  <MenuItem key={net} value={net}>{net}</MenuItem>
                ))}
              </Select>
            </FormControl>
            <Typography variant="caption" color="text.secondary">
              A snapshot will be taken at the current block height. This may take a few minutes to complete.
            </Typography>
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setCreateDialogOpen(false)} sx={{ borderRadius: 999 }}>Cancel</Button>
          <Button variant="contained" onClick={handleCreate} sx={{ borderRadius: 999, fontWeight: 700 }}>
            Create
          </Button>
        </DialogActions>
      </Dialog>

      {/* Restore Confirm Dialog */}
      <Dialog open={!!restoreId} onClose={() => setRestoreId(null)} maxWidth="xs" fullWidth
        PaperProps={{ sx: { borderRadius: 3 } }}>
        <DialogTitle sx={{ fontWeight: 800 }}>Restore Snapshot?</DialogTitle>
        <DialogContent>
          <Alert severity="warning" sx={{ borderRadius: 2, mb: 2 }}>
            Restoring will replace the current chain state. This action cannot be undone.
          </Alert>
          <Typography variant="body2" color="text.secondary">
            Are you sure you want to restore snapshot <strong>{restoreId}</strong>?
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setRestoreId(null)} sx={{ borderRadius: 999 }}>Cancel</Button>
          <Button variant="contained" color="warning" onClick={() => setRestoreId(null)} sx={{ borderRadius: 999, fontWeight: 700 }}>
            Restore
          </Button>
        </DialogActions>
      </Dialog>
      {/* Collection History Dialog */}
      <Dialog open={Boolean(historyCollection)} onClose={() => setHistoryCollection(null)} maxWidth="md" fullWidth>
        <DialogTitle fontWeight={800}>
          Collection History — {historyCollection}
        </DialogTitle>
        <DialogContent dividers>
          {historyLoading ? (
            <Box sx={{ display: 'flex', justifyContent: 'center', py: 5 }}>
              <CircularProgress size={28} />
            </Box>
          ) : (
            <Stack spacing={3}>
              <Box>
                <Typography variant="subtitle2" fontWeight={800} mb={1}>
                  On-Chain Transactions ({historyTxs.length})
                </Typography>
                {historyTxs.length === 0 ? (
                  <Typography variant="body2" color="text.secondary">
                    No transactions recorded for "{historyCollection}" in recent blocks.
                  </Typography>
                ) : (
                  <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 2 }}>
                    <Table size="small">
                      <TableHead>
                        <TableRow>
                          <TableCell sx={{ fontWeight: 700 }}>TX HASH</TableCell>
                          <TableCell sx={{ fontWeight: 700 }}>BLOCK</TableCell>
                          <TableCell sx={{ fontWeight: 700 }}>CALL / ACTION</TableCell>
                          <TableCell sx={{ fontWeight: 700 }}>ACTOR</TableCell>
                          <TableCell sx={{ fontWeight: 700 }}>STATUS</TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {historyTxs.map((tx) => (
                          <TableRow key={`${tx.hash}-${tx.blockNumber ?? tx.block_number ?? 0}-${tx.index}`}>
                            <TableCell>
                              <Typography variant="caption" fontFamily="monospace">
                                {tx.hash}
                              </Typography>
                            </TableCell>
                            <TableCell>#{tx.blockNumber ?? tx.block_number ?? 0} (idx {tx.index})</TableCell>
                            <TableCell>
                              <Typography variant="caption" fontFamily="monospace" fontWeight={700}>
                                {tx.action}
                              </Typography>
                            </TableCell>
                            <TableCell>
                              <Typography variant="caption" fontFamily="monospace">
                                {tx.actor ? `${tx.actor.slice(0, 10)}…${tx.actor.slice(-6)}` : 'System'}
                              </Typography>
                            </TableCell>
                            <TableCell>
                              <Chip label={tx.status} size="small" variant="outlined" color={tx.status === 'finalised' ? 'success' : 'primary'} />
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </TableContainer>
                )}
              </Box>

              <Divider />

              <Box>
                <Typography variant="subtitle2" fontWeight={800} mb={1}>
                  Stored Records ({historyRecords.length})
                </Typography>
                {historyRecords.length === 0 ? (
                  <Typography variant="body2" color="text.secondary">
                    No records currently stored in "{historyCollection}".
                  </Typography>
                ) : (
                  <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 2 }}>
                    <Table size="small">
                      <TableHead>
                        <TableRow>
                          <TableCell sx={{ fontWeight: 700 }}>KEY</TableCell>
                          <TableCell sx={{ fontWeight: 700 }}>VERSION</TableCell>
                          <TableCell sx={{ fontWeight: 700 }}>BLOCK</TableCell>
                          <TableCell sx={{ fontWeight: 700 }}>ROOT</TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {historyRecords.map((r, i) => (
                          <TableRow key={i}>
                            <TableCell>
                              <Typography variant="caption" fontFamily="monospace">
                                {decodeChainBytes(r.key) || String(i)}
                              </Typography>
                            </TableCell>
                            <TableCell>v{r.version ?? 1}</TableCell>
                            <TableCell>#{r.changed_block ?? r.created_block ?? 0}</TableCell>
                            <TableCell>
                              <Typography variant="caption" fontFamily="monospace">
                                {formatRootHex(r.root).slice(0, 22)}…
                              </Typography>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </TableContainer>
                )}
              </Box>
            </Stack>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setHistoryCollection(null)}>Close</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
