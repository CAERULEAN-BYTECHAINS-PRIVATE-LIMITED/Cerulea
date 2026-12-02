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
import TravelExploreIcon from '@mui/icons-material/TravelExplore';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';

const DAPP_TIERS = [
  {
    name: 'Starter',
    price: '$30',
    period: '/ month',
    description: 'Single production dApp on Cerulea Public-Access Chain with Blueprint schema & collection storage.',
    features: ['12-section Blueprint interpreter', 'Hosted app (/app/[slug]) + REST API', 'Access Manifest guardrails'],
  },
  {
    name: 'Builder',
    price: '$40',
    period: '/ month',
    popular: true,
    description: 'Multi-module dApps with Workflows, Interface Builder, and full Block Explorer verification.',
    features: ['Everything in Starter', 'Workflow & trigger automation', 'API Key & request telemetry'],
  },
  {
    name: 'Scale',
    price: '$60',
    period: '/ month',
    description: 'High-throughput public dApps with priority indexing, Merkle proof verification, and SLA.',
    features: ['Everything in Builder', 'Priority RPC & indexing', 'Full Audit & State Snapshot history'],
  },
];

export default function DappsDivisionPage() {
  return (
    <Container maxWidth="lg" sx={{ py: 8 }}>
      <Stack spacing={2} alignItems="center" textAlign="center" mb={6}>
        <Chip label="CERULEA PUBLIC-ACCESS DIVISION" color="primary" variant="outlined" sx={{ fontWeight: 800 }} />
        <Typography variant="h3" fontWeight={900}>
          Build &amp; Ship Sovereign dApps in Minutes
        </Typography>
        <Typography variant="body1" color="text.secondary" maxWidth={680}>
          Design your data collections, Access Manifests, DCF governance thresholds, and UI in Studio — then deploy natively onto the Cerulea Public-Access Chain with zero Solidity boilerplate.
        </Typography>
        <Stack direction="row" spacing={2} pt={1}>
          <Button
            component={Link}
            href="/studio?division=dapps"
            variant="contained"
            size="large"
            startIcon={<RocketLaunchIcon />}
            sx={{ borderRadius: 999, px: 4, fontWeight: 800 }}
          >
            Launch dApp Studio
          </Button>
          <Button
            component={Link}
            href="/explorer"
            variant="outlined"
            size="large"
            startIcon={<TravelExploreIcon />}
            sx={{ borderRadius: 999, px: 3, fontWeight: 700 }}
          >
            Block Explorer
          </Button>
        </Stack>
      </Stack>

      <Grid container spacing={3}>
        {DAPP_TIERS.map((tier) => (
          <Grid item xs={12} md={4} key={tier.name}>
            <Paper
              variant="outlined"
              sx={{
                p: 3.5,
                height: '100%',
                borderRadius: 4,
                borderColor: tier.popular ? 'primary.main' : 'divider',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
              }}
            >
              <Box>
                <Stack direction="row" justifyContent="space-between" alignItems="center" mb={1}>
                  <Typography variant="overline" fontWeight={800} color="primary">
                    {tier.name}
                  </Typography>
                  {tier.popular && <Chip label="Popular" size="small" color="primary" />}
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
