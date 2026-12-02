'use client';

import React from 'react';
import Link from 'next/link';
import {
  Box,
  Button,
  Chip,
  Container,
  Paper,
  Stack,
  Typography,
} from '@mui/material';
import Grid from '@mui/material/GridLegacy';
import RocketLaunchIcon from '@mui/icons-material/RocketLaunch';
import TerminalIcon from '@mui/icons-material/Terminal';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';

const ENTERPRISE_TIERS = [
  {
    name: 'Private Chain Core',
    price: '$6,000',
    period: '/ month',
    description: 'Dedicated single-organization Private Chain with isolated node, Chain Terminal, and Explorer.',
    features: [
      'Isolated Sovereign Private Chain',
      'Private Trust Score (Role 35% · Credential 25% · Ops 25% · Custody 15%)',
      'Governance-based validator admission',
    ],
  },
  {
    name: 'Private Chain Consortium',
    price: '$18,000',
    period: '/ month',
    popular: true,
    description: 'Multi-validator consortium network with custom compliance rules and BYOC deployment.',
    features: [
      'Multi-validator DCF committee',
      'Signed Control Plane licence attestation',
      'Dedicated Chain Terminal & Block Explorer',
    ],
  },
  {
    name: 'Private Chain Global',
    price: '$30,000',
    period: '/ month',
    description: 'Global multi-region sovereign chain with 35 enterprise add-on modules and 24/7 SLA.',
    features: [
      'Multi-region validator topology',
      'Immutable on-chain audit & state snapshots',
      '24/7 dedicated engineering SLA',
    ],
  },
];

export default function EnterpriseDivisionPage() {
  return (
    <Container maxWidth="lg" sx={{ py: 8 }}>
      <Stack spacing={2} alignItems="center" textAlign="center" mb={6}>
        <Chip label="CERULEA ENTERPRISE PRIVATE CHAIN DIVISION" color="secondary" variant="outlined" sx={{ fontWeight: 800 }} />
        <Typography variant="h3" fontWeight={900}>
          Sovereign Private Blockchains for Your Organization
        </Typography>
        <Typography variant="body1" color="text.secondary" maxWidth={700}>
          Provision isolated Cerulea networks governed by your organization&apos;s DCF consensus profile, governance admission, and native 12-section Blueprint interpreter.
        </Typography>
        <Stack direction="row" spacing={2} pt={1}>
          <Button
            component={Link}
            href="/studio?division=enterprise"
            variant="contained"
            color="secondary"
            size="large"
            startIcon={<RocketLaunchIcon />}
            sx={{ borderRadius: 999, px: 4, fontWeight: 800 }}
          >
            Launch Private Chain Studio
          </Button>
          <Button
            component={Link}
            href="/dashboard/terminal"
            variant="outlined"
            size="large"
            startIcon={<TerminalIcon />}
            sx={{ borderRadius: 999, px: 3, fontWeight: 700 }}
          >
            Chain Terminal
          </Button>
        </Stack>
      </Stack>

      <Grid container spacing={3}>
        {ENTERPRISE_TIERS.map((tier) => (
          <Grid item xs={12} md={4} key={tier.name}>
            <Paper
              variant="outlined"
              sx={{
                p: 3.5,
                height: '100%',
                borderRadius: 4,
                borderColor: tier.popular ? 'secondary.main' : 'divider',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
              }}
            >
              <Box>
                <Stack direction="row" justifyContent="space-between" alignItems="center" mb={1}>
                  <Typography variant="overline" fontWeight={800} color="secondary">
                    {tier.name}
                  </Typography>
                  {tier.popular && <Chip label="Popular" size="small" color="secondary" />}
                </Stack>
                <Stack direction="row" alignItems="baseline" spacing={0.5} mb={1.5}>
                  <Typography variant="h3" fontWeight={900}>{tier.price}</Typography>
                  <Typography variant="body2" color="text.secondary">{tier.period}</Typography>
                </Stack>
                <Typography variant="body2" color="text.secondary" mb={2.5}>
                  {tier.description}
                </Typography>
                <Stack spacing={1}>
                  {tier.features.map((f) => (
                    <Stack key={f} direction="row" spacing={1} alignItems="center">
                      <CheckCircleIcon color="success" sx={{ fontSize: 16 }} />
                      <Typography variant="body2">{f}</Typography>
                    </Stack>
                  ))}
                </Stack>
              </Box>
              <Button
                component={Link}
                href="/pricing"
                variant={tier.popular ? 'contained' : 'outlined'}
                color="secondary"
                fullWidth
                sx={{ mt: 3, borderRadius: 999, fontWeight: 700 }}
              >
                Select {tier.name}
              </Button>
            </Paper>
          </Grid>
        ))}
      </Grid>
    </Container>
  );
}
