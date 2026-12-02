'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Box,
  Button,
  Chip,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import RefreshIcon from '@mui/icons-material/Refresh';
import { fetchNodeRpc } from '@/lib/node-rpc-client';
import { useDashboardProject } from '@/context/DashboardProjectContext';

export default function WorkflowsPage() {
  const { selectedProject, selectedDeploymentId } = useDashboardProject();
  const [workflows, setWorkflows] = useState<string[]>([]);
  const [instanceId, setInstanceId] = useState('');
  const [instanceData, setInstanceData] = useState<any>(null);
  const [nodeOnline, setNodeOnline] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const deploymentId = selectedDeploymentId || null;
      const res = await fetchNodeRpc<string[]>('cerulea_getWorkflows', [deploymentId]);
      setNodeOnline(res.ok || Boolean(res.nodeOnline));
      if (res.ok && Array.isArray(res.result)) setWorkflows(res.result);
    } finally {
      setLoading(false);
    }
  }, [selectedDeploymentId]);

  useEffect(() => {
    load();
  }, [load]);

  const inspectInstance = async () => {
    if (!instanceId.trim()) return;
    const deploymentId = selectedDeploymentId || null;
    const res = await fetchNodeRpc<any>('cerulea_getWorkflowInstance', [instanceId.trim(), deploymentId]);
    if (res.ok) setInstanceData(res.result);
  };

  return (
    <Stack spacing={3}>
      <Stack direction="row" justifyContent="space-between" alignItems="center">
        <Box>
          <Stack direction="row" alignItems="center" spacing={1.5}>
            <Typography variant="h4" fontWeight={900}>Workflows</Typography>
            <Chip
              label={nodeOnline ? 'Live Node' : nodeOnline === false ? 'Node Offline' : 'Connecting...'}
              color={nodeOnline ? 'success' : 'default'}
              size="small"
              variant="outlined"
            />
          </Stack>
          <Typography variant="body2" color="text.secondary">
            On-chain workflow definitions and process instances for {selectedProject?.name || 'All Projects'}.
          </Typography>
        </Box>
        <Button variant="outlined" startIcon={<RefreshIcon />} onClick={load} disabled={loading} sx={{ borderRadius: 999 }}>
          Refresh
        </Button>
      </Stack>

      <Paper variant="outlined" sx={{ p: 3, borderRadius: 3 }}>
        <Typography variant="subtitle2" fontWeight={800} mb={1.5}>
          Registered Workflows ({workflows.length})
        </Typography>
        {workflows.length === 0 ? (
          <Typography variant="body2" color="text.secondary">
            No workflows registered on-chain for this scope.
          </Typography>
        ) : (
          <Stack direction="row" flexWrap="wrap" gap={1}>
            {workflows.map((w) => (
              <Chip key={w} label={w} variant="outlined" color="primary" sx={{ fontFamily: 'monospace' }} />
            ))}
          </Stack>
        )}
      </Paper>

      <Paper variant="outlined" sx={{ p: 3, borderRadius: 3 }}>
        <Typography variant="subtitle2" fontWeight={800} mb={2}>
          Inspect Workflow Instance
        </Typography>
        <Stack direction="row" spacing={2} mb={2}>
          <TextField
            size="small"
            fullWidth
            label="Workflow Instance ID"
            value={instanceId}
            onChange={(e) => setInstanceId(e.target.value)}
          />
          <Button variant="contained" onClick={inspectInstance}>Inspect</Button>
        </Stack>
        {instanceData && (
          <Paper variant="outlined" sx={{ p: 2, bgcolor: 'background.default', borderRadius: 2 }}>
            <pre style={{ margin: 0, fontSize: '0.78rem', overflowX: 'auto' }}>
              {JSON.stringify(instanceData, null, 2)}
            </pre>
          </Paper>
        )}
      </Paper>
    </Stack>
  );
}
