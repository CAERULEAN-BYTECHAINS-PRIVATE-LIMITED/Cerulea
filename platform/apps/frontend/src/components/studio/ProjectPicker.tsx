'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Container,
  Stack,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import AppsIcon from '@mui/icons-material/Apps';
import AccountTreeIcon from '@mui/icons-material/AccountTree';
import { useSession } from 'next-auth/react';
import type { Division } from '@/lib/division';

export interface PickerProject {
  id: string;
  name: string;
  description?: string;
  projectType?: 'dapp' | 'blockchain';
  status?: string;
  updatedAt?: string;
  createdAt?: string;
}

function formatStatusBadge(status?: string): {
  label: 'Live' | 'Deploying' | 'Draft' | 'Failed';
  bg: string;
  fg: string;
  dot?: string;
} {
  const s = (status || '').toLowerCase();
  if (s === 'live' || s === 'deployed' || s === 'active') {
    return { label: 'Live', bg: '#145D00', fg: '#FFFFFF', dot: '#30B700' };
  }
  if (s === 'deploying' || s === 'building') {
    return { label: 'Deploying', bg: '#FFCF20', fg: '#231A00', dot: '#735C00' };
  }
  if (s === 'failed' || s === 'error') {
    return { label: 'Failed', bg: '#FFDAD6', fg: '#93000A' };
  }
  return { label: 'Draft', bg: 'var(--c-surface-high)', fg: 'var(--c-on-surface)' };
}

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

interface ProjectPickerProps {
  division: Division | null;
  onOpenProject: (projectId: string) => void;
  onStartNewProject: (presetTrack?: 'dapp' | 'blockchain') => void;
}

export default function ProjectPicker({
  division,
  onOpenProject,
  onStartNewProject,
}: ProjectPickerProps) {
  const { data: session } = useSession();
  const [projects, setProjects] = useState<PickerProject[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const query = division ? `?division=${encodeURIComponent(division)}` : '';
    fetch(`/api/projects${query}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active) return;
        const list = Array.isArray(data?.projects)
          ? data.projects
          : Array.isArray(data)
          ? data
          : [];
        setProjects(list);
      })
      .catch(() => {
        if (active) setProjects([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [division]);

  const firstName = session?.user?.name?.split(' ')[0] || 'Builder';
  const divisionLabel = division === 'govt' ? 'Government' : division === 'enterprise' ? 'Enterprise' : division === 'dapps' ? 'dApps' : 'All Workspaces';
  const divisionsBackHref =
    typeof window !== 'undefined' && window.location.hostname.startsWith('studio.') ? '/' : '/?studio=1';

  return (
    <Box sx={{ minHeight: 'calc(100vh - 64px)', py: { xs: 4, md: 6 }, bgcolor: 'var(--c-surface)' }}>
      <Container maxWidth="lg">
        {/* Stitch Page Header + New Project Action */}
        <Stack
          direction={{ xs: 'column', md: 'row' }}
          justifyContent="space-between"
          alignItems={{ xs: 'flex-start', md: 'center' }}
          spacing={2}
          mb={4}
        >
          <Stack spacing={0.75}>
            <Stack direction="row" spacing={1} alignItems="center">
              <Button
                component={Link}
                href={divisionsBackHref}
                size="small"
                startIcon={<ArrowBackIcon sx={{ fontSize: 16 }} />}
                sx={{ color: 'var(--c-primary)', px: 0.5, minWidth: 0, fontWeight: 600 }}
              >
                Divisions
              </Button>
              <Typography variant="caption" sx={{ color: 'var(--c-outline)' }}>/</Typography>
              <Typography variant="caption" sx={{ color: 'var(--c-on-surface-variant)', fontWeight: 600 }}>
                {divisionLabel}
              </Typography>
            </Stack>

            <Typography
              variant="h4"
              sx={{
                fontFamily: '"Red Hat Text", sans-serif',
                fontWeight: 700,
                color: 'var(--c-on-surface)',
              }}
            >
              Your Projects
            </Typography>
            <Typography variant="body2" sx={{ color: 'var(--c-on-surface-variant)' }}>
              {getGreeting()}, {firstName}. Resume an existing build in Studio or start a new dApp or private blockchain.
            </Typography>
          </Stack>

          <Button
            variant="contained"
            size="medium"
            startIcon={<AddIcon />}
            onClick={() => onStartNewProject()}
            sx={{
              bgcolor: 'var(--c-primary)',
              color: 'var(--c-on-primary)',
              borderRadius: '8px',
              px: 2.5,
              py: 1,
              fontWeight: 600,
            }}
          >
            New Project
          </Button>
        </Stack>

        {loading ? (
          <Box sx={{ display: 'grid', placeItems: 'center', py: 10 }}>
            <CircularProgress />
          </Box>
        ) : projects.length === 0 ? (
          /* STU-014: Empty state shows two cards, dApp and Private Blockchain */
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: '1fr', md: 'repeat(2, 1fr)' },
              gap: 3,
              maxWidth: 880,
              mx: 'auto',
              pt: 2,
            }}
          >
            {division !== 'govt' && (
              <Card
                variant="outlined"
                sx={{
                  borderRadius: '12px',
                  bgcolor: 'var(--c-surface-lowest)',
                  borderColor: 'var(--c-outline-variant)',
                  cursor: 'pointer',
                  transition: 'border-color 120ms ease-out',
                  '&:hover': { borderColor: '#004AAD' },
                }}
                onClick={() => onStartNewProject('dapp')}
              >
                <CardContent sx={{ p: 4 }}>
                  <AppsIcon sx={{ fontSize: 36, mb: 2, color: '#004AAD' }} />
                  <Typography variant="h5" sx={{ fontFamily: '"Red Hat Text", sans-serif', fontWeight: 700 }} gutterBottom>
                    dApp
                  </Typography>
                  <Typography variant="body2" sx={{ color: 'var(--c-on-surface-variant)', mb: 3, lineHeight: 1.6 }}>
                    A decentralised application running on the Cerulea public-access chain or a private option, built from the 12-section Blueprint.
                  </Typography>
                  <Button variant="contained" fullWidth sx={{ borderRadius: '8px', fontWeight: 600 }}>
                    New dApp Project
                  </Button>
                </CardContent>
              </Card>
            )}

            <Card
              variant="outlined"
              sx={{
                borderRadius: '12px',
                bgcolor: 'var(--c-surface-lowest)',
                borderColor: 'var(--c-outline-variant)',
                cursor: 'pointer',
                transition: 'border-color 120ms ease-out',
                '&:hover': { borderColor: '#004AAD' },
              }}
              onClick={() => onStartNewProject('blockchain')}
            >
              <CardContent sx={{ p: 4 }}>
                <AccountTreeIcon sx={{ fontSize: 36, mb: 2, color: '#004AAD' }} />
                <Typography variant="h5" sx={{ fontFamily: '"Red Hat Text", sans-serif', fontWeight: 700 }} gutterBottom>
                  Private Blockchain
                </Typography>
                <Typography variant="body2" sx={{ color: 'var(--c-on-surface-variant)', mb: 3, lineHeight: 1.6 }}>
                  A dedicated private Blockchain network governed by the Dynamic Consensus Framework with organisation roles and custody proofs.
                </Typography>
                <Button variant="contained" fullWidth sx={{ borderRadius: '8px', fontWeight: 600 }}>
                  New Private Blockchain Project
                </Button>
              </CardContent>
            </Card>
          </Box>
        ) : (
          /* STU-013: Stitch Projects Grid */
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: '1fr', md: 'repeat(2, 1fr)', lg: 'repeat(3, 1fr)' },
              gap: 3,
              alignItems: 'stretch',
            }}
          >
            {projects.map((proj) => {
              const badge = formatStatusBadge(proj.status);
              const typeLabel = proj.projectType === 'blockchain' ? 'Private Blockchain' : 'dApp';
              const updatedText = proj.updatedAt || proj.createdAt;
              return (
                <Card
                  key={proj.id}
                  variant="outlined"
                  sx={{
                    borderRadius: '12px',
                    bgcolor: 'var(--c-surface-lowest)',
                    borderColor: 'var(--c-outline-variant)',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                  }}
                >
                  <CardContent sx={{ p: 3, display: 'flex', flexDirection: 'column', gap: 1.75 }}>
                    <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
                      <Box
                        component="span"
                        role="status"
                        sx={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 0.75,
                          px: 1.25,
                          py: 0.35,
                          borderRadius: '9999px',
                          bgcolor: badge.bg,
                          color: badge.fg,
                          fontSize: '0.6875rem',
                          fontWeight: 600,
                        }}
                      >
                        {badge.dot && (
                          <Box component="span" sx={{ width: 6, height: 6, borderRadius: '9999px', bgcolor: badge.dot }} />
                        )}
                        {badge.label}
                      </Box>
                      <Chip
                        label={typeLabel}
                        size="small"
                        sx={{
                          borderRadius: '6px',
                          bgcolor: 'var(--c-surface-container)',
                          color: 'var(--c-on-surface-variant)',
                          fontSize: '0.6875rem',
                          fontWeight: 600,
                        }}
                      />
                    </Stack>

                    <Box>
                      <Typography
                        variant="h6"
                        noWrap
                        sx={{ fontFamily: '"Red Hat Text", sans-serif', fontWeight: 600, color: 'var(--c-on-surface)' }}
                      >
                        {proj.name}
                      </Typography>
                      {updatedText && (
                        <Typography
                          variant="caption"
                          sx={{ color: 'var(--c-on-surface-variant)', fontVariantNumeric: 'tabular-nums', display: 'block' }}
                        >
                          Updated {new Date(updatedText).toLocaleDateString()}
                        </Typography>
                      )}
                    </Box>

                    <Typography variant="body2" sx={{ color: 'var(--c-on-surface-variant)', minHeight: 42, lineHeight: 1.55 }}>
                      {proj.description || 'No description provided yet.'}
                    </Typography>
                  </CardContent>

                  <Box
                    sx={{
                      px: 3,
                      pb: 2.5,
                      pt: 2,
                      borderTop: '1px solid var(--c-outline-variant)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 1,
                    }}
                  >
                    <Typography variant="caption" sx={{ fontWeight: 600, color: 'var(--c-primary)' }}>
                      {divisionLabel}
                    </Typography>
                    <Button
                      variant="contained"
                      size="small"
                      onClick={() => onOpenProject(proj.id)}
                      sx={{
                        bgcolor: 'var(--c-primary)',
                        color: 'var(--c-on-primary)',
                        borderRadius: '8px',
                        px: 2,
                        py: 0.75,
                        fontWeight: 600,
                      }}
                    >
                      Open in Studio
                    </Button>
                  </Box>
                </Card>
              );
            })}

            {/* Screen 4: New Project Tile */}
            <Card
              variant="outlined"
              onClick={() => onStartNewProject()}
              sx={{
                borderRadius: '12px',
                border: '2px dashed var(--c-outline-variant)',
                bgcolor: 'var(--c-surface-low)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                textAlign: 'center',
                minHeight: 240,
                p: 3,
                cursor: 'pointer',
                transition: 'border-color 120ms ease-out',
                '&:hover': { borderColor: 'var(--c-primary)', bgcolor: 'var(--c-surface-container)' },
              }}
            >
              <Stack alignItems="center" spacing={1.5}>
                <Box
                  sx={{
                    width: 48,
                    height: 48,
                    borderRadius: '9999px',
                    bgcolor: 'var(--c-primary)',
                    color: 'var(--c-on-primary)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <AddIcon sx={{ fontSize: 24 }} />
                </Box>
                <Typography variant="subtitle1" sx={{ fontFamily: '"Red Hat Text", sans-serif', fontWeight: 600 }}>
                  New Project
                </Typography>
                <Typography variant="caption" sx={{ color: 'var(--c-on-surface-variant)' }}>
                  Describe it, browse templates, or start fresh
                </Typography>
              </Stack>
            </Card>
          </Box>
        )}
      </Container>
    </Box>
  );
}
