import React from 'react';
import Link from 'next/link';
import { Box, Button, Chip, Container, Stack, Typography } from '@mui/material';
import type { Division } from '@/lib/division';

const DIVISION_COPY: Record<
  Division,
  {
    badge: string;
    title: string;
    subtitle: string;
    accent: string;
    accentText: string;
    studioHref: string;
    pricingHref: string;
  }
> = {
  dapps: {
    badge: 'CERULEA DAPPS DIVISION',
    title: 'Build decentralised applications without code',
    subtitle:
      'Design your 12-section Blueprint, Access Manifests, and generated application in Cerulea Studio for the public-access chain or a private option.',
    accent: '#004AAD',
    accentText: '#FFFFFF',
    studioHref: '/dapps',
    pricingHref: '/pricing?division=dapps',
  },
  enterprise: {
    badge: 'CERULEA ENTERPRISE DIVISION',
    title: 'Private Blockchain networks for organisations',
    subtitle:
      'Establish a dedicated private Blockchain network with Dynamic Consensus Framework policies, role-based access, and optional publication of selected records.',
    accent: '#EEC000',
    accentText: '#0B1220',
    studioHref: '/enterprise',
    pricingHref: '/pricing?division=enterprise',
  },
  govt: {
    badge: 'CERULEA GOVERNMENT DIVISION',
    title: 'Sovereign networks for public bodies and agencies',
    subtitle:
      'Deploy a private Blockchain network under a residency lock, multi-organisation governance, and standard archival retention defaults.',
    accent: '#30B700',
    accentText: '#FFFFFF',
    studioHref: '/govt',
    pricingHref: '/pricing?division=govt',
  },
};

export default function DivisionLanding({ division }: { division: Division }) {
  const copy = DIVISION_COPY[division];
  const studioBase = (process.env.NEXT_PUBLIC_STUDIO_URL || '').replace(/\/+$/, '');
  const studioUrl = studioBase ? `${studioBase}${copy.studioHref}` : `/studio?division=${division}`;

  return (
    <Box sx={{ minHeight: 'calc(100vh - 64px)', display: 'flex', alignItems: 'center', py: 8, bgcolor: 'var(--c-surface)' }}>
      <Container maxWidth="md">
        <Stack spacing={3} alignItems="center" textAlign="center">
          <Chip
            label={copy.badge}
            variant="outlined"
            sx={{
              fontWeight: 700,
              borderColor: copy.accent,
              color: copy.accent === '#EEC000' ? 'var(--c-on-surface)' : copy.accent,
              bgcolor: 'var(--c-surface-low)',
            }}
          />
          <Typography
            variant="h3"
            sx={{ fontFamily: '"Red Hat Text", sans-serif', fontWeight: 700, color: 'var(--c-on-surface)' }}
          >
            {copy.title}
          </Typography>
          <Typography variant="body1" sx={{ color: 'var(--c-on-surface-variant)', maxWidth: 680, lineHeight: 1.6 }}>
            {copy.subtitle}
          </Typography>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} pt={1}>
            <Button
              component={Link}
              href={studioUrl}
              variant="contained"
              size="large"
              sx={{
                bgcolor: copy.accent,
                color: copy.accentText,
                '&:hover': { bgcolor: copy.accent, opacity: 0.92 },
                borderRadius: '8px',
                px: 4,
                fontWeight: 600,
              }}
            >
              Open in Studio
            </Button>
            <Button
              component={Link}
              href={copy.pricingHref}
              variant="outlined"
              size="large"
              sx={{ borderRadius: '8px', px: 3, fontWeight: 600, borderColor: 'var(--c-outline-variant)' }}
            >
              View Plans &amp; Pricing
            </Button>
            <Button
              component={Link}
              href="/explorer"
              variant="text"
              size="large"
              sx={{ borderRadius: 999, px: 3, fontWeight: 700 }}
            >
              Cerulea Explorer
            </Button>
          </Stack>
        </Stack>
      </Container>
    </Box>
  );
}
