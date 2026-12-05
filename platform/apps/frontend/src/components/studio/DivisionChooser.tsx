'use client';

import React from 'react';
import Link from 'next/link';
import { Box, Card, CardContent, Typography, Button, Container, Stack } from '@mui/material';

interface DivisionCard {
  key: 'dapps' | 'enterprise' | 'govt';
  title: string;
  href: string;
  accent: string;
  accentText: string;
  description: string;
}

const DIVISIONS: DivisionCard[] = [
  {
    key: 'dapps',
    title: 'dApps',
    href: '/dapps',
    accent: '#004AAD',
    accentText: '#FFFFFF',
    description:
      'Build a decentralised application (an application whose records and rules run on a shared Blockchain) on the public-access chain or a private option.',
  },
  {
    key: 'enterprise',
    title: 'Enterprise',
    href: '/enterprise',
    accent: '#EEC000',
    accentText: '#0B1220',
    description:
      'Build a private Blockchain network (a shared ledger restricted to invited organisations) for companies with compliance and audit duties.',
  },
  {
    key: 'govt',
    title: 'Government',
    href: '/govt',
    accent: '#30B700',
    accentText: '#FFFFFF',
    description:
      'Build a sovereign private Blockchain network (a dedicated network pinned to a declared jurisdiction with multi-organisation governance) for public bodies and agencies.',
  },
];

export default function DivisionChooser() {
  return (
    <Box
      sx={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        py: 6,
        bgcolor: 'background.default',
      }}
    >
      <Container maxWidth="lg">
        <Stack spacing={2} sx={{ mb: 5, textAlign: 'center' }}>
          <Typography variant="overline" sx={{ color: 'primary.main', fontWeight: 700, letterSpacing: 1.5 }}>
            Cerulea Studio
          </Typography>
          <Typography variant="h3" sx={{ fontWeight: 800 }}>
            Choose a division
          </Typography>
          <Typography variant="body1" color="text.secondary" sx={{ maxWidth: 680, mx: 'auto' }}>
            Each division opens Cerulea Studio tuned for its audience, templates, tiers and network rules.
          </Typography>
        </Stack>

        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', md: 'repeat(3, 1fr)' },
            gap: 3,
          }}
        >
          {DIVISIONS.map((div) => (
            <Card
              key={div.key}
              variant="outlined"
              sx={{
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                borderTop: `4px solid ${div.accent}`,
                borderRadius: 3,
              }}
            >
              <CardContent sx={{ p: 3.5 }}>
                <Typography variant="h5" sx={{ fontWeight: 700, mb: 1.5 }}>
                  {div.title}
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.65 }}>
                  {div.description}
                </Typography>
              </CardContent>
              <Box sx={{ px: 3.5, pb: 3.5 }}>
                <Button
                  component={Link}
                  href={div.href}
                  variant="contained"
                  fullWidth
                  sx={{
                    bgcolor: div.accent,
                    color: div.accentText,
                    '&:hover': { bgcolor: div.accent, opacity: 0.92 },
                    py: 1.25,
                    fontWeight: 700,
                  }}
                >
                  Open {div.title}
                </Button>
              </Box>
            </Card>
          ))}
        </Box>
      </Container>
    </Box>
  );
}
