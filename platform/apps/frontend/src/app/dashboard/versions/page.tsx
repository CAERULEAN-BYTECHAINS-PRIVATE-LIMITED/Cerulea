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

export default function VersionsPage() {
  const { selectedProject, selectedDeploymentId } = useDashboardProject();
  const [versions, setVersions] = useState<any[]>([]);
  const [rollbacks, setRollbacks] = useState<any[]>([]);
  const [nodeOnline, setNodeOnline] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const deploymentId = selectedDeploymentId || null;
      const [verRes, rbRes] = await Promise.all([
        fetchNodeRpc<any[]>('cerulea_getVersions', [deploymentId]),
        fetchNodeRpc<any[]>('cerulea_getRollbackWindows', [deploymentId]),
      ]);
      setNodeOnline(verRes.ok || rbRes.ok);
      if (verRes.ok && Array.isArray(verRes.result)) setVersions(verRes.result);
      if (rbRes.ok && Array.isArray(rbRes.result)) setRollbacks(rbRes.result);
    } finally {
      setLoading(false);
    }
  }, [selectedDeploymentId]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <Stack spacing={3}>
      <Stack direction="row" justifyContent="space-between" alignItems="center">
        <Box>
          <Stack direction="row" alignItems="center" spacing={1.5}>
            <Typography variant="h4" fontWeight={900}>Versions &amp; Rollbacks</Typography>
            <Chip
              label={nodeOnline ? 'Live Node' : nodeOnline === false ? 'Node Offline' : 'Connecting...'}
              color={nodeOnline ? 'success' : 'default'}
              size="small"
              variant="outlined"
            />
          </Stack>
          <Typography variant="body2" color="text.secondary">
            On-chain schema revisions and migration rollback windows for {selectedProject?.name || 'All Projects'}.
          </Typography>
        </Box>
        <Button variant="outlined" startIcon={<RefreshIcon />} onClick={load} disabled={loading} sx={{ borderRadius: 999 }}>
          Refresh
        </Button>
      </Stack>

      <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 3 }}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell><b>Revision</b></TableCell>
              <TableCell><b>Status</b></TableCell>
              <TableCell><b>Details</b></TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {versions.length === 0 ? (
              <TableRow>
                <TableCell colSpan={3} align="center" sx={{ py: 4 }}>
                  <Typography variant="body2" color="text.secondary">
                    No version history returned from cerulea-node.
                  </Typography>
                </TableCell>
              </TableRow>
            ) : (
              versions.map((v, i) => (
                <TableRow key={i}>
                  <TableCell sx={{ fontFamily: 'monospace', fontWeight: 700 }}>v{v.revision ?? i + 1}</TableCell>
                  <TableCell>
                    <Chip label={v.active ? 'Active' : 'Archived'} color={v.active ? 'success' : 'default'} size="small" variant="outlined" />
                  </TableCell>
                  <TableCell sx={{ fontFamily: 'monospace', fontSize: '0.75rem' }}>{JSON.stringify(v)}</TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </TableContainer>

      <Paper variant="outlined" sx={{ p: 3, borderRadius: 3 }}>
        <Typography variant="subtitle2" fontWeight={800} mb={1}>
          Rollback Windows ({rollbacks.length})
        </Typography>
        {rollbacks.length === 0 ? (
          <Typography variant="body2" color="text.secondary">No active rollback windows.</Typography>
        ) : (
          <pre style={{ margin: 0, fontSize: '0.78rem', overflowX: 'auto' }}>
            {JSON.stringify(rollbacks, null, 2)}
          </pre>
        )}
      </Paper>
    </Stack>
  );
}
