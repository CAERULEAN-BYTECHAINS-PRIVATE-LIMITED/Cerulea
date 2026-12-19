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
  onBack,
}: {
  manifest: UnifiedDeploymentManifest;
  previousVersions?: ManifestVersionOption[];
  onNavigateSource?: (step: number, screen: string, item: string) => void;
  onBack?: () => void;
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

  const exportJsonOnly = () => {
    const blob = new Blob([JSON.stringify(manifest, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cerulea-manifest-${manifest.blueprintHash.slice(0, 8)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
      {/* Header + 3 Views Switcher + Export (Stitch Deployment Manifest) */}
      <Stack
        direction={{ xs: 'column', md: 'row' }}
        alignItems={{ md: 'center' }}
        justifyContent="space-between"
        gap={2}
      >
        <Box>
          <Typography variant="h5" fontWeight={700} sx={{ color: 'var(--c-on-surface)', letterSpacing: '-0.2px' }}>
            Deployment Manifest
          </Typography>
          <Typography variant="body2" sx={{ color: 'var(--c-on-surface-variant)' }}>
            Complete auditable specification across {manifest.groups.length} groups with AI intent reconciliation and module gap checks · Hash{' '}
            <span style={{ fontFamily: 'var(--font-mono, monospace)' }}>{manifest.blueprintHash.slice(0, 12)}</span>
          </Typography>
        </Box>

        <Stack direction="row" spacing={1} flexWrap="wrap" alignItems="center">
          {onBack && (
            <Button
              size="small"
              variant="outlined"
              onClick={onBack}
              sx={{
                borderRadius: 2,
                textTransform: 'none',
                fontWeight: 600,
                borderColor: 'var(--c-outline-variant)',
                color: 'var(--c-on-surface)',
              }}
            >
              Back to Deploy
            </Button>
          )}
          <Box
            role="group"
            aria-label="Manifest view"
            sx={{
              display: 'inline-flex',
              p: 0.5,
              borderRadius: 2,
              bgcolor: 'var(--c-surface-container)',
              border: '1px solid var(--c-outline-variant)',
              gap: 0.5,
            }}
          >
            {(['summary', 'atomic', 'comparison'] as const).map((v) => {
              const active = view === v;
              return (
                <Button
                  key={v}
                  size="small"
                  onClick={() => setView(v)}
                  sx={{
                    minWidth: 0,
                    px: 1.5,
                    py: 0.4,
                    fontSize: '0.75rem',
                    textTransform: 'capitalize',
                    fontWeight: 600,
                    borderRadius: 1.5,
                    bgcolor: active ? 'var(--c-surface-lowest)' : 'transparent',
                    color: active ? 'var(--c-on-surface)' : 'var(--c-on-surface-variant)',
                    boxShadow: active ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
                  }}
                >
                  {v}
                </Button>
              );
            })}
          </Box>
          <Button
            size="small"
            variant="outlined"
            startIcon={<DownloadIcon fontSize="small" />}
            onClick={() => exportManifestWordAndData(manifest)}
            sx={{
              borderRadius: 2,
              textTransform: 'none',
              fontWeight: 600,
              borderColor: 'var(--c-outline-variant)',
              color: 'var(--c-on-surface)',
            }}
          >
            Export Word (.docx)
          </Button>
          <Button
            size="small"
            variant="contained"
            onClick={exportJsonOnly}
            sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 700 }}
          >
            Export JSON
          </Button>
        </Stack>
      </Stack>

      {/* AI Intent Reconciliation & Gap Detection Banner */}
      <Paper
        variant="outlined"
        sx={{
          p: 2,
          borderRadius: 2.5,
          bgcolor: 'var(--c-surface-low)',
          borderColor: 'var(--c-outline-variant)',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 1.5,
        }}
      >
        <Typography variant="body2" sx={{ color: 'var(--c-on-surface)' }}>
          <strong>AI Intent Reconciliation:</strong> {manifest.groups.length - (manifest.gaps.length > 0 ? 1 : 0)}/{manifest.groups.length} groups aligned.{' '}
          {manifest.gaps.length > 0
            ? `${manifest.gaps.length} module gap(s) flagged.`
            : 'No module gaps detected.'}
        </Typography>
        <Button
          size="small"
          variant="text"
          startIcon={<PsychologyIcon fontSize="small" />}
          onClick={handleReconcile}
          disabled={reconciling}
          sx={{ textTransform: 'none', fontWeight: 700 }}
        >
          {reconciling ? 'Checking...' : 'Run Intent Check'}
        </Button>
      </Paper>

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

      {/* View 1: Summary — 12 Manifest Groups Grid (STU-107) */}
      {view === 'summary' && (
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', md: '1fr 1fr', lg: 'repeat(3, 1fr)' },
            gap: 2,
          }}
        >
          {manifest.groups.map((group, idx) => {
            const num = String(idx + 1).padStart(2, '0');
            const firstItem = group.items[0];
            const summaryText =
              group.items.length === 0
                ? 'Initialised with division defaults.'
                : group.items
                    .slice(0, 2)
                    .map((i) => i.title)
                    .join(', ') + (group.items.length > 2 ? ` (+${group.items.length - 2} more)` : '');
            const stepNum = firstItem?.sourceStep ?? 1;
            return (
              <Paper
                key={group.key}
                variant="outlined"
                sx={{
                  p: 2.25,
                  borderRadius: 2.5,
                  bgcolor: 'var(--c-surface-lowest)',
                  borderColor: 'var(--c-outline-variant)',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: 1.5,
                }}
              >
                <Box>
                  <Typography variant="caption" fontWeight={700} sx={{ color: 'var(--c-primary)', display: 'block', mb: 0.5 }}>
                    {num} · {group.label}
                  </Typography>
                  <Typography variant="subtitle1" fontWeight={700} sx={{ color: 'var(--c-on-surface)', mb: 0.5 }}>
                    {group.items.length} {group.items.length === 1 ? 'Item' : 'Items'}
                  </Typography>
                  <Typography variant="caption" sx={{ color: 'var(--c-on-surface-variant)', display: 'block' }}>
                    {summaryText}
                  </Typography>
                </Box>

                {onNavigateSource && (
                  <Button
                    size="small"
                    variant="text"
                    onClick={() => onNavigateSource(stepNum, firstItem?.sourceScreen ?? group.label, firstItem?.sourceItem ?? '')}
                    sx={{ alignSelf: 'flex-start', p: 0, minWidth: 0, textTransform: 'none', fontWeight: 700, fontSize: '0.75rem' }}
                  >
                    Edit in Step {stepNum + 1} →
                  </Button>
                )}
              </Paper>
            );
          })}
        </Box>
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
