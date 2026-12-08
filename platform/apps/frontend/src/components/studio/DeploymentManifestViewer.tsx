'use client';

import React, { useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Divider,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';
import DownloadIcon from '@mui/icons-material/Download';
import LinkIcon from '@mui/icons-material/Link';
import PsychologyIcon from '@mui/icons-material/Psychology';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import {
  compareManifests,
  exportManifestWordAndData,
  runIntentReconciliation,
  type IntentFlag,
  type UnifiedDeploymentManifest,
} from '@/lib/deployment-manifest-engine';

export interface ManifestVersionOption {
  id: string;
  label: string;
  manifest: UnifiedDeploymentManifest;
}

export default function DeploymentManifestViewer({
  manifest,
  previousVersions = [],
  onNavigateSource,
}: {
  manifest: UnifiedDeploymentManifest;
  previousVersions?: ManifestVersionOption[];
  onNavigateSource?: (step: number, screen: string, item: string) => void;
}) {
  const [view, setView] = useState<'summary' | 'atomic' | 'comparison'>('summary');
  const [search, setSearch] = useState('');
  const [compareVersionId, setCompareVersionId] = useState<string>(previousVersions[0]?.id ?? '');
  const [intentFlags, setIntentFlags] = useState<IntentFlag[] | null>(null);
  const [reconciling, setReconciling] = useState(false);

  const filteredGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return manifest.groups;
    return manifest.groups
      .map((g) => ({
        ...g,
        items: g.items.filter(
          (item) =>
            g.label.toLowerCase().includes(q) ||
            item.title.toLowerCase().includes(q) ||
            item.detail.toLowerCase().includes(q) ||
            item.sourceScreen.toLowerCase().includes(q),
        ),
      }))
      .filter((g) => g.items.length > 0);
  }, [manifest.groups, search]);

  const selectedPrev = useMemo(
    () => previousVersions.find((v) => v.id === compareVersionId)?.manifest ?? previousVersions[0]?.manifest ?? null,
    [previousVersions, compareVersionId],
  );

  const diffs = useMemo(() => compareManifests(manifest, selectedPrev), [manifest, selectedPrev]);

  const handleReconcile = async () => {
    setReconciling(true);
    const flags = await runIntentReconciliation(manifest);
    setIntentFlags(flags);
    setReconciling(false);
  };

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
      {/* Header & View Switcher (STU-107, STU-123) */}
      <Stack direction={{ xs: 'column', sm: 'row' }} alignItems={{ sm: 'center' }} justifyContent="space-between" gap={1}>
        <Box>
          <Typography variant="subtitle2" fontWeight={800}>
            DEPLOYMENT MANIFEST
          </Typography>
          <Typography variant="caption" color="text.secondary">
            Hash: {manifest.blueprintHash.slice(0, 14)} · {manifest.groups.length} groups
          </Typography>
        </Box>

        <Stack direction="row" spacing={0.75} flexWrap="wrap" alignItems="center">
          {(['summary', 'atomic', 'comparison'] as const).map((v) => (
            <Button
              key={v}
              size="small"
              variant={view === v ? 'contained' : 'outlined'}
              onClick={() => setView(v)}
              sx={{ minWidth: 0, px: 1.25, py: 0.3, fontSize: '0.72rem', textTransform: 'capitalize', borderRadius: 999 }}
            >
              {v}
            </Button>
          ))}
          <Button
            size="small"
            variant="outlined"
            startIcon={<PsychologyIcon fontSize="small" />}
            onClick={handleReconcile}
            disabled={reconciling}
            sx={{ borderRadius: 999, fontSize: '0.72rem' }}
          >
            {reconciling ? 'Checking...' : 'Reconcile Intent'}
          </Button>
          <Button
            size="small"
            variant="outlined"
            startIcon={<DownloadIcon fontSize="small" />}
            onClick={() => exportManifestWordAndData(manifest)}
            sx={{ borderRadius: 999, fontSize: '0.72rem' }}
          >
            Export .doc + .json
          </Button>
        </Stack>
      </Stack>

      {/* Intent Reconciliation Flags (STU-120) */}
      {intentFlags && intentFlags.length > 0 && (
        <Stack spacing={0.75}>
          {intentFlags.map((flag) => (
            <Alert key={flag.id} severity={flag.severity} variant="outlined">
              <Typography variant="caption" fontWeight={800} display="block">
                {flag.missingElement}
              </Typography>
              <Typography variant="caption">{flag.message}</Typography>
            </Alert>
          ))}
        </Stack>
      )}

      {/* Gap Detection (STU-121) */}
      {manifest.gaps.length > 0 && (
        <Alert severity="warning" variant="outlined" icon={<WarningAmberIcon fontSize="small" />}>
          <Typography variant="caption" fontWeight={800} display="block">
            Recommended Modules Left Uninstalled ({manifest.gaps.length})
          </Typography>
          {manifest.gaps.map((g) => (
            <Typography key={g.moduleId} variant="caption" display="block">
              • <b>{g.name}</b>: {g.reason}
            </Typography>
          ))}
        </Alert>
      )}

      {/* View 1: Summary (STU-107) */}
      {view === 'summary' && (
        <Stack spacing={1}>
          <Stack direction="row" flexWrap="wrap" gap={0.75}>
            {Object.entries(manifest.summaryCounts).map(([k, count]) => (
              <Chip key={k} size="small" label={`${k}: ${count}`} variant="outlined" />
            ))}
          </Stack>
          <Typography variant="caption" color="text.secondary">
            Switch to <b>Atomic</b> to inspect and search all 12 groups with direct source links, or <b>Comparison</b> to diff against a prior deployment.
          </Typography>
        </Stack>
      )}

      {/* View 2: Atomic (STU-107 - STU-122) */}
      {view === 'atomic' && (
        <Stack spacing={1.25}>
          <TextField
            size="small"
            fullWidth
            placeholder="Search collections, actions, workflows, rules, permissions, cost..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            InputProps={{ startAdornment: <SearchIcon fontSize="small" sx={{ mr: 1, opacity: 0.6 }} /> }}
          />
          <Box sx={{ maxHeight: 360, overflowY: 'auto', pr: 0.5 }}>
            <Stack spacing={1.25}>
              {filteredGroups.map((group) => (
                <Paper key={group.key} variant="outlined" sx={{ p: 1.25, borderRadius: 2 }}>
                  <Typography variant="caption" fontWeight={800} color="primary.main" sx={{ display: 'block', mb: 0.75 }}>
                    {group.label.toUpperCase()} ({group.items.length})
                  </Typography>
                  {group.items.length === 0 ? (
                    <Typography variant="caption" color="text.secondary">
                      No items in this group.
                    </Typography>
                  ) : (
                    <Stack spacing={0.75}>
                      {group.items.map((item) => (
                        <Box key={item.id} sx={{ pb: 0.75, borderBottom: '1px solid rgba(128,128,128,0.12)' }}>
                          <Stack direction="row" justifyContent="space-between" alignItems="center" gap={1}>
                            <Typography variant="caption" fontWeight={700}>
                              {item.title}
                            </Typography>
                            <Button
                              size="small"
                              variant="text"
                              startIcon={<LinkIcon fontSize="small" />}
                              onClick={() => onNavigateSource?.(item.sourceStep, item.sourceScreen, item.sourceItem)}
                              sx={{ minWidth: 0, py: 0, fontSize: '0.68rem' }}
                            >
                              {item.sourceScreen}
                            </Button>
                          </Stack>
                          <Typography variant="caption" color="text.secondary" display="block">
                            {item.detail}
                          </Typography>
                        </Box>
                      ))}
                    </Stack>
                  )}
                </Paper>
              ))}
            </Stack>
          </Box>
        </Stack>
      )}

      {/* View 3: Comparison (STU-107) */}
      {view === 'comparison' && (
        <Stack spacing={1.25}>
          {previousVersions.length === 0 ? (
            <Typography variant="caption" color="text.secondary">
              No previous deployment version recorded to compare against yet.
            </Typography>
          ) : (
            <>
              <TextField
                select
                size="small"
                label="Compare against version"
                value={compareVersionId}
                onChange={(e) => setCompareVersionId(e.target.value)}
              >
                {previousVersions.map((v) => (
                  <MenuItem key={v.id} value={v.id}>
                    {v.label}
                  </MenuItem>
                ))}
              </TextField>
              <Divider />
              {diffs.length === 0 ? (
                <Typography variant="caption" color="text.secondary">
                  No differences detected against the selected deployment.
                </Typography>
              ) : (
                <Box sx={{ maxHeight: 300, overflowY: 'auto' }}>
                  <Stack spacing={0.75}>
                    {diffs.map((d, i) => (
                      <Paper key={i} variant="outlined" sx={{ p: 1, borderRadius: 2 }}>
                        <Stack direction="row" spacing={1} alignItems="center">
                          <Chip
                            size="small"
                            label={d.kind.toUpperCase()}
                            color={d.kind === 'added' ? 'success' : d.kind === 'removed' ? 'error' : 'warning'}
                          />
                          <Typography variant="caption" fontWeight={700}>
                            [{d.group}] {d.title}
                          </Typography>
                        </Stack>
                        {d.before && (
                          <Typography variant="caption" color="error.main" display="block">
                            - {d.before}
                          </Typography>
                        )}
                        {d.after && (
                          <Typography variant="caption" color="success.main" display="block">
                            + {d.after}
                          </Typography>
                        )}
                      </Paper>
                    ))}
                  </Stack>
                </Box>
              )}
            </>
          )}
        </Stack>
      )}
    </Box>
  );
}
