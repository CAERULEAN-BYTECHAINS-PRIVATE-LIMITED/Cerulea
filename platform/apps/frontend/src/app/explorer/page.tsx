'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Container,
  Divider,
  FormControl,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';
import RefreshIcon from '@mui/icons-material/Refresh';
import VerifiedUserIcon from '@mui/icons-material/VerifiedUser';
import { fetchNodeRpc } from '@/lib/node-rpc-client';

type BlockDetail = {
  number: number;
  hash: string;
  parentHash: string;
  stateRoot: string;
  extrinsicsRoot: string;
  author?: string | null;
  slot?: number | null;
  slotRank?: number | null;
  sealedAt?: number | null;
  transactionCount: number;
  commitWeight: number;
  finalised: boolean;
  domainRoots?: string[];
  combinedDomainRoot?: string | null;
};

export default function ExplorerPage() {
  const [tab, setTab] = useState<'blocks' | 'tx' | 'proof'>('blocks');
  const [targetRpc, setTargetRpc] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const paramRpc = new URLSearchParams(window.location.search).get('rpc');
      if (paramRpc) return paramRpc;
      try {
        return localStorage.getItem('cerulea.dashboardRpcUrl') || '';
      } catch {}
    }
    return '';
  });
  const [rpcOptions, setRpcOptions] = useState<Array<{ label: string; rpcUrl: string }>>([]);
  const [blocks, setBlocks] = useState<BlockDetail[]>([]);
  const [selectedBlock, setSelectedBlock] = useState<BlockDetail | null>(null);
  const [nodeOnline, setNodeOnline] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(false);

  const [txHash, setTxHash] = useState('');
  const [txResult, setTxResult] = useState<any>(null);
  const [txError, setTxError] = useState<string | null>(null);

  const [collection, setCollection] = useState('');
  const [recordKey, setRecordKey] = useState('');
  const [deploymentId, setDeploymentId] = useState('');
  const [recordResult, setRecordResult] = useState<any>(null);

  const [proofHex, setProofHex] = useState('');
  const [rootHex, setRootHex] = useState('');
  const [proofValid, setProofValid] = useState<boolean | null>(null);
  const [proofError, setProofError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/projects')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        const list = Array.isArray(data?.projects) ? data.projects : [];
        const opts: Array<{ label: string; rpcUrl: string }> = [];
        for (const p of list) {
          try {
            const bp = typeof p.blueprint === 'string' ? JSON.parse(p.blueprint) : p.blueprint;
            if (bp?.rpcUrl) {
              opts.push({ label: `${p.name} (${bp.rpcUrl})`, rpcUrl: String(bp.rpcUrl) });
            }
          } catch {}
        }
        setRpcOptions(opts);
      })
      .catch(() => {});
  }, []);

  const loadBlocks = useCallback(async () => {
    setLoading(true);
    try {
      const rpc = targetRpc || undefined;
      const res = await fetchNodeRpc<BlockDetail[]>('cerulea_getRecentBlocks', [20, null], rpc);
      setNodeOnline(res.ok && Array.isArray(res.result) ? true : Boolean(res.nodeOnline));
      if (res.ok && Array.isArray(res.result)) {
        setBlocks(res.result);
        setSelectedBlock(res.result[0] ?? null);
      } else {
        setBlocks([]);
        setSelectedBlock(null);
      }
    } finally {
      setLoading(false);
    }
  }, [targetRpc]);

  useEffect(() => {
    loadBlocks();
  }, [loadBlocks]);

  const handleSearchTx = async () => {
    setTxError(null);
    setTxResult(null);
    if (!txHash.trim()) return;
    const res = await fetchNodeRpc<any>('cerulea_getTransaction', [txHash.trim()], targetRpc || undefined);
    if (res.ok && res.result) {
      setTxResult(res.result);
    } else {
      setTxError(res.error || 'Transaction not found on live node.');
    }
  };

  const handleLookupRecord = async () => {
    setProofError(null);
    setRecordResult(null);
    if (!collection.trim() || !recordKey.trim()) return;
    const dep = deploymentId.trim() ? deploymentId.trim() : null;
    const rpc = targetRpc || undefined;
    const [recRes, rootRes] = await Promise.all([
      fetchNodeRpc<any>('cerulea_getRecord', [collection.trim(), recordKey.trim(), dep], rpc),
      fetchNodeRpc<string>('cerulea_getCollectionRoot', [collection.trim(), dep], rpc),
    ]);
    if (recRes.ok) {
      setRecordResult(recRes.result);
    } else {
      setProofError(recRes.error || 'Failed to load record.');
    }
    if (rootRes.ok && typeof rootRes.result === 'string') {
      setRootHex(rootRes.result);
    }
  };

  const handleVerifyProof = async () => {
    setProofError(null);
    setProofValid(null);
    if (!proofHex.trim() || !rootHex.trim()) {
      setProofError('Provide both proof hex and 32-byte collection root hex.');
      return;
    }
    const res = await fetchNodeRpc<boolean>('cerulea_verifyRecordProof', [proofHex.trim(), rootHex.trim()], targetRpc || undefined);
    if (res.ok && typeof res.result === 'boolean') {
      setProofValid(res.result);
    } else {
      setProofError(res.error || 'Proof verification failed.');
    }
  };

  return (
    <Container maxWidth="lg" sx={{ py: 5 }}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" mb={3}>
        <Box>
          <Stack direction="row" alignItems="center" spacing={1.5}>
            <Typography variant="h4" fontWeight={900}>
              Cerulea Block Explorer
            </Typography>
            <Chip
              label={nodeOnline ? 'Live Node Connected' : nodeOnline === false ? 'Node Offline' : 'Connecting...'}
              color={nodeOnline ? 'success' : 'default'}
              size="small"
              variant="outlined"
            />
          </Stack>
          <Typography variant="body2" color="text.secondary" mt={0.5}>
            Inspect live blocks, transactions, on-chain collection records, and Merkle inclusion proofs.
          </Typography>
        </Box>
        <Stack direction="row" spacing={1.5} alignItems="center">
          <FormControl size="small" sx={{ minWidth: 260 }}>
            <InputLabel>Target Chain / RPC</InputLabel>
            <Select
              label="Target Chain / RPC"
              value={targetRpc}
              onChange={(e) => setTargetRpc(String(e.target.value))}
            >
              <MenuItem value="">Default Node (127.0.0.1:9944)</MenuItem>
              {rpcOptions.map((o) => (
                <MenuItem key={o.rpcUrl} value={o.rpcUrl}>{o.label}</MenuItem>
              ))}
            </Select>
          </FormControl>
          <Button variant="outlined" startIcon={<RefreshIcon />} onClick={loadBlocks} disabled={loading} sx={{ borderRadius: 999 }}>
            Refresh
          </Button>
        </Stack>
      </Stack>

      <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 3, borderBottom: 1, borderColor: 'divider' }}>
        <Tab value="blocks" label={`Recent Blocks (${blocks.length})`} />
        <Tab value="tx" label="Transaction Lookup" />
        <Tab value="proof" label="Record & Proof Verifier" />
      </Tabs>

      {tab === 'blocks' && (
        <Stack spacing={3}>
          <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 3 }}>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell><b>Block</b></TableCell>
                  <TableCell><b>Hash</b></TableCell>
                  <TableCell><b>Author</b></TableCell>
                  <TableCell><b>Txs</b></TableCell>
                  <TableCell><b>Finality</b></TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {blocks.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} align="center" sx={{ py: 4 }}>
                      <Typography variant="body2" color="text.secondary">
                        {nodeOnline === false ? 'cerulea-node is offline.' : 'No recent blocks returned.'}
                      </Typography>
                    </TableCell>
                  </TableRow>
                ) : (
                  blocks.map((b) => (
                    <TableRow
                      key={b.number}
                      hover
                      selected={selectedBlock?.number === b.number}
                      onClick={() => setSelectedBlock(b)}
                      sx={{ cursor: 'pointer' }}
                    >
                      <TableCell sx={{ fontFamily: 'monospace', fontWeight: 700 }}>#{b.number}</TableCell>
                      <TableCell sx={{ fontFamily: 'monospace', fontSize: '0.75rem' }}>{b.hash.slice(0, 18)}…</TableCell>
                      <TableCell sx={{ fontFamily: 'monospace', fontSize: '0.75rem' }}>{b.author ? `${b.author.slice(0, 14)}…` : 'system'}</TableCell>
                      <TableCell>{b.transactionCount}</TableCell>
                      <TableCell>
                        <Chip label={b.finalised ? 'Finalised' : 'Pending'} color={b.finalised ? 'success' : 'warning'} size="small" variant="outlined" />
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </TableContainer>

          {selectedBlock && (
            <Paper variant="outlined" sx={{ p: 3, borderRadius: 3 }}>
              <Typography variant="h6" fontWeight={800} gutterBottom>
                Block #{selectedBlock.number} Details
              </Typography>
              <Divider sx={{ mb: 2 }} />
              <Stack spacing={1} sx={{ fontFamily: 'monospace', fontSize: '0.8rem' }}>
                <Typography variant="caption"><b>Hash:</b> {selectedBlock.hash}</Typography>
                <Typography variant="caption"><b>Parent Hash:</b> {selectedBlock.parentHash}</Typography>
                <Typography variant="caption"><b>State Root:</b> {selectedBlock.stateRoot}</Typography>
                <Typography variant="caption"><b>Extrinsics Root:</b> {selectedBlock.extrinsicsRoot}</Typography>
                <Typography variant="caption"><b>Combined Domain Root:</b> {selectedBlock.combinedDomainRoot || '—'}</Typography>
                <Typography variant="caption"><b>Commit Weight:</b> {selectedBlock.commitWeight}</Typography>
              </Stack>
            </Paper>
          )}
        </Stack>
      )}

      {tab === 'tx' && (
        <Paper variant="outlined" sx={{ p: 3, borderRadius: 3 }}>
          <Stack direction="row" spacing={2} mb={3}>
            <TextField
              fullWidth
              size="small"
              label="Transaction Hash (0x...)"
              value={txHash}
              onChange={(e) => setTxHash(e.target.value)}
            />
            <Button variant="contained" startIcon={<SearchIcon />} onClick={handleSearchTx}>
              Lookup
            </Button>
          </Stack>
          {txError && <Alert severity="warning" sx={{ mb: 2 }}>{txError}</Alert>}
          {txResult && (
            <Paper variant="outlined" sx={{ p: 2, bgcolor: 'background.default', borderRadius: 2 }}>
              <pre style={{ margin: 0, fontSize: '0.78rem', overflowX: 'auto' }}>
                {JSON.stringify(txResult, null, 2)}
              </pre>
            </Paper>
          )}
        </Paper>
      )}

      {tab === 'proof' && (
        <Stack spacing={3}>
          <Paper variant="outlined" sx={{ p: 3, borderRadius: 3 }}>
            <Typography variant="subtitle1" fontWeight={800} mb={2}>
              1. Lookup Collection Record &amp; Root
            </Typography>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} mb={2}>
              <TextField size="small" label="Collection" value={collection} onChange={(e) => setCollection(e.target.value)} fullWidth />
              <TextField size="small" label="Record Key" value={recordKey} onChange={(e) => setRecordKey(e.target.value)} fullWidth />
              <TextField size="small" label="Deployment ID (optional)" value={deploymentId} onChange={(e) => setDeploymentId(e.target.value)} fullWidth />
              <Button variant="outlined" onClick={handleLookupRecord} sx={{ whiteSpace: 'nowrap' }}>
                Fetch Record
              </Button>
            </Stack>
            {recordResult !== null && (
              <Paper variant="outlined" sx={{ p: 2, bgcolor: 'background.default', borderRadius: 2 }}>
                <pre style={{ margin: 0, fontSize: '0.78rem', overflowX: 'auto' }}>
                  {JSON.stringify(recordResult, null, 2)}
                </pre>
              </Paper>
            )}
          </Paper>

          <Paper variant="outlined" sx={{ p: 3, borderRadius: 3 }}>
            <Typography variant="subtitle1" fontWeight={800} mb={2}>
              2. Verify Merkle Inclusion Proof
            </Typography>
            <Stack spacing={2}>
              <TextField
                size="small"
                label="Encoded Proof (0x...)"
                value={proofHex}
                onChange={(e) => setProofHex(e.target.value)}
                fullWidth
              />
              <TextField
                size="small"
                label="32-Byte Collection Root (0x...)"
                value={rootHex}
                onChange={(e) => setRootHex(e.target.value)}
                fullWidth
              />
              <Button variant="contained" startIcon={<VerifiedUserIcon />} onClick={handleVerifyProof} sx={{ alignSelf: 'flex-start' }}>
                Verify Proof
              </Button>
              {proofError && <Alert severity="error">{proofError}</Alert>}
              {proofValid !== null && (
                <Alert severity={proofValid ? 'success' : 'error'}>
                  {proofValid ? 'Proof Verified: Record belongs to the committed collection root.' : 'Proof Invalid: Verification failed.'}
                </Alert>
              )}
            </Stack>
          </Paper>
        </Stack>
      )}
    </Container>
  );
}
