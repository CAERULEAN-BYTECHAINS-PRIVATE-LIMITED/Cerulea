'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Box,
  Button,
  Chip,
  Paper,
  Stack,
  Typography,
} from '@mui/material';
import RefreshIcon from '@mui/icons-material/Refresh';
import { fetchNodeRpc } from '@/lib/node-rpc-client';
import { useDashboardProject } from '@/context/DashboardProjectContext';

export default function ConsensusPage() {
  const { selectedProject, selectedRpcUrl } = useDashboardProject();
  const [profile, setProfile] = useState<any>(null);
  const [finalizedHead, setFinalizedHead] = useState<any>(null);
  const [nodeOnline, setNodeOnline] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const rpc = selectedRpcUrl ?? undefined;
      const [profRes, headRes] = await Promise.all([
        fetchNodeRpc<any>('cerulea_getConsensusProfile', [], rpc),
        fetchNodeRpc<any>('cerulea_getFinalizedHead', [], rpc),
      ]);
      setNodeOnline(profRes.ok || headRes.ok);
      if (profRes.ok) setProfile(profRes.result);
      if (headRes.ok) setFinalizedHead(headRes.result);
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
            <Typography variant="h4" fontWeight={900}>Consensus (DCF)</Typography>
            <Chip
              label={nodeOnline ? 'Live Node' : nodeOnline === false ? 'Node Offline' : 'Connecting...'}
              color={nodeOnline ? 'success' : 'default'}
              size="small"
              variant="outlined"
            />
          </Stack>
          <Typography variant="body2" color="text.secondary">
            Deterministic Consensus Framework profile and finalized head for {selectedProject?.name || 'Active Network'}.
          </Typography>
        </Box>
        <Button variant="outlined" startIcon={<RefreshIcon />} onClick={load} disabled={loading} sx={{ borderRadius: 999 }}>
          Refresh
        </Button>
      </Stack>

      <Paper variant="outlined" sx={{ p: 3, borderRadius: 3 }}>
        <Typography variant="subtitle2" fontWeight={800} mb={1}>
          Finalized Head
        </Typography>
        <Typography variant="caption" fontFamily="monospace">
          {finalizedHead ? JSON.stringify(finalizedHead) : '—'}
        </Typography>
      </Paper>

      <Paper variant="outlined" sx={{ p: 3, borderRadius: 3 }}>
        <Typography variant="subtitle2" fontWeight={800} mb={1.5}>
          Active Consensus Profile
        </Typography>
        <pre style={{ margin: 0, fontSize: '0.78rem', overflowX: 'auto' }}>
          {profile ? JSON.stringify(profile, null, 2) : 'No consensus profile returned.'}
        </pre>
      </Paper>
    </Stack>
  );
}
