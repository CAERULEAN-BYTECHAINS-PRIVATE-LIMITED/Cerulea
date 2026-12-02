'use client';

import React, { useEffect, useState } from 'react';
import {
  Box,
  Button,
  Chip,
  Paper,
  Stack,
  Typography,
} from '@mui/material';
import Link from 'next/link';
import { fetchNodeRpc } from '@/lib/node-rpc-client';

export default function SupportPage() {
  const [health, setHealth] = useState<any>(null);
  const [chain, setChain] = useState<string | null>(null);
  const [nodeOnline, setNodeOnline] = useState<boolean | null>(null);

  useEffect(() => {
    Promise.all([
      fetchNodeRpc<any>('system_health'),
      fetchNodeRpc<string>('system_chain'),
    ]).then(([h, c]) => {
      setNodeOnline(h.ok);
      if (h.ok) setHealth(h.result);
      if (c.ok && c.result) setChain(c.result);
    });
  }, []);

  return (
    <Stack spacing={3}>
      <Box>
        <Typography variant="h4" fontWeight={900}>Support &amp; Diagnostics</Typography>
        <Typography variant="body2" color="text.secondary">
          Live node diagnostics, block explorer access, and platform verification tools.
        </Typography>
      </Box>

      <Paper variant="outlined" sx={{ p: 3, borderRadius: 3 }}>
        <Stack direction="row" alignItems="center" spacing={1.5} mb={2}>
          <Typography variant="subtitle1" fontWeight={800}>Node Diagnostics</Typography>
          <Chip label={nodeOnline ? 'Online' : 'Offline'} color={nodeOnline ? 'success' : 'default'} size="small" variant="outlined" />
        </Stack>
        <Typography variant="body2" color="text.secondary" mb={1}>
          Chain: <b>{chain || 'cerulea-node'}</b> · Peers: <b>{health?.peers ?? 0}</b> · Syncing: <b>{String(health?.isSyncing ?? false)}</b>
        </Typography>
        <Stack direction="row" spacing={1.5} mt={2}>
          <Button component={Link} href="/explorer" variant="contained" sx={{ borderRadius: 999 }}>
            Open Block Explorer
          </Button>
          <Button component={Link} href="/dashboard/history" variant="outlined" sx={{ borderRadius: 999 }}>
            Transaction History
          </Button>
        </Stack>
      </Paper>
    </Stack>
  );
}
