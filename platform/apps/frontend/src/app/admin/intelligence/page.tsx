'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Box, Chip, Paper, Stack, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material';
import { DashboardStatePanel } from '@/components/dashboard/DashboardStatePanel';

export default function AdminIntelligencePage() {
  const [telemetry, setTelemetry] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/operator?endpoint=telemetry', { cache: 'no-store' });
      const data = await res.json();
      setTelemetry(data);
    } catch {
      setError('Failed to load Intelligence Monitor telemetry.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const turns: any[] = Array.isArray(telemetry?.aiTurns) ? telemetry.aiTurns : [];

  return (
    <Box>
      <Typography variant="h4" fontWeight={900} sx={{ mb: 1 }}>Intelligence Monitor</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
        Model serving state, workspace token allowances, and Cerulea AI turn audit log.
      </Typography>

      <DashboardStatePanel loading={loading} error={error} onRetry={() => void load()}>
        <Stack spacing={3}>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <Paper variant="outlined" sx={{ flex: 1, p: 2.5, borderRadius: 3 }}>
              <Typography variant="caption" color="text.secondary" fontWeight={800}>MODEL SERVING STATE</Typography>
              <Stack direction="row" spacing={1} alignItems="center" mt={1}>
                <Chip size="small" color="success" label={telemetry?.modelServingState || 'Operational'} />
                <Typography variant="body2" fontWeight={700}>{telemetry?.activeModel || 'Cerulea Intelligence'}</Typography>
              </Stack>
            </Paper>
            <Paper variant="outlined" sx={{ flex: 1, p: 2.5, borderRadius: 3 }}>
              <Typography variant="caption" color="text.secondary" fontWeight={800}>DEFAULT ALLOWANCES</Typography>
              <Typography variant="h6" fontWeight={900} mt={0.5}>
                {telemetry?.allowances?.dailyTurns ?? 500} turns / day
              </Typography>
            </Paper>
          </Stack>

          <Paper variant="outlined" sx={{ borderRadius: 3, overflow: 'hidden' }}>
            <Box sx={{ px: 2.5, py: 1.75, borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
              <Typography variant="subtitle2" fontWeight={800}>Turn Audit ({turns.length})</Typography>
            </Box>
            {turns.length === 0 ? (
              <Box sx={{ p: 3 }}>
                <Typography variant="caption" color="text.secondary">
                  No AI turns audited in the current window.
                </Typography>
              </Box>
            ) : (
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell sx={{ fontWeight: 800 }}>Timestamp</TableCell>
                    <TableCell sx={{ fontWeight: 800 }}>Actor</TableCell>
                    <TableCell sx={{ fontWeight: 800 }}>Model</TableCell>
                    <TableCell sx={{ fontWeight: 800 }}>Outcome</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {turns.map((t, idx) => (
                    <TableRow key={idx}>
                      <TableCell>{t.timestamp || '—'}</TableCell>
                      <TableCell>{t.actor || 'workspace'}</TableCell>
                      <TableCell>{t.model || 'cerulea-ai'}</TableCell>
                      <TableCell><Chip size="small" label={t.status || 'ok'} color="success" variant="outlined" /></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Paper>
        </Stack>
      </DashboardStatePanel>
    </Box>
  );
}
