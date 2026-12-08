'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Box, Typography, Paper, Button, Stack, Chip,
  TextField, MenuItem, Select, FormControl, InputLabel,
  InputAdornment, Table, TableHead, TableRow, TableCell, TableBody,
  Dialog, DialogTitle, DialogContent, DialogActions,
} from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';
import AddIcon from '@mui/icons-material/Add';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import CloseIcon from '@mui/icons-material/Close';
import { useDashboardProject } from '@/context/DashboardProjectContext';
import { DashboardStatePanel } from '@/components/dashboard/DashboardStatePanel';

type Project = {
  id: string;
  name: string;
  slug: string;
  status: string;
  projectType: string;
  division?: string;
  currentStep?: number;
  createdAt: string;
  updatedAt?: string;
};

const STATUS_COLOR: Record<string, 'success' | 'warning' | 'default' | 'error' | 'info'> = {
  active: 'success',
  deployed: 'success',
  deploying: 'warning',
  draft: 'default',
  closed: 'default',
  failed: 'error',
};

function getStudioUrl(project: Project) {
  const isLocal = typeof window !== 'undefined' && window.location.hostname.includes('localhost');
  const base = isLocal ? 'http://studio.localhost:3000' : 'https://studio.cerulea.app';
  const divQuery = project.division ? `&division=${encodeURIComponent(project.division)}` : '';
  return `${base}/?project=${project.id}${divQuery}`;
}

export default function ProjectsPage() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [closeTarget, setCloseTarget] = useState<Project | null>(null);
  const [closing, setClosing] = useState(false);

  const { refreshProjects } = useDashboardProject();

  const loadProjects = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/projects', { cache: 'no-store' });
      if (!res.ok) {
        setError('Failed to load projects');
        return;
      }
      const j = await res.json();
      setProjects(j.projects || []);
    } catch {
      setError('Failed to connect to Cerulea APIs');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProjects();
  }, [loadProjects]);

  const handleCloseProject = async () => {
    if (!closeTarget) return;
    setClosing(true);
    try {
      // STU-133: Close keeps every version readable (updates status to closed rather than destroying versions)
      const res = await fetch(`/api/projects/${closeTarget.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'closed' }),
      });
      if (res.ok) {
        setProjects((prev) => prev.map((p) => (p.id === closeTarget.id ? { ...p, status: 'closed' } : p)));
        setCloseTarget(null);
        await refreshProjects();
      } else {
        setError('Failed to close project');
      }
    } catch {
      setError('Failed to close project');
    } finally {
      setClosing(false);
    }
  };

  const filtered = projects.filter((p) => {
    const matchSearch =
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      p.slug.toLowerCase().includes(search.toLowerCase());
    const matchType = typeFilter === 'all' || p.projectType === typeFilter;
    const matchStatus = statusFilter === 'all' || p.status === statusFilter;
    return matchSearch && matchType && matchStatus;
  });

  return (
    <Box sx={{ p: { xs: 2.5, md: 4 }, maxWidth: 1240 }}>
      <Stack direction={{ xs: 'column', sm: 'row' }} alignItems={{ sm: 'center' }} justifyContent="space-between" mb={3} gap={2}>
        <Box>
          <Typography variant="overline" fontWeight={800} color="primary.main" sx={{ letterSpacing: 1 }}>
            WORKSPACE
          </Typography>
          <Typography variant="h4" fontWeight={900}>
            Projects
          </Typography>
        </Box>
        <Button
          variant="contained"
          startIcon={<AddIcon />}
          onClick={() => {
            const isLocal = window.location.hostname.includes('localhost');
            window.location.href = isLocal ? 'http://studio.localhost:3000' : 'https://studio.cerulea.app';
          }}
          sx={{ borderRadius: 999, px: 3, fontWeight: 800 }}
        >
          New Project
        </Button>
      </Stack>

      {/* Filter Bar */}
      <Paper variant="outlined" sx={{ p: 2, mb: 3, borderRadius: 3 }}>
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} alignItems={{ md: 'center' }}>
          <TextField
            size="small"
            placeholder="Search projects..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            sx={{ flex: 1 }}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon fontSize="small" />
                </InputAdornment>
              ),
            }}
          />
          <FormControl size="small" sx={{ minWidth: 140 }}>
            <InputLabel>Type</InputLabel>
            <Select label="Type" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
              <MenuItem value="all">All Types</MenuItem>
              <MenuItem value="dapp">dApp</MenuItem>
              <MenuItem value="blockchain">Blockchain</MenuItem>
            </Select>
          </FormControl>
          <FormControl size="small" sx={{ minWidth: 140 }}>
            <InputLabel>Status</InputLabel>
            <Select label="Status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <MenuItem value="all">All Statuses</MenuItem>
              <MenuItem value="active">Live</MenuItem>
              <MenuItem value="draft">Draft</MenuItem>
              <MenuItem value="closed">Closed</MenuItem>
            </Select>
          </FormControl>
          <Chip label={`${filtered.length} shown`} size="small" variant="outlined" />
        </Stack>
      </Paper>

      <DashboardStatePanel
        loading={loading}
        error={error}
        fixHint="Verify Cerulea APIs is running and try Read again."
        onRetry={() => void loadProjects()}
        empty={filtered.length === 0}
        emptyTitle="No matching projects"
        emptyDescription="Create a new project in Studio or adjust your filters."
        action={
          <Button
            variant="contained"
            startIcon={<AddIcon />}
            onClick={() => {
              const isLocal = window.location.hostname.includes('localhost');
              window.location.href = isLocal ? 'http://studio.localhost:3000' : 'https://studio.cerulea.app';
            }}
          >
            New Project
          </Button>
        }
      >
        <Paper variant="outlined" sx={{ borderRadius: 3, overflow: 'hidden' }}>
          <Table>
            <TableHead>
              <TableRow>
                <TableCell sx={{ fontWeight: 800 }}>Project</TableCell>
                <TableCell sx={{ fontWeight: 800 }}>Type</TableCell>
                <TableCell sx={{ fontWeight: 800 }}>Status</TableCell>
                <TableCell sx={{ fontWeight: 800 }}>Readiness</TableCell>
                <TableCell sx={{ fontWeight: 800 }}>Updated</TableCell>
                <TableCell align="right" sx={{ fontWeight: 800 }}>Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {filtered.map((p) => {
                const readinessLabel =
                  p.status === 'active' || p.status === 'deployed'
                    ? 'Ready (Live)'
                    : `Step ${Math.min(6, (p.currentStep ?? 0) + 1)} of 6`;
                return (
                  <TableRow key={p.id} hover>
                    <TableCell>
                      <Typography variant="subtitle2" fontWeight={700}>{p.name}</Typography>
                      <Typography variant="caption" color="text.secondary">{p.slug}</Typography>
                    </TableCell>
                    <TableCell>
                      <Chip size="small" label={p.projectType === 'blockchain' ? 'Blockchain' : 'dApp'} variant="outlined" />
                    </TableCell>
                    <TableCell>
                      <Chip size="small" label={p.status} color={STATUS_COLOR[p.status] ?? 'default'} />
                    </TableCell>
                    <TableCell>
                      <Typography variant="caption" fontWeight={600}>{readinessLabel}</Typography>
                    </TableCell>
                    <TableCell>
                      <Typography variant="caption" color="text.secondary">
                        {new Date(p.updatedAt || p.createdAt).toLocaleDateString()}
                      </Typography>
                    </TableCell>
                    <TableCell align="right">
                      <Stack direction="row" spacing={1} justifyContent="flex-end">
                        <Button
                          size="small"
                          variant="outlined"
                          endIcon={<OpenInNewIcon fontSize="small" />}
                          onClick={() => {
                            window.location.href = getStudioUrl(p);
                          }}
                        >
                          Open
                        </Button>
                        {p.status !== 'closed' && (
                          <Button
                            size="small"
                            color="warning"
                            variant="text"
                            startIcon={<CloseIcon fontSize="small" />}
                            onClick={() => setCloseTarget(p)}
                          >
                            Close
                          </Button>
                        )}
                      </Stack>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Paper>
      </DashboardStatePanel>

      <Dialog open={!!closeTarget} onClose={() => !closing && setCloseTarget(null)} maxWidth="xs" fullWidth>
        <DialogTitle fontWeight={800}>Close Project</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary">
            Closing <b>{closeTarget?.name}</b> marks it closed while keeping every Blueprint version and snapshot readable.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCloseTarget(null)} disabled={closing}>Cancel</Button>
          <Button variant="contained" color="warning" onClick={handleCloseProject} disabled={closing}>
            {closing ? 'Closing…' : 'Close Project'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
