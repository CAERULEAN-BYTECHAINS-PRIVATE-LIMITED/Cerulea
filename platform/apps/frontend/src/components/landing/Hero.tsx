'use client';

import Link from 'next/link';
import { Box, Button, Chip, Container, Stack, Typography } from '@mui/material';

export default function Hero() {
  return (
    <Box
      sx={{
        position: 'relative',
        overflow: 'hidden',
        bgcolor: 'var(--c-surface)',
        borderBottom: '1px solid var(--c-outline-variant)',
      }}
    >
      <Container sx={{ position: 'relative', zIndex: 2, py: { xs: 10, md: 14 } }}>
        <Stack spacing={3} sx={{ maxWidth: 880 }}>
          <Box>
            <Chip
              label="AI-First · No-Code · Dual Chains"
              size="small"
              sx={{
                bgcolor: 'var(--c-surface-container)',
                color: 'var(--c-primary)',
                fontWeight: 600,
                border: '1px solid var(--c-outline-variant)',
              }}
            />
          </Box>
          <Typography
            variant="h1"
            sx={{
              fontFamily: '"Red Hat Text", sans-serif',
              fontWeight: 700,
              fontSize: { xs: '2.25rem', md: '3.5rem' },
              lineHeight: 1.1,
              color: 'var(--c-on-surface)',
            }}
          >
            Build blockchain apps{' '}
            <Box component="span" sx={{ color: '#004AAD' }}>
              without running a chain
            </Box>
            .
          </Typography>
          <Typography
            variant="h6"
            sx={{
              maxWidth: 720,
              color: 'var(--c-on-surface-variant)',
              fontWeight: 400,
              lineHeight: 1.6,
            }}
          >
            Design models, flows, and policies visually. Simulate chain behavior instantly.
            Deploy a real runtime in minutes with no infrastructure grind.
          </Typography>

          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ pt: 1 }}>
            <Button
              component={Link}
              href="/?studio=1"
              variant="contained"
              size="large"
              sx={{
                bgcolor: '#004AAD',
                color: '#FFFFFF',
                borderRadius: '8px',
                px: 3,
                py: 1.25,
                fontWeight: 600,
                '&:hover': { bgcolor: '#00357F' },
              }}
            >
              Open Cerulea Studio
            </Button>
            <Button
              component={Link}
              href="/dashboard"
              variant="outlined"
              size="large"
              sx={{
                borderRadius: '8px',
                px: 3,
                py: 1.25,
                fontWeight: 600,
                borderColor: 'var(--c-outline-variant)',
                color: 'var(--c-on-surface)',
              }}
            >
              View Dashboard
            </Button>
            <Button
              component={Link}
              href="/pricing"
              variant="text"
              size="large"
              sx={{
                borderRadius: '8px',
                px: 2.5,
                py: 1.25,
                fontWeight: 600,
                color: 'var(--c-primary)',
              }}
            >
              Pricing
            </Button>
          </Stack>
        </Stack>
      </Container>
    </Box>
  );
}
