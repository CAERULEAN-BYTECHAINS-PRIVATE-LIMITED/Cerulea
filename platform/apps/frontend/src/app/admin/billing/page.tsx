'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Box, Chip, Paper, Stack, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material';
import { DashboardStatePanel } from '@/components/dashboard/DashboardStatePanel';

export default function AdminBillingPage() {
  const [subscriptions, setSubscriptions] = useState<any[]>([]);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [billRes, invRes] = await Promise.all([
        fetch('/api/operator?endpoint=billing', { cache: 'no-store' }).then((r) => r.json()),
        fetch('/api/operator?endpoint=invoices', { cache: 'no-store' }).then((r) => r.json()),
      ]);
      setSubscriptions(Array.isArray(billRes?.subscriptions) ? billRes.subscriptions : []);
      setInvoices(Array.isArray(invRes?.invoices) ? invRes.invoices : []);
    } catch {
      setError('Failed to load operator billing records.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  return (
    <Box>
      <Typography variant="h4" fontWeight={900} sx={{ mb: 1 }}>Billing</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
        Platform subscriptions and issued invoices (read-only operator view).
      </Typography>

      <DashboardStatePanel loading={loading} error={error} onRetry={() => void load()}>
        <Stack spacing={3}>
          <Paper variant="outlined" sx={{ borderRadius: 3, overflow: 'hidden' }}>
            <Box sx={{ px: 2.5, py: 1.75, borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
              <Typography variant="subtitle2" fontWeight={800}>Subscriptions ({subscriptions.length})</Typography>
            </Box>
            {subscriptions.length === 0 ? (
              <Box sx={{ p: 3 }}><Typography variant="caption" color="text.secondary">No active subscriptions recorded.</Typography></Box>
            ) : (
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell sx={{ fontWeight: 800 }}>Workspace</TableCell>
                    <TableCell sx={{ fontWeight: 800 }}>Plan</TableCell>
                    <TableCell sx={{ fontWeight: 800 }}>Status</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {subscriptions.map((s, idx) => (
                    <TableRow key={idx}>
                      <TableCell>{s.workspaceId || '—'}</TableCell>
                      <TableCell>{s.plan || 'Standard'}</TableCell>
                      <TableCell><Chip size="small" label={s.status || 'active'} color="success" variant="outlined" /></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Paper>

          <Paper variant="outlined" sx={{ borderRadius: 3, overflow: 'hidden' }}>
            <Box sx={{ px: 2.5, py: 1.75, borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
              <Typography variant="subtitle2" fontWeight={800}>Invoices ({invoices.length})</Typography>
            </Box>
            {invoices.length === 0 ? (
              <Box sx={{ p: 3 }}><Typography variant="caption" color="text.secondary">No invoices issued yet.</Typography></Box>
            ) : (
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell sx={{ fontWeight: 800 }}>Invoice ID</TableCell>
                    <TableCell sx={{ fontWeight: 800 }}>Amount (USD)</TableCell>
                    <TableCell sx={{ fontWeight: 800 }}>Status</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {invoices.map((inv, idx) => (
                    <TableRow key={idx}>
                      <TableCell sx={{ fontFamily: 'monospace' }}>{inv.id || idx}</TableCell>
                      <TableCell>${inv.amountUsd ?? 0}</TableCell>
                      <TableCell><Chip size="small" label={inv.status || 'paid'} variant="outlined" /></TableCell>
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
