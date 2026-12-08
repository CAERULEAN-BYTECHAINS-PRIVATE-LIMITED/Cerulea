'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Box, Chip, Paper, Stack, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material';
import { DashboardStatePanel } from '@/components/dashboard/DashboardStatePanel';

export default function AdminDeploymentsPage() {
  const [deployments, setDeployments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/operator?endpoint=deployments', { cache: 'no-store' });
      const data = await res.json();
      setDeployments(Array.isArray(data?.deployments) ? data.deployments : []);
    } catch {
      setError('Failed to load operator deployments.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  return (
    <Box>
      <Typography variant="h4" fontWeight={900} sx={{ mb: 1 }}>Deployments</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
        Every platform deployment and its seven-stage execution status.
      </Typography>

      <DashboardStatePanel
        loading={loading}
        error={error}
        onRetry={() => void load()}
        empty={deployments.length === 0}
        emptyTitle="No deployments recorded"
        emptyDescription="Deployments initiated from Studio will appear here with their 7 stages."
      >
        <Paper variant="outlined" sx={{ borderRadius: 3, overflow: 'hidden' }}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell sx={{ fontWeight: 800 }}>Deployment ID</TableCell>
                <TableCell sx={{ fontWeight: 800 }}>Target</TableCell>
                <TableCell sx={{ fontWeight: 800 }}>Status</TableCell>
                <TableCell sx={{ fontWeight: 800 }}>Blueprint Hash</TableCell>
                <TableCell sx={{ fontWeight: 800 }}>Stages</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {deployments.map((d) => {
                let stages: Array<{ stage: string; status: string }> = [];
                try {
                  stages = typeof d.stagesJson === 'string' ? JSON.parse(d.stagesJson) : d.stages || [];
                } catch {
                  stages = [];
                }
                return (
                  <TableRow key={d.id}>
                    <TableCell sx={{ fontFamily: 'monospace' }}>{d.id}</TableCell>
                    <TableCell>{d.target || 'live'}</TableCell>
                    <TableCell>
                      <Chip size="small" label={d.status || 'unknown'} color={d.status === 'deployed' ? 'success' : d.status === 'failed' ? 'error' : 'default'} />
                    </TableCell>
                    <TableCell sx={{ fontFamily: 'monospace' }}>{d.blueprintHash ? String(d.blueprintHash).slice(0, 12) : 'n/a'}</TableCell>
                    <TableCell>
                      <Stack direction="row" spacing={0.5} flexWrap="wrap">
                        {stages.map((s) => (
                          <Chip
                            key={s.stage}
                            size="small"
                            label={s.stage}
                            color={s.status === 'completed' ? 'success' : s.status === 'failed' ? 'error' : 'default'}
                            variant="outlined"
                          />
                        ))}
                      </Stack>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Paper>
      </DashboardStatePanel>
    </Box>
  );
}
