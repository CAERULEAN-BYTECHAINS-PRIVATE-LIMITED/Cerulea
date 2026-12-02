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
import AccountBalanceIcon from '@mui/icons-material/AccountBalance';
import SecurityIcon from '@mui/icons-material/Security';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';

const GOVT_CAPABILITIES = [
  {
    title: 'ISO 27001 & NIST SP 800-53 Controls',
    detail: 'Equivocation detection, checkpoint anchoring, peer diversity, and immutable audit trails mapped to ISO 27001/27017/27018 and NIST SP 800-53 rev 5.',
  },
  {
    title: 'Governance Admission & Selective Disclosure',
    detail: 'Organization-governed validator committees with role-gated selective disclosure, custody proofs, and signed Control Plane licence attestations.',
  },
  {
    title: 'Mandatory TOTP 2FA & Auditability',
    detail: 'RFC 6238 TOTP two-factor operator protection paired with 12-second High-Audit finality and full on-chain audit logs.',
  },
];

export default function GovtDivisionPage() {
  return (
    <Container maxWidth="lg" sx={{ py: 8 }}>
      <Stack spacing={2} alignItems="center" textAlign="center" mb={6}>
        <Chip label="CERULEA GOVERNMENTS & BANKS DIVISION" color="warning" variant="outlined" sx={{ fontWeight: 800 }} />
        <Typography variant="h3" fontWeight={900}>
          Sovereign Institutional &amp; Regulatory Networks
        </Typography>
        <Typography variant="body1" color="text.secondary" maxWidth={720}>
          High-assurance private blockchains for central banks, commercial banks, and public-sector agencies — configured with High-Audit DCF consensus, Selective Disclosure, and TOTP 2FA.
        </Typography>
        <Stack direction="row" spacing={2} pt={1}>
          <Button
            component={Link}
            href="/studio?division=govt"
            variant="contained"
            size="large"
            startIcon={<AccountBalanceIcon />}
            sx={{ borderRadius: 999, px: 4, fontWeight: 800 }}
          >
            Launch Institutional Studio
          </Button>
          <Button
            component={Link}
            href="/dashboard/security"
            variant="outlined"
            size="large"
            startIcon={<SecurityIcon />}
            sx={{ borderRadius: 999, px: 3, fontWeight: 700 }}
          >
            Security &amp; 2FA Controls
          </Button>
        </Stack>
      </Stack>

      <Grid container spacing={3} mb={4}>
        {GOVT_CAPABILITIES.map((c) => (
          <Grid item xs={12} md={4} key={c.title}>
            <Paper variant="outlined" sx={{ p: 3, height: '100%', borderRadius: 3 }}>
              <Stack direction="row" spacing={1} alignItems="center" mb={1}>
                <CheckCircleIcon color="success" fontSize="small" />
                <Typography variant="subtitle1" fontWeight={800}>{c.title}</Typography>
              </Stack>
              <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.6 }}>
                {c.detail}
              </Typography>
            </Paper>
          </Grid>
        ))}
      </Grid>

      <Paper variant="outlined" sx={{ p: 4, borderRadius: 4 }}>
        <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" alignItems={{ md: 'center' }} gap={3}>
          <Box>
            <Typography variant="overline" fontWeight={800} color="primary">
              SOVEREIGN INSTITUTIONAL TIER
            </Typography>
            <Stack direction="row" alignItems="baseline" spacing={1} mt={0.5}>
              <Typography variant="h3" fontWeight={900}>$12,000</Typography>
              <Typography variant="body2" color="text.secondary">/ month</Typography>
            </Stack>
            <Typography variant="body2" color="text.secondary" mt={1}>
              Includes dedicated sovereign private chain orchestration, compliance rules engine, custody proof verification, and 24/7 institutional SLA.
            </Typography>
          </Box>
          <Button component={Link} href="/pricing" variant="contained" size="large" sx={{ borderRadius: 999, px: 4, fontWeight: 700, whiteSpace: 'nowrap' }}>
            View Institutional Plans
          </Button>
        </Stack>
      </Paper>
    </Container>
  );
}
