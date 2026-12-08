'use client';

import React, { useEffect, useState } from 'react';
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
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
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

function formatStatusLabel(status?: string): {
  label: 'Live' | 'Deploying' | 'Draft' | 'Failed';
  color: 'success' | 'info' | 'default' | 'error';
} {
  const s = (status || '').toLowerCase();
  if (s === 'live' || s === 'deployed' || s === 'active') return { label: 'Live', color: 'success' };
  if (s === 'deploying' || s === 'building') return { label: 'Deploying', color: 'info' };
  if (s === 'failed' || s === 'error') return { label: 'Failed', color: 'error' };
  return { label: 'Draft', color: 'default' };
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

  return (
    <Box sx={{ minHeight: 'calc(100vh - 64px)', py: 6, bgcolor: 'background.default' }}>
      <Container maxWidth="lg">
        {/* Header with brand logo, greeting, and New Project button (STU-013) */}
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          justifyContent="space-between"
          alignItems={{ xs: 'flex-start', sm: 'center' }}
          spacing={2}
          mb={5}
        >
          <Stack spacing={1}>
            <Stack direction="row" spacing={1.5} alignItems="center">
              <Box
                component="img"
                src="/brand/cerulea-logo.svg"
                alt="Cerulea"
                sx={{ height: 28, width: 'auto' }}
                onError={(e: React.SyntheticEvent<HTMLImageElement>) => {
                  e.currentTarget.style.display = 'none';
                }}
              />
              {division && (
                <Chip
                  label={division.toUpperCase()}
                  size="small"
                  color="primary"
                  variant="outlined"
                  sx={{ fontWeight: 700 }}
                />
              )}
            </Stack>
            <Typography variant="h4" fontWeight={900}>
              {getGreeting()}, {firstName}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Select a project to continue in Cerulea Studio or start a new one.
            </Typography>
          </Stack>

          <Button
            variant="contained"
            size="large"
            startIcon={<AddIcon />}
            onClick={() => onStartNewProject()}
            sx={{ borderRadius: 999, px: 3, fontWeight: 700 }}
          >
            New Project
          </Button>
        </Stack>

        {loading ? (
          <Box sx={{ display: 'grid', placeItems: 'center', py: 10 }}>
            <CircularProgress />
          </Box>
        ) : projects.length === 0 ? (
          /* STU-014: Empty state shows two cards, dApp and Private Blockchain, without external protocol tags */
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
                  borderRadius: 3,
                  cursor: 'pointer',
                  transition: 'border-color 0.2s, transform 0.2s',
                  '&:hover': { borderColor: 'primary.main', transform: 'translateY(-2px)' },
                }}
                onClick={() => onStartNewProject('dapp')}
              >
                <CardContent sx={{ p: 4 }}>
                  <AppsIcon color="primary" sx={{ fontSize: 40, mb: 2 }} />
                  <Typography variant="h5" fontWeight={800} gutterBottom>
                    dApp
                  </Typography>
                  <Typography variant="body2" color="text.secondary" mb={3}>
                    A decentralised application running on the Cerulea public-access chain or a private option, built from the 12-section Blueprint.
                  </Typography>
                  <Button variant="contained" fullWidth sx={{ fontWeight: 700 }}>
                    New dApp Project
                  </Button>
                </CardContent>
              </Card>
            )}

            <Card
              variant="outlined"
              sx={{
                borderRadius: 3,
                cursor: 'pointer',
                transition: 'border-color 0.2s, transform 0.2s',
                '&:hover': { borderColor: 'primary.main', transform: 'translateY(-2px)' },
              }}
              onClick={() => onStartNewProject('blockchain')}
            >
              <CardContent sx={{ p: 4 }}>
                <AccountTreeIcon color="primary" sx={{ fontSize: 40, mb: 2 }} />
                <Typography variant="h5" fontWeight={800} gutterBottom>
                  Private Blockchain
                </Typography>
                <Typography variant="body2" color="text.secondary" mb={3}>
                  A dedicated private Blockchain network governed by the Dynamic Consensus Framework with organisation roles and custody proofs.
                </Typography>
                <Button variant="contained" fullWidth sx={{ fontWeight: 700 }}>
                  New Private Blockchain Project
                </Button>
              </CardContent>
            </Card>
          </Box>
        ) : (
          /* STU-013: Division projects as cards + New Project tile */
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', md: 'repeat(3, 1fr)' },
              gap: 3,
            }}
          >
            {projects.map((proj) => {
              const status = formatStatusLabel(proj.status);
              const typeLabel = proj.projectType === 'blockchain' ? 'Private Blockchain' : 'dApp';
              const updatedText = proj.updatedAt || proj.createdAt;
              return (
                <Card
                  key={proj.id}
                  variant="outlined"
                  sx={{
                    borderRadius: 3,
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                  }}
                >
                  <CardContent sx={{ p: 3 }}>
                    <Stack direction="row" justifyContent="space-between" alignItems="center" mb={1.5} spacing={1}>
                      <Chip label={status.label} color={status.color} size="small" sx={{ fontWeight: 700 }} />
                      <Chip label={typeLabel} size="small" variant="outlined" sx={{ fontWeight: 600 }} />
                    </Stack>
                    <Typography variant="h6" fontWeight={800} gutterBottom noWrap>
                      {proj.name}
                    </Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ mb: 2, minHeight: 40 }}>
                      {proj.description || 'No description provided yet.'}
                    </Typography>
                    {updatedText && (
                      <Typography variant="caption" color="text.secondary" display="block">
                        Updated {new Date(updatedText).toLocaleDateString()}
                      </Typography>
                    )}
                  </CardContent>
                  <Box sx={{ px: 3, pb: 3 }}>
                    <Button
                      variant="outlined"
                      fullWidth
                      endIcon={<OpenInNewIcon fontSize="small" />}
                      onClick={() => onOpenProject(proj.id)}
                      sx={{ fontWeight: 700 }}
                    >
                      Open in Studio
                    </Button>
                  </Box>
                </Card>
              );
            })}

            {/* New Project Tile (STU-013) */}
            <Card
              variant="outlined"
              onClick={() => onStartNewProject()}
              sx={{
                borderRadius: 3,
                borderStyle: 'dashed',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: 220,
                cursor: 'pointer',
                '&:hover': { borderColor: 'primary.main', bgcolor: 'action.hover' },
              }}
            >
              <Stack alignItems="center" spacing={1}>
                <AddIcon color="primary" sx={{ fontSize: 36 }} />
                <Typography variant="subtitle1" fontWeight={700}>
                  New Project
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  Describe it, Browse it, or Start fresh
                </Typography>
              </Stack>
            </Card>
          </Box>
        )}
      </Container>
    </Box>
  );
}
