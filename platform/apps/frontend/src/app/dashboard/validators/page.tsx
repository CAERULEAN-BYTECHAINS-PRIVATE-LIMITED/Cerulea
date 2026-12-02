'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Box,
  Button,
  Chip,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import RefreshIcon from '@mui/icons-material/Refresh';
import { fetchNodeRpc } from '@/lib/node-rpc-client';
import { useDashboardProject } from '@/context/DashboardProjectContext';

export default function ValidatorsPage() {
  const { selectedProject, selectedRpcUrl } = useDashboardProject();
  const isPrivateChain = selectedProject?.projectType === 'blockchain';
  const [validators, setValidators] = useState<any[]>([]);
  const [consensus, setConsensus] = useState<any>(null);
  const [nodeOnline, setNodeOnline] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const rpc = selectedRpcUrl ?? undefined;
      const [valRes, consRes] = await Promise.all([
        fetchNodeRpc<any[]>('cerulea_getValidatorDetails', [], rpc),
        fetchNodeRpc<any>('cerulea_getConsensusProfile', [], rpc),
      ]);
      setNodeOnline(valRes.ok || consRes.ok);
      if (valRes.ok && Array.isArray(valRes.result)) setValidators(valRes.result);
      if (consRes.ok && consRes.result) setConsensus(consRes.result);
    } finally {
      setLoading(false);
    }
  }, [selectedRpcUrl]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <Stack spacing={3}>
      <Stack direction="row" justifyContent="space-between" alignItems="center">
        <Box>
          <Stack direction="row" alignItems="center" spacing={1.5}>
            <Typography variant="h4" fontWeight={900}>Validators &amp; Consensus</Typography>
            <Chip
              label={nodeOnline ? 'Live Node' : nodeOnline === false ? 'Node Offline' : 'Connecting...'}
              color={nodeOnline ? 'success' : 'default'}
              size="small"
              variant="outlined"
            />
          </Stack>
          <Typography variant="body2" color="text.secondary">
            Live validator committee details and Deterministic Consensus Framework (DCF) profile from cerulea-node.
          </Typography>
        </Box>
        <Button variant="outlined" startIcon={<RefreshIcon />} onClick={load} disabled={loading} sx={{ borderRadius: 999 }}>
          Refresh
        </Button>
      </Stack>

      {isPrivateChain && (
        <Paper variant="outlined" sx={{ p: 2.5, borderRadius: 3 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1} mb={1.5}>
            <Typography variant="subtitle2" fontWeight={800}>
              Private Chain Trust Score &amp; Admission (SRS §8–9)
            </Typography>
            <Chip label="Governance Admission · Licence Attested" size="small" color="secondary" variant="outlined" />
          </Stack>
          <Stack direction="row" flexWrap="wrap" gap={1}>
            <Chip label="Role Weight: 35%" size="small" variant="outlined" />
            <Chip label="Credential Attestation: 25%" size="small" variant="outlined" />
            <Chip label="Operational Performance: 25%" size="small" variant="outlined" />
            <Chip label="Custody Proof: 15%" size="small" variant="outlined" />
            <Chip label="Public Registrar: Absent" size="small" color="default" variant="outlined" />
          </Stack>
        </Paper>
      )}

      {consensus && (
        <Paper variant="outlined" sx={{ p: 2.5, borderRadius: 3 }}>
          <Typography variant="subtitle2" fontWeight={800} gutterBottom>
            Active DCF Consensus Profile
          </Typography>
          <pre style={{ margin: 0, fontSize: '0.78rem', overflowX: 'auto' }}>
            {JSON.stringify(consensus, null, 2)}
          </pre>
        </Paper>
      )}

      <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 3 }}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell><b>Account</b></TableCell>
              <TableCell><b>Stake / Standing</b></TableCell>
              <TableCell><b>Trust / PoI Score</b></TableCell>
              <TableCell><b>Status</b></TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {validators.length === 0 ? (
              <TableRow>
                <TableCell colSpan={4} align="center" sx={{ py: 4 }}>
                  <Typography variant="body2" color="text.secondary">
                    {nodeOnline === false ? 'cerulea-node is offline.' : 'No validators registered.'}
                  </Typography>
                </TableCell>
              </TableRow>
            ) : (
              validators.map((v, i) => (
                <TableRow key={v.account || i}>
                  <TableCell sx={{ fontFamily: 'monospace', fontSize: '0.78rem' }}>{v.account || JSON.stringify(v)}</TableCell>
                  <TableCell sx={{ fontFamily: 'monospace' }}>{String(v.stake ?? v.standing ?? '—')}</TableCell>
                  <TableCell sx={{ fontFamily: 'monospace' }}>{String(v.trustScore ?? v.poiScore ?? '—')}</TableCell>
                  <TableCell>
                    <Chip label={v.active === false ? 'Standby' : 'Active'} color={v.active === false ? 'default' : 'success'} size="small" variant="outlined" />
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </TableContainer>
    </Stack>
  );
}
