'use client';

import React from 'react';
import { Alert, Box, Button, CircularProgress, Paper, Stack, Typography } from '@mui/material';
import RefreshIcon from '@mui/icons-material/Refresh';

export function DashboardStatePanel({
  loading,
  error,
  fixHint,
  empty,
  emptyTitle = 'No records yet',
  emptyDescription = 'Items will appear here once created or connected.',
  onRetry,
  action,
  children,
}: {
  loading?: boolean;
  error?: string | null;
  fixHint?: string;
  empty?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  onRetry?: () => void;
  action?: React.ReactNode;
  children?: React.ReactNode;
}) {
  if (loading) {
    return (
      <Paper variant="outlined" sx={{ p: 4, borderRadius: 3, textAlign: 'center' }}>
        <CircularProgress size={28} sx={{ mb: 1.5 }} />
        <Typography variant="body2" color="text.secondary">
          Loading data from Cerulea APIs…
        </Typography>
      </Paper>
    );
  }

  if (error) {
    return (
      <Alert
        severity="error"
        variant="outlined"
        sx={{ borderRadius: 3 }}
        action={
          onRetry ? (
            <Button size="small" color="error" variant="outlined" startIcon={<RefreshIcon />} onClick={onRetry}>
              Read again
            </Button>
          ) : undefined
        }
      >
        <Typography variant="subtitle2" fontWeight={800}>
          {error}
        </Typography>
        <Typography variant="caption" display="block">
          {fixHint || 'Check Cerulea APIs connectivity and try Read again.'}
        </Typography>
      </Alert>
    );
  }

  if (empty) {
    return (
      <Paper variant="outlined" sx={{ p: 5, borderRadius: 3, textAlign: 'center' }}>
        <Stack spacing={1} alignItems="center">
          <Typography variant="subtitle1" fontWeight={800}>
            {emptyTitle}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 440 }}>
            {emptyDescription}
          </Typography>
          {action && <Box sx={{ pt: 1 }}>{action}</Box>}
        </Stack>
      </Paper>
    );
  }

  return <>{children}</>;
}
