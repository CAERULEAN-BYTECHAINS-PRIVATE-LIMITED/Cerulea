'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Box,
  Typography,
  Paper,
  Stack,
  Chip,
  Button,
  TextField,
  InputAdornment,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  CircularProgress,
  Alert,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
} from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import HistoryIcon from '@mui/icons-material/History';
import RefreshIcon from '@mui/icons-material/Refresh';
import SearchIcon from '@mui/icons-material/Search';
import { fetchNodeRpc } from '@/lib/node-rpc-client';
import { useDashboardProject } from '@/context/DashboardProjectContext';

type TxDetail = {
  hash: string;
  blockNumber?: number;
  block_number?: number;
  blockHash?: string;
  block_hash?: string;
  index: number;
  actor?: string | null;
  action: string;
  class: string;
  domain: string[];
  status: string;
  raw?: string;
};

export default function HistoryPage() {
  const theme = useTheme();
  const { selectedProjectId, selectedProject } = useDashboardProject();
  const [txs, setTxs] = useState<TxDetail[]>([]);
  const [loading, setLoading] = useState(true);
  const [nodeOnline, setNodeOnline] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [selectedTx, setSelectedTx] = useState<TxDetail | null>(null);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setError(null);
    const all: TxDetail[] = [];
    let beforeBlock: number | null = null;
    for (let page = 0; page < 4; page++) {
      const res: { ok: boolean; nodeOnline?: boolean; result?: TxDetail[]; error?: string } =
        await fetchNodeRpc<TxDetail[]>('cerulea_getRecentTransactions', [256, beforeBlock]);
      if (!res.ok || !Array.isArray(res.result)) {
        if (page === 0) {
          setNodeOnline(Boolean(res.nodeOnline));
          setError(res.error || 'Could not load transaction history from cerulea-node.');
        }
        break;
      }
      setNodeOnline(true);
      all.push(...res.result);
      if (res.result.length < 256) break;
      const last: TxDetail | undefined = res.result[res.result.length - 1];
      const lastBlock: number | undefined = last?.blockNumber ?? last?.block_number;
      if (typeof lastBlock !== 'number' || lastBlock <= 0) break;
      beforeBlock = lastBlock - 1;
    }
    setTxs(all);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const handleLookupHash = async () => {
    const q = search.trim();
    if (!q.startsWith('0x') || q.length < 66) return;
    const res = await fetchNodeRpc<TxDetail>('cerulea_getTransaction', [q]);
    if (res.ok && res.result) {
      setSelectedTx(res.result);
    }
  };

  const projectCollections: string[] = (() => {
    if (selectedProjectId === 'all' || !selectedProject?.blueprint) return [];
    try {
      const bp =
        typeof selectedProject.blueprint === 'string'
          ? JSON.parse(selectedProject.blueprint)
          : selectedProject.blueprint;
      return Array.isArray(bp?.collections) ? bp.collections.map((c: any) => String(c).toLowerCase()) : [];
    } catch {
      return [];
    }
  })();

  const filtered = txs.filter((t) => {
    if (selectedProjectId !== 'all') {
      if (projectCollections.length === 0) return false;
      const matchesProject =
        (t.domain || []).some((d) => projectCollections.includes(d.toLowerCase())) ||
        projectCollections.some((c) => t.action.toLowerCase().includes(c));
      if (!matchesProject) return false;
    }
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      t.hash.toLowerCase().includes(q) ||
      t.action.toLowerCase().includes(q) ||
      (t.actor || '').toLowerCase().includes(q) ||
      String(t.blockNumber ?? t.block_number ?? '').includes(q) ||
      (t.domain || []).some((d) => d.toLowerCase().includes(q))
    );
  });

  return (
    <Box sx={{ p: 4, maxWidth: 1300 }}>
      <Stack direction="row" alignItems="flex-start" justifyContent="space-between" mb={3} gap={2}>
        <Box>
          <Stack direction="row" alignItems="center" spacing={1.5} mb={0.5}>
            <Typography variant="h4" fontWeight={900}>
              Transaction History
            </Typography>
            <Chip
              label={nodeOnline ? `Live Node (${txs.length})` : 'Node Offline'}
              color={nodeOnline ? 'success' : 'warning'}
              size="small"
              variant="outlined"
              sx={{ fontWeight: 700 }}
            />
          </Stack>
          <Typography variant="body1" color="text.secondary">
            Live on-chain calls and extrinsic details fetched directly from cerulea-node.
          </Typography>
        </Box>
        <Button
          variant="outlined"
          startIcon={<RefreshIcon />}
          onClick={loadHistory}
          disabled={loading}
          sx={{ borderRadius: 999, fontWeight: 700 }}
        >
          Refresh
        </Button>
      </Stack>

      <Paper variant="outlined" sx={{ p: 2, borderRadius: 3, mb: 3 }}>
        <Stack direction="row" spacing={1.5} alignItems="center">
          <TextField
            fullWidth
            size="small"
            placeholder="Filter by tx hash (0x...), action, actor, block #, or collection..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleLookupHash();
            }}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon sx={{ fontSize: 18, color: 'text.disabled' }} />
                </InputAdornment>
              ),
            }}
          />
          {search.trim().startsWith('0x') && search.trim().length >= 66 && (
            <Button variant="contained" size="small" onClick={handleLookupHash} sx={{ borderRadius: 999, px: 2.5, flexShrink: 0 }}>
              Lookup Hash
            </Button>
          )}
        </Stack>
      </Paper>

      {error && (
        <Alert severity="warning" sx={{ mb: 3 }}>
          {error}
        </Alert>
      )}

      {loading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
          <CircularProgress />
        </Box>
      ) : filtered.length === 0 ? (
        <Paper variant="outlined" sx={{ borderRadius: 3, py: 8, textAlign: 'center', borderStyle: 'dashed' }}>
          <HistoryIcon sx={{ fontSize: 48, color: 'text.disabled', mb: 1 }} />
          <Typography variant="body1" color="text.secondary">
            No transactions found on-chain yet.
          </Typography>
        </Paper>
      ) : (
        <Paper variant="outlined" sx={{ borderRadius: 3, overflow: 'hidden' }}>
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow sx={{ bgcolor: alpha(theme.palette.primary.main, 0.03) }}>
                  <TableCell sx={{ fontWeight: 800 }}>TX HASH</TableCell>
                  <TableCell sx={{ fontWeight: 800 }}>BLOCK</TableCell>
                  <TableCell sx={{ fontWeight: 800 }}>ACTION / CALL</TableCell>
                  <TableCell sx={{ fontWeight: 800 }}>COLLECTIONS</TableCell>
                  <TableCell sx={{ fontWeight: 800 }}>ACTOR</TableCell>
                  <TableCell sx={{ fontWeight: 800 }}>STATUS</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 800 }}>DETAILS</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {filtered.map((tx) => (
                  <TableRow
                    key={`${tx.hash}-${tx.blockNumber ?? tx.block_number ?? 0}-${tx.index}`}
                    hover
                    sx={{ cursor: 'pointer' }}
                    onClick={() => setSelectedTx(tx)}
                  >
                    <TableCell>
                      <Typography variant="caption" fontFamily="monospace" fontWeight={700}>
                        {tx.hash.slice(0, 14)}…{tx.hash.slice(-6)}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Chip label={`#${tx.blockNumber ?? tx.block_number ?? 0} · idx ${tx.index}`} size="small" variant="outlined" sx={{ fontFamily: 'monospace', fontSize: '0.7rem' }} />
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2" fontWeight={700} fontFamily="monospace">
                        {tx.action}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {tx.class}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Stack direction="row" spacing={0.5} flexWrap="wrap" gap={0.5}>
                        {tx.domain?.length ? (
                          tx.domain.map((d) => (
                            <Chip key={d} label={d} size="small" sx={{ height: 20, fontSize: '0.68rem' }} />
                          ))
                        ) : (
                          <Typography variant="caption" color="text.disabled">—</Typography>
                        )}
                      </Stack>
                    </TableCell>
                    <TableCell>
                      <Typography variant="caption" fontFamily="monospace" color="text.secondary">
                        {tx.actor ? `${tx.actor.slice(0, 10)}…${tx.actor.slice(-6)}` : 'Inherent'}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Chip
                        label={tx.status}
                        size="small"
                        color={tx.status === 'finalised' ? 'success' : 'primary'}
                        variant="outlined"
                        sx={{ fontWeight: 700, fontSize: '0.68rem' }}
                      />
                    </TableCell>
                    <TableCell align="right">
                      <Button size="small" variant="text" onClick={(e) => { e.stopPropagation(); setSelectedTx(tx); }}>
                        Inspect
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </Paper>
      )}

      <Dialog open={Boolean(selectedTx)} onClose={() => setSelectedTx(null)} maxWidth="md" fullWidth>
        <DialogTitle fontWeight={800}>Transaction Details</DialogTitle>
        <DialogContent dividers>
          {selectedTx && (
            <Stack spacing={1.5}>
              <Box>
                <Typography variant="caption" color="text.secondary" fontWeight={700}>TX HASH</Typography>
                <Typography variant="body2" fontFamily="monospace" sx={{ wordBreak: 'break-all' }}>{selectedTx.hash}</Typography>
              </Box>
              <Box>
                <Typography variant="caption" color="text.secondary" fontWeight={700}>BLOCK</Typography>
                <Typography variant="body2" fontFamily="monospace" sx={{ wordBreak: 'break-all' }}>
                  #{selectedTx.blockNumber ?? selectedTx.block_number ?? 0} (index {selectedTx.index}) — {selectedTx.blockHash ?? selectedTx.block_hash ?? ''}
                </Typography>
              </Box>
              <Box>
                <Typography variant="caption" color="text.secondary" fontWeight={700}>ACTION / CLASS / STATUS</Typography>
                <Typography variant="body2" fontFamily="monospace">
                  {selectedTx.action} · {selectedTx.class} · {selectedTx.status}
                </Typography>
              </Box>
              <Box>
                <Typography variant="caption" color="text.secondary" fontWeight={700}>ACTOR</Typography>
                <Typography variant="body2" fontFamily="monospace" sx={{ wordBreak: 'break-all' }}>
                  {selectedTx.actor || 'System / Inherent'}
                </Typography>
              </Box>
              {selectedTx.domain?.length > 0 && (
                <Box>
                  <Typography variant="caption" color="text.secondary" fontWeight={700}>COLLECTIONS TOUCHED</Typography>
                  <Stack direction="row" spacing={0.5} mt={0.5} flexWrap="wrap" gap={0.5}>
                    {selectedTx.domain.map((d) => (
                      <Chip key={d} label={d} size="small" />
                    ))}
                  </Stack>
                </Box>
              )}
              {selectedTx.raw && (
                <Box>
                  <Typography variant="caption" color="text.secondary" fontWeight={700}>RAW EXTRINSIC</Typography>
                  <Paper variant="outlined" sx={{ p: 1.5, mt: 0.5, bgcolor: 'action.hover', maxHeight: 160, overflow: 'auto' }}>
                    <Typography variant="caption" fontFamily="monospace" sx={{ wordBreak: 'break-all' }}>
                      {selectedTx.raw}
                    </Typography>
                  </Paper>
                </Box>
              )}
            </Stack>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setSelectedTx(null)}>Close</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
