'use client';

import { useState, useEffect } from 'react';
import {
  Box, Typography, Paper, Stack, Chip, Select, MenuItem, FormControl,
  InputLabel, CircularProgress, Alert,
} from '@mui/material';
import Grid from '@mui/material/GridLegacy';
import { alpha, useTheme } from '@mui/material/styles';
import FolderOpenIcon from '@mui/icons-material/FolderOpen';
import LayersIcon from '@mui/icons-material/Layers';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import MemoryIcon from '@mui/icons-material/Memory';
import ExtensionIcon from '@mui/icons-material/Extension';
import ShieldIcon from '@mui/icons-material/Shield';

interface Project {
  id: string;
  name: string;
  projectType: string;
  status: string;
}

interface Artefact {
  id: string;
  projectId: string;
  name: string;
  contractType: string;
  enabled: boolean;
  description: string | null;
  whyItExists: string | null;
  createdAt: string;
}

const SUBSTRATES = [
  {
    id: 'native',
    title: 'Native',
    badge: 'Active Default',
    color: '#10b981',
    icon: <ShieldIcon sx={{ fontSize: 20 }} />,
    summary: 'Runs Blueprint actions directly inside the Cerulea runtime with automatic Access Manifest derivation and parallel execution.',
    reason: 'Selected because it needs no bytecode translation and enforces every rule, role, and privacy policy natively.',
  },
  {
    id: 'wasm',
    title: 'WebAssembly',
    badge: 'Optional Artefact',
    color: '#8b5cf6',
    icon: <MemoryIcon sx={{ fontSize: 20 }} />,
    summary: 'Executes sandboxed WebAssembly modules under strict fuel metering when custom compute outside Blueprint primitives is required.',
    reason: 'Available when a project binds a compiled WebAssembly artefact to an action.',
  },
  {
    id: 'evm',
    title: 'Ethereum Virtual Machine',
    badge: 'Compatibility Artefact',
    color: '#4F46E5',
    icon: <ExtensionIcon sx={{ fontSize: 20 }} />,
    summary: 'Provides compatibility execution for existing Ethereum Virtual Machine bytecode artefacts bridged to the deployment.',
    reason: 'Available when migrating or interoperating with existing bytecode artefacts.',
  },
] as const;

function sanitizeArtefactKind(raw: string): string {
  const upper = raw.toUpperCase();
  if (upper.includes('WASM') || upper.includes('WEBASSEMBLY')) return 'WebAssembly';
  if (upper.includes('EVM') || upper.includes('BYTECODE')) return 'EVM Artefact';
  if (upper.includes('GOV')) return 'Governance';
  if (upper.includes('ACCESS') || upper.includes('ROLE')) return 'Access Policy';
  if (upper.includes('BRIDGE')) return 'Bridge';
  if (upper.includes('ORACLE')) return 'Feed';
  if (upper.includes('ASSET') || upper.includes('TOKEN') || upper.includes('ERC')) return 'Asset Module';
  return 'Native Module';
}

export default function ContractsPage() {
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';

  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [artefacts, setArtefacts] = useState<Artefact[]>([]);
  const [projectsLoading, setProjectsLoading] = useState(true);
  const [artefactsLoading, setArtefactsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/projects')
      .then((r) => r.json())
      .then((d) => {
        const list: Project[] = d.projects ?? d.data ?? [];
        setProjects(list);
        if (list.length > 0) setSelectedProjectId(list[0].id);
      })
      .catch(() => setError('Failed to load projects'))
      .finally(() => setProjectsLoading(false));
  }, []);

  useEffect(() => {
    if (!selectedProjectId) return;
    setArtefactsLoading(true);
    setError(null);
    fetch(`/api/projects/${selectedProjectId}/contracts`)
      .then((r) => r.json())
      .then((d) => setArtefacts(Array.isArray(d.contracts) ? d.contracts : []))
      .catch(() => setError('Failed to load execution artefacts'))
      .finally(() => setArtefactsLoading(false));
  }, [selectedProjectId]);

  const selectedProject = projects.find((p) => p.id === selectedProjectId);

  return (
    <Box sx={{ p: 4, maxWidth: 1120, mx: 'auto' }}>
      {/* Header */}
      <Box mb={4}>
        <Typography variant="overline" sx={{ color: 'primary.main', fontWeight: 800, letterSpacing: 1.5, fontSize: '0.62rem' }}>
          EXECUTION SUBSTRATE
        </Typography>
        <Typography
          variant="h4"
          fontWeight={900}
          sx={{
            background: `linear-gradient(135deg, ${isDark ? '#e0e7ff' : '#1e1b4b'} 0%, #a5b4fc 60%)`,
            WebkitBackgroundClip: 'text',
            WebkitTextFillColor: 'transparent',
            letterSpacing: -0.5,
            mt: 0.5,
          }}
        >
          Smart Contracts & Substrates
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75 }}>
          Inspect the execution substrate chosen by your project alongside any bound WebAssembly or Ethereum Virtual Machine artefacts.
        </Typography>
      </Box>

      {error && <Alert severity="error" sx={{ mb: 3, borderRadius: 2 }}>{error}</Alert>}

      {/* Project picker */}
      <Paper variant="outlined" sx={{ borderRadius: 3, mb: 4, p: 3 }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems={{ sm: 'center' }}>
          <FolderOpenIcon sx={{ color: 'primary.main', fontSize: 20, flexShrink: 0 }} />
          <Typography variant="subtitle2" fontWeight={700} flexShrink={0}>Select Project</Typography>
          {projectsLoading ? (
            <CircularProgress size={18} />
          ) : projects.length === 0 ? (
            <Typography variant="caption" color="text.secondary">No projects found. Create one in Studio.</Typography>
          ) : (
            <FormControl size="small" sx={{ minWidth: 280 }}>
              <InputLabel>Project</InputLabel>
              <Select
                value={selectedProjectId}
                label="Project"
                onChange={(e) => setSelectedProjectId(e.target.value)}
              >
                {projects.map((p) => (
                  <MenuItem key={p.id} value={p.id}>
                    <Stack direction="row" alignItems="center" spacing={1}>
                      <span>{p.name}</span>
                      <Chip label={p.status} size="small" sx={{ height: 18, fontSize: '0.62rem', fontWeight: 700 }} />
                    </Stack>
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          )}
          {selectedProject && (
            <Chip
              label={selectedProject.projectType === 'blockchain' ? 'Private Chain' : 'dApp'}
              size="small"
              sx={{
                fontWeight: 700,
                fontSize: '0.68rem',
                bgcolor: alpha(selectedProject.projectType === 'blockchain' ? '#8b5cf6' : '#4F46E5', 0.12),
                color: selectedProject.projectType === 'blockchain' ? '#8b5cf6' : '#4F46E5',
              }}
            />
          )}
        </Stack>
      </Paper>

      {/* Three Execution Substrates (STU-034 / STU-138) */}
      <Stack direction="row" alignItems="center" spacing={1} mb={2}>
        <LayersIcon sx={{ fontSize: 18, color: 'primary.main' }} />
        <Typography variant="subtitle1" fontWeight={800}>Execution Substrates</Typography>
      </Stack>
      <Grid container spacing={2.5} mb={4}>
        {SUBSTRATES.map((sub) => {
          const isSelected = sub.id === 'native';
          return (
            <Grid key={sub.id} xs={12} md={4}>
              <Paper
                variant="outlined"
                sx={{
                  p: 3,
                  height: '100%',
                  borderRadius: 3,
                  borderColor: isSelected ? alpha(sub.color, 0.5) : 'divider',
                  bgcolor: isSelected ? alpha(sub.color, 0.05) : 'background.paper',
                }}
              >
                <Stack direction="row" alignItems="center" justifyContent="space-between" mb={1.5}>
                  <Box
                    sx={{
                      width: 36,
                      height: 36,
                      borderRadius: 2,
                      bgcolor: alpha(sub.color, 0.12),
                      color: sub.color,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {sub.icon}
                  </Box>
                  <Chip
                    icon={isSelected ? <CheckCircleIcon sx={{ fontSize: 14, color: `${sub.color} !important` }} /> : undefined}
                    label={isSelected ? 'Selected' : sub.badge}
                    size="small"
                    sx={{
                      height: 22,
                      fontSize: '0.64rem',
                      fontWeight: 700,
                      bgcolor: alpha(sub.color, 0.12),
                      color: sub.color,
                    }}
                  />
                </Stack>
                <Typography variant="subtitle1" fontWeight={800} gutterBottom>{sub.title}</Typography>
                <Typography variant="body2" color="text.secondary" sx={{ fontSize: '0.82rem', mb: 1.5 }}>
                  {sub.summary}
                </Typography>
                <Typography variant="caption" color="text.disabled" sx={{ display: 'block', lineHeight: 1.45 }}>
                  {sub.reason}
                </Typography>
              </Paper>
            </Grid>
          );
        })}
      </Grid>

      {/* WebAssembly & Ethereum Virtual Machine Artefacts */}
      <Stack direction="row" alignItems="center" justifyContent="space-between" mb={2}>
        <Typography variant="subtitle1" fontWeight={800}>Bound Execution Artefacts</Typography>
        <Chip label={`${artefacts.length} artefact${artefacts.length === 1 ? '' : 's'}`} size="small" sx={{ fontWeight: 700, fontSize: '0.68rem' }} />
      </Stack>

      {artefactsLoading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
          <CircularProgress size={24} />
        </Box>
      ) : artefacts.length === 0 ? (
        <Paper variant="outlined" sx={{ borderRadius: 3, p: 5, textAlign: 'center', borderStyle: 'dashed' }}>
          <Typography variant="body2" fontWeight={700} gutterBottom>
            No external WebAssembly or Ethereum Virtual Machine artefacts bound
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {selectedProject ? `${selectedProject.name} runs on the Native Blueprint substrate.` : 'Select a project to inspect its execution substrate and bound artefacts.'}
          </Typography>
        </Paper>
      ) : (
        <Grid container spacing={2.5}>
          {artefacts.map((art) => (
            <Grid key={art.id} xs={12} sm={6} md={4}>
              <Paper variant="outlined" sx={{ p: 2.5, borderRadius: 3, height: '100%' }}>
                <Stack direction="row" alignItems="center" justifyContent="space-between" mb={1}>
                  <Chip
                    label={sanitizeArtefactKind(art.contractType)}
                    size="small"
                    sx={{ height: 20, fontSize: '0.64rem', fontWeight: 700, bgcolor: alpha('#4F46E5', 0.1), color: '#4F46E5' }}
                  />
                  <Chip
                    label={art.enabled ? 'Enabled' : 'Disabled'}
                    size="small"
                    sx={{
                      height: 20,
                      fontSize: '0.62rem',
                      fontWeight: 700,
                      bgcolor: alpha(art.enabled ? '#10b981' : '#6b7db3', 0.12),
                      color: art.enabled ? '#10b981' : '#6b7db3',
                    }}
                  />
                </Stack>
                <Typography variant="subtitle2" fontWeight={800} gutterBottom>{art.name}</Typography>
                {art.description && (
                  <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1 }}>
                    {art.description}
                  </Typography>
                )}
                {art.whyItExists && (
                  <Typography variant="caption" color="text.disabled" sx={{ display: 'block' }}>
                    {art.whyItExists}
                  </Typography>
                )}
              </Paper>
            </Grid>
          ))}
        </Grid>
      )}
    </Box>
  );
}
