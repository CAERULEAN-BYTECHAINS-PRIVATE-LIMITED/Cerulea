'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Box, Chip, Paper, Stack, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material';
import { DashboardStatePanel } from '@/components/dashboard/DashboardStatePanel';

export default function AdminSupportPage() {
  const [requests, setRequests] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/operator?endpoint=support', { cache: 'no-store' });
      const data = await res.json();
      setRequests(Array.isArray(data?.requests) ? data.requests : []);
    } catch {
      setError('Failed to load support requests.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  return (
    <Box>
      <Stack direction="row" spacing={1.5} alignItems="center" mb={1}>
        <Typography variant="h4" fontWeight={900}>Support</Typography>
        <Chip label={`${requests.length} requests`} size="small" color="primary" variant="outlined" />
      </Stack>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
        Workspace diagnostic and support requests.
      </Typography>

      <DashboardStatePanel
        loading={loading}
        error={error}
        onRetry={() => void load()}
        empty={requests.length === 0}
        emptyTitle="No open support requests"
        emptyDescription="Support requests submitted from Studio workspaces will appear here."
      >
        <Paper variant="outlined" sx={{ borderRadius: 3, overflow: 'hidden' }}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell sx={{ fontWeight: 800 }}>Request ID</TableCell>
                <TableCell sx={{ fontWeight: 800 }}>Subject</TableCell>
                <TableCell sx={{ fontWeight: 800 }}>Status</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {requests.map((r, idx) => (
                <TableRow key={idx}>
                  <TableCell sx={{ fontFamily: 'monospace' }}>{r.id || idx}</TableCell>
                  <TableCell>{r.subject || r.summary || 'Diagnostic request'}</TableCell>
                  <TableCell><Chip size="small" label={r.status || 'open'} variant="outlined" /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Paper>
      </DashboardStatePanel>
    </Box>
  );
}
