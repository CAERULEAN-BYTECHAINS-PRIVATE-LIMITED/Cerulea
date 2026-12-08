'use client';

import React, { Suspense } from 'react';
import { Button, Container, Paper, Stack, Typography } from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';

function SuccessInner() {
  const params = useSearchParams();
  const plan = params.get('plan') || 'Your Cerulea Plan';
  const billing = params.get('billing') || 'monthly';

  return (
    <Container maxWidth="sm" sx={{ py: 8 }}>
      <Paper variant="outlined" sx={{ p: 4, borderRadius: 4, textAlign: 'center' }}>
        <CheckCircleIcon color="success" sx={{ fontSize: 56, mb: 1.5 }} />
        <Typography variant="h4" fontWeight={900} gutterBottom>
          Plan Confirmed
        </Typography>
        <Typography variant="body1" color="text.secondary" sx={{ mb: 3 }}>
          <b>{plan}</b> ({billing === 'one-time' ? 'One-time licence' : 'Monthly subscription'}) is now active on your workspace.
        </Typography>
        <Stack direction="row" justifyContent="center" spacing={2}>
          <Button component={Link} href="/dashboard/billing" variant="contained" size="large" sx={{ borderRadius: 999, fontWeight: 800 }}>
            Go to Billing
          </Button>
          <Button component={Link} href="/dashboard" variant="outlined" size="large" sx={{ borderRadius: 999 }}>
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
