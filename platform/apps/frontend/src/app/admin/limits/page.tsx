'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Box, Paper, Stack, Typography } from '@mui/material';
import { DashboardStatePanel } from '@/components/dashboard/DashboardStatePanel';

export default function AdminLimitsPage() {
  const [limits, setLimits] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/operator?endpoint=limits', { cache: 'no-store' });
      const data = await res.json();
      setLimits(data);
    } catch {
      setError('Failed to load operator limits.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  return (
    <Box>
      <Typography variant="h4" fontWeight={900} sx={{ mb: 1 }}>Limits</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
        Platform rate limits, tier ceilings, and runtime bounds from Cerulea APIs.
      </Typography>

      <DashboardStatePanel loading={loading} error={error} onRetry={() => void load()}>
        <Paper variant="outlined" sx={{ p: 3, borderRadius: 3 }}>
          <Stack spacing={1}>
            <Typography variant="subtitle2" fontWeight={800}>Operator Limits Payload (/api/operator/limits)</Typography>
            <Box
              component="pre"
              sx={{
                p: 2,
                borderRadius: 2,
                bgcolor: 'rgba(0,0,0,0.3)',
                fontFamily: 'ui-monospace, monospace',
                fontSize: 12,
                overflowX: 'auto',
              }}
            >
              {JSON.stringify(limits, null, 2)}
            </Box>
          </Stack>
        </Paper>
      </DashboardStatePanel>
    </Box>
  );
}
