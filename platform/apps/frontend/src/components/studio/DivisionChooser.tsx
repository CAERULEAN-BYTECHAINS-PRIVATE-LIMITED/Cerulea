'use client';

import React from 'react';
import Link from 'next/link';
import { Box, Card, CardContent, Typography, Button, Container, Stack } from '@mui/material';
import PublicIcon from '@mui/icons-material/Public';
import DomainIcon from '@mui/icons-material/Domain';
import AccountBalanceIcon from '@mui/icons-material/AccountBalance';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';

interface DivisionCard {
  key: 'dapps' | 'enterprise' | 'govt';
  title: string;
  href: string;
  accent: string;
  accentText: string;
  explainerTitle: string;
  explainerBody: string;
  description: string;
  icon: React.ReactNode;
}

const DIVISIONS: DivisionCard[] = [
  {
    key: 'dapps',
    title: 'dApps',
    href: '/dapps',
    accent: '#004AAD',
    accentText: '#FFFFFF',
    icon: <PublicIcon sx={{ fontSize: 22 }} />,
    description:
      'Build user-facing decentralised apps, token workflows, and public smart contracts on the shared chain or a private option.',
    explainerTitle: 'What is a dApp?',
    explainerBody:
      'An application whose logic and records live on a shared network so users verify outcomes without trusting a single server.',
  },
  {
    key: 'enterprise',
    title: 'Enterprise',
    href: '/enterprise',
    accent: '#EEC000',
    accentText: '#231A00',
    icon: <DomainIcon sx={{ fontSize: 22 }} />,
    description:
      'Build a private Blockchain network restricted to invited organisations for companies with compliance and audit duties.',
    explainerTitle: 'What is an Enterprise Network?',
    explainerBody:
      'A permissioned ledger where known member organisations validate transactions under strict role-based access and SLA guarantees.',
  },
  {
    key: 'govt',
    title: 'Government',
    href: '/govt',
    accent: '#30B700',
    accentText: '#FFFFFF',
    icon: <AccountBalanceIcon sx={{ fontSize: 22 }} />,
    description:
      'Build a sovereign private Blockchain network pinned to a declared jurisdiction with multi-organisation governance.',
    explainerTitle: 'What is a Government Ledger?',
    explainerBody:
      'A sovereign-grade registry with cryptographic audit trails, public verification portals, and multi-agency quorum policies.',
  },
];

export default function DivisionChooser() {
  const [isStudioHost, setIsStudioHost] = React.useState(false);

  React.useEffect(() => {
    if (typeof window !== 'undefined') {
      setIsStudioHost(window.location.hostname.startsWith('studio.'));
    }
  }, []);

  const getDivisionHref = (div: DivisionCard) =>
    isStudioHost ? div.href : `/studio?division=${div.key}`;

  return (
    <Box
      sx={{
        minHeight: 'calc(100vh - 64px)',
        display: 'flex',
        alignItems: 'center',
        py: { xs: 5, md: 8 },
        bgcolor: 'var(--c-surface)',
      }}
    >
      <Container maxWidth="lg">
        <Stack spacing={1.5} sx={{ mb: 5, maxWidth: 680 }}>
          <Typography
            variant="subtitle2"
            sx={{ color: 'var(--c-primary)', fontWeight: 600, fontSize: '0.8125rem' }}
          >
            Select Environment
          </Typography>
          <Typography
            variant="h3"
            sx={{
              fontFamily: '"Red Hat Text", sans-serif',
              fontWeight: 700,
              fontSize: { xs: '1.75rem', md: '2.5rem' },
              lineHeight: 1.2,
              color: 'var(--c-on-surface)',
            }}
          >
            Choose a Cerulea division to begin
          </Typography>
          <Typography
            variant="body1"
            sx={{ color: 'var(--c-on-surface-variant)', lineHeight: 1.6 }}
          >
            Each division configures sensible network defaults, access controls, and compliance rules for your project. You can adjust every setting later in Step 1.
          </Typography>
        </Stack>

        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', lg: 'repeat(3, 1fr)' },
            gap: 3,
            alignItems: 'stretch',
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
                bgcolor: 'var(--c-surface-lowest)',
                borderColor: 'var(--c-outline-variant)',
                borderRadius: '12px',
              }}
            >
              <CardContent sx={{ p: 3, display: 'flex', flexDirection: 'column', gap: 2.5 }}>
                <Stack direction="row" alignItems="center" justifyContent="space-between">
                  <Box
                    sx={{
                      width: 44,
                      height: 44,
                      borderRadius: '12px',
                      bgcolor: div.accent,
                      color: div.accentText,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {div.icon}
                  </Box>
                  <Box
                    component="span"
                    sx={{
                      fontFamily: '"Source Code Pro", monospace',
                      fontSize: '0.75rem',
                      px: 1.25,
                      py: 0.5,
                      borderRadius: '6px',
                      bgcolor: 'var(--c-surface-container)',
                      color: 'var(--c-on-surface)',
                      fontWeight: 500,
                    }}
                  >
                    {div.href}
                  </Box>
                </Stack>

                <Box>
                  <Typography
                    variant="h5"
                    sx={{
                      fontFamily: '"Red Hat Text", sans-serif',
                      fontWeight: 600,
                      mb: 0.75,
                      color: 'var(--c-on-surface)',
                    }}
                  >
                    {div.title}
                  </Typography>
                  <Typography
                    variant="body2"
                    sx={{ color: 'var(--c-on-surface-variant)', lineHeight: 1.6 }}
                  >
                    {div.description}
                  </Typography>
                </Box>

                <Box
                  sx={{
                    p: 1.75,
                    borderRadius: '8px',
                    bgcolor: 'var(--c-surface-low)',
                    border: '1px solid var(--c-outline-variant)',
                  }}
                >
                  <Typography
                    variant="caption"
                    sx={{ fontWeight: 600, color: 'var(--c-on-surface)', display: 'block', mb: 0.5 }}
                  >
                    {div.explainerTitle}
                  </Typography>
                  <Typography
                    variant="caption"
                    sx={{ color: 'var(--c-on-surface-variant)', lineHeight: 1.5, display: 'block' }}
                  >
                    {div.explainerBody}
                  </Typography>
                </Box>
              </CardContent>

              <Box
                sx={{
                  px: 3,
                  pb: 3,
                  pt: 2,
                  borderTop: '1px solid var(--c-outline-variant)',
                }}
              >
                <Button
                  component={Link}
                  href={getDivisionHref(div)}
                  variant="contained"
                  fullWidth
                  endIcon={<ArrowForwardIcon sx={{ fontSize: 18 }} />}
                  sx={{
                    bgcolor: div.accent,
                    color: div.accentText,
                    '&:hover': { bgcolor: div.accent, opacity: 0.92 },
                    py: 1.15,
                    borderRadius: '8px',
                    fontWeight: 600,
                  }}
                >
                  Open {div.title}
                </Button>
              </Box>
            </Card>
          ))}
        </Box>

        {/* Screen 3: Plain-language helper footer */}
        <Box
          sx={{
            mt: 4,
            p: 2.5,
            borderRadius: '12px',
            bgcolor: 'var(--c-surface-low)',
            border: '1px solid var(--c-outline-variant)',
            display: 'flex',
            flexDirection: { xs: 'column', sm: 'row' },
            alignItems: { xs: 'flex-start', sm: 'center' },
            justifyContent: 'space-between',
            gap: 2,
          }}
        >
          <Typography variant="body2" sx={{ color: 'var(--c-on-surface-variant)' }}>
            Not sure which division fits? Start with <strong style={{ color: 'var(--c-on-surface)' }}>dApps</strong> for open user apps or{' '}
            <strong style={{ color: 'var(--c-on-surface)' }}>Enterprise</strong> for private team networks.
          </Typography>
          <Button
            component={Link}
            href={isStudioHost ? '/?step=1' : '/studio?step=1'}
            size="small"
            sx={{ flexShrink: 0, fontWeight: 600, color: 'var(--c-primary)' }}
          >
            Jump to Studio Step 1
          </Button>
        </Box>
      </Container>
    </Box>
  );
}
