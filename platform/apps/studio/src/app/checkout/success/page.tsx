'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { Button, CircularProgress, Container, Paper, Stack, Typography } from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useSession } from 'next-auth/react';

function SuccessInner() {
  const params = useSearchParams();
  const { status, update } = useSession();
  const [refreshed, setRefreshed] = useState(false);
  const plan = params.get('plan') || 'Your Cerulea Plan';
  const billing = params.get('billing') || 'monthly';

  useEffect(() => {
    if (status === 'loading' || refreshed) return;
    if (status === 'unauthenticated') {
      setRefreshed(true);
      return;
    }
    update({ refreshPlan: true })
      .then(() => setRefreshed(true))
      .catch(() => setRefreshed(true));
  }, [status, refreshed, update]);

  return (
    <Container maxWidth="sm" sx={{ py: 8 }}>
      <Paper
        variant="outlined"
        sx={{
          p: 4,
          borderRadius: '16px',
          textAlign: 'center',
          bgcolor: 'var(--c-surface-lowest)',
          borderColor: 'var(--c-outline-variant)',
        }}
      >
        <CheckCircleIcon color="success" sx={{ fontSize: 56, mb: 1.5 }} />
        <Typography variant="h4" sx={{ fontFamily: '"Red Hat Text", sans-serif', fontWeight: 700 }} gutterBottom>
          Plan Confirmed
        </Typography>
        <Typography variant="body1" sx={{ color: 'var(--c-on-surface-variant)', mb: 3 }}>
          <b>{plan}</b> ({billing === 'one-time' ? 'One-time licence' : 'Monthly subscription'}) is now active on your workspace.
        </Typography>
        <Stack direction="row" justifyContent="center" spacing={2}>
          <Button
            component={Link}
            href="/dashboard/billing"
            variant="contained"
            size="large"
            disabled={!refreshed}
            startIcon={!refreshed ? <CircularProgress size={16} color="inherit" /> : undefined}
            sx={{ borderRadius: '8px', fontWeight: 600 }}
          >
            {refreshed ? 'Go to Billing' : 'Activating…'}
          </Button>
          <Button
            component={Link}
            href="/dashboard"
            variant="outlined"
            size="large"
            disabled={!refreshed}
            sx={{ borderRadius: '8px', fontWeight: 600 }}
          >
            Open Dashboard
          </Button>
        </Stack>
      </Paper>
    </Container>
  );
}

export default function CheckoutSuccessPage() {
  return (
    <Suspense fallback={<Container sx={{ py: 8 }}><Typography>Confirming plan…</Typography></Container>}>
      <SuccessInner />
    </Suspense>
  );
}
