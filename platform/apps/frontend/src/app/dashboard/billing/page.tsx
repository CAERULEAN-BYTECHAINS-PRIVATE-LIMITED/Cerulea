'use client';

import React, { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Paper,
  Stack,
  Typography,
} from '@mui/material';
import Link from 'next/link';

export default function BillingPage() {
  const [sub, setSub] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/subscriptions')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((data) => setSub(data))
      .catch((e) => setError(e?.message || 'Unable to load subscription status.'));
  }, []);

  return (
    <Stack spacing={3}>
      <Box>
        <Typography variant="h4" fontWeight={900}>Billing &amp; Plan</Typography>
        <Typography variant="body2" color="text.secondary">
          Live subscription state and deployment quota from your account.
        </Typography>
      </Box>

      {error && <Alert severity="warning">{error}</Alert>}

      <Paper variant="outlined" sx={{ p: 3, borderRadius: 3 }}>
        <Stack direction="row" justifyContent="space-between" alignItems="center" mb={2}>
          <Box>
            <Typography variant="subtitle1" fontWeight={800}>
              Current Plan: {sub?.plan || 'Standard'}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              Status: {sub?.status || 'active'}
            </Typography>
          </Box>
          <Chip label={sub?.active ? 'Active' : 'Check Plan'} color={sub?.active ? 'success' : 'default'} variant="outlined" />
        </Stack>
        <Button component={Link} href="/pricing" variant="contained" sx={{ borderRadius: 999 }}>
          Manage Subscription
        </Button>
      </Paper>
    </Stack>
  );
}
