'use client';

import React, { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import SaveIcon from '@mui/icons-material/Save';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import CloseIcon from '@mui/icons-material/Close';
import { useStudio } from '@/context/StudioContext';
import { saveBlueprintWithVersion } from '@/lib/project-state';

interface FaultItem {
  stage?: number;
  path: string;
  severity?: string;
  code: string;
  message: string;
  fix?: string;
}

export default function BlueprintDocumentEditor({
  projectId,
  onClose,
}: {
  projectId: string | null;
  onClose?: () => void;
}) {
  const studio = useStudio();
  const [text, setText] = useState('');
  const [faults, setFaults] = useState<FaultItem[]>([]);
  const [statusMsg, setStatusMsg] = useState<{ kind: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [blueprintHash, setBlueprintHash] = useState<string | null>(null);
  const [loadedVersion, setLoadedVersion] = useState<number>(studio.blueprintVersion);

  useEffect(() => {
    let active = true;
    async function load() {
      if (projectId) {
        try {
          const r = await fetch(`/api/projects/${projectId}`, { cache: 'no-store' });
          if (r.ok) {
            const data = await r.json();
            const rawBp = data?.project?.blueprintJson ?? data?.project?.blueprint ?? data?.blueprint;
            if (active && rawBp) {
              const obj = typeof rawBp === 'string' ? JSON.parse(rawBp) : rawBp;
              setText(JSON.stringify(obj, null, 2));
              if (typeof data?.project?.blueprintVersion === 'number') {
                setLoadedVersion(data.project.blueprintVersion);
              }
              return;
            }
          }
        } catch {
          // Report the load fault below.
        }
        if (active) {
          setStatusMsg({ kind: 'error', text: 'The saved Blueprint could not be loaded. Retry before editing this project.' });
        }
        return;
      }
      if (active) {
        setText(
          JSON.stringify(
            {
              meta: {
                name: studio.appMetadata?.appName || 'Cerulea Application',
                description: studio.appMetadata?.appDescription || '',
                version: studio.blueprintVersion || 1,
              },
              modules: studio.selectedModules || [],
              collections: studio.step2Data?.entities || [],
              permissions: studio.step2Data?.permissions || [],
              economics: studio.step3Economics || {},
              governance: studio.dcfAnswers || {},
            },
            null,
            2,
          ),
        );
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [projectId]); // eslint-disable-line react-hooks/exhaustive-deps

  const validateAndSave = async (shouldSave: boolean) => {
    setFaults([]);
    setStatusMsg(null);

    let parsed: Record<string, any>;
    try {
      parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Root Blueprint must be a JSON object.');
      }
    } catch (err: any) {
      setFaults([{ path: '$', code: 'INVALID_JSON', message: err?.message || 'Malformed JSON syntax' }]);
      setStatusMsg({ kind: 'error', text: 'Save refused: Blueprint text is not valid JSON.' });
      return;
    }

    setSaving(true);
    try {
      const compRes = await fetch('/api/compiler/compile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ blueprint: parsed }),
      });
      const compData = await compRes.json().catch(() => null);
      const diags: FaultItem[] = Array.isArray(compData?.diagnostics) ? compData.diagnostics : [];
      const errors = diags.filter((d) => d.severity !== 'warning');
      if (compData?.blueprintHash) setBlueprintHash(compData.blueprintHash);

      if (!compRes.ok || errors.length > 0) {
        setFaults(diags.length > 0 ? diags : [{ path: '$', code: 'SCHEMA_VALIDATION_FAILED', message: 'Blueprint failed schema validation.' }]);
        setStatusMsg({
          kind: 'error',
          text: shouldSave
            ? 'Save refused: Blueprint failed schema validation. Resolve all faults below before saving.'
            : `Schema check found ${errors.length || 1} fault(s).`,
        });
        return;
      }

      if (!shouldSave) {
        setStatusMsg({ kind: 'success', text: 'Blueprint Document is valid against the schema.' });
        return;
      }

      if (projectId) {
        const saved = await saveBlueprintWithVersion({
          projectId,
          blueprint: parsed,
          expectedVersion: loadedVersion,
        });
        if (!saved.ok) {
          setStatusMsg({ kind: 'error', text: saved.error ?? 'The Blueprint could not be saved.' });
          return;
        }
        const version = saved.version ?? loadedVersion;
        setLoadedVersion(version);
        studio.setStudioState({ blueprintVersion: version });
      }

      // STU-129: Sync Blueprint changes back into StudioContext so every level reflects the same Blueprint
      studio.setStudioState({
        selectedModules: Array.isArray(parsed.modules)
          ? parsed.modules.map((module: { id?: string }) => module.id).filter((id: unknown): id is string => typeof id === 'string')
          : studio.selectedModules,
        selectedOutcomes: Array.isArray(parsed.outcomes)
          ? parsed.outcomes.map((outcome: { id?: string }) => outcome.id).filter((id: unknown): id is string => typeof id === 'string')
          : studio.selectedOutcomes,
        step1Graph: Array.isArray(parsed.graph?.nodes)
          ? { nodes: parsed.graph.nodes, edges: Array.isArray(parsed.graph.edges) ? parsed.graph.edges : [] }
          : studio.step1Graph,
        step2Data: {
          ...(studio.step2Data || {}),
          entities: Array.isArray(parsed.collections) ? parsed.collections : studio.step2Data?.entities,
          permissions: parsed.permissions ?? studio.step2Data?.permissions,
        },
        step3Economics: parsed.economics ?? studio.step3Economics,
        appMetadata: {
          ...studio.appMetadata,
          appName: parsed.meta?.name ?? studio.appMetadata?.appName,
          appDescription: parsed.meta?.summary ?? parsed.meta?.description ?? studio.appMetadata?.appDescription,
        },
      });

      setStatusMsg({
        kind: 'success',
        text: projectId ? 'Blueprint Document validated and saved to Cerulea APIs.' : 'Blueprint Document validated locally. Open a project to save it.',
      });
    } catch (err) {
      setStatusMsg({ kind: 'error', text: err instanceof Error ? err.message : 'The Blueprint could not be saved.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Box sx={{ p: { xs: 2, md: 3 }, maxWidth: 1180, mx: 'auto', width: '100%' }}>
      <Paper
        variant="outlined"
        sx={{
          p: 3,
          borderRadius: 3,
          bgcolor: 'var(--c-surface-lowest)',
          borderColor: 'var(--c-outline-variant)',
        }}
      >
        <Stack direction={{ xs: 'column', sm: 'row' }} alignItems={{ sm: 'center' }} justifyContent="space-between" gap={1.5} mb={2.5}>
          <Box>
            <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
              <Typography variant="h6" fontWeight={700} sx={{ color: 'var(--c-on-surface)' }}>
                Blueprint Document (Level 4 Editor)
              </Typography>
              <Chip size="small" label="Level 4 · Typed Document" color="primary" variant="outlined" />
              {blueprintHash && <Chip size="small" label={`Hash ${blueprintHash.slice(0, 10)}`} variant="outlined" />}
            </Stack>
            <Typography variant="caption" sx={{ color: 'var(--c-on-surface-variant)' }}>
              Edit the typed Blueprint document directly. Saves are validated against the Blueprint schema and refused on any fault.
            </Typography>
          </Box>
          <Stack direction="row" spacing={1}>
            <Button
              variant="outlined"
              size="small"
              startIcon={<CheckCircleIcon />}
              onClick={() => void validateAndSave(false)}
              disabled={saving}
              sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600 }}
            >
              Validate Schema
            </Button>
            <Button
              variant="contained"
              size="small"
              startIcon={<SaveIcon />}
              onClick={() => void validateAndSave(true)}
              disabled={saving}
              sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 700 }}
            >
              Validate &amp; Save
            </Button>
            {onClose && (
              <Button variant="text" size="small" startIcon={<CloseIcon />} onClick={onClose} sx={{ textTransform: 'none' }}>
                Back to Steps
              </Button>
            )}
          </Stack>
        </Stack>

        {statusMsg && (
          <Alert severity={statusMsg.kind} variant="outlined" sx={{ mb: 2 }}>
            {statusMsg.text}
          </Alert>
        )}

        {/* Screen 18: 12-Col Level 4 Editor + Inline Schema Fault Reporting */}
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', lg: '8fr 4fr' },
            gap: 2.5,
          }}
        >
          <Paper
            variant="outlined"
            sx={{
              p: 2,
              borderRadius: 2.5,
              bgcolor: '#000F1D',
              color: '#CDE5FF',
              borderColor: '#434653',
              display: 'flex',
              flexDirection: 'column',
              gap: 1.5,
            }}
          >
            <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ borderBottom: '1px solid #434653', pb: 1 }}>
              <Typography variant="caption" sx={{ fontFamily: '"Source Code Pro", monospace', color: '#B0C6FF', fontWeight: 600 }}>
                blueprint.cerulea.json (Level 4 Editor)
              </Typography>
              <Chip
                size="small"
                label={faults.length === 0 ? '0 Schema Faults' : `${faults.length} Schema Fault(s)`}
                sx={{
                  fontWeight: 700,
                  fontSize: '0.7rem',
                  bgcolor: faults.length === 0 ? '#145D00' : '#93000A',
                  color: '#FFFFFF',
                }}
              />
            </Stack>
            <TextField
              multiline
              minRows={18}
              maxRows={28}
              fullWidth
              value={text}
              onChange={(e) => setText(e.target.value)}
              sx={{
                '& .MuiOutlinedInput-notchedOutline': { border: 'none' },
                '& .MuiInputBase-root': {
                  fontFamily: '"Source Code Pro", ui-monospace, monospace',
                  fontSize: 13,
                  lineHeight: 1.5,
                  color: '#CDE5FF',
                  p: 0,
                },
              }}
            />
          </Paper>

          <Paper
            variant="outlined"
            sx={{
              p: 2,
              borderRadius: 2.5,
              bgcolor: 'var(--c-surface-low)',
              borderColor: 'var(--c-outline-variant)',
              display: 'flex',
              flexDirection: 'column',
              gap: 1.5,
            }}
          >
            <Typography variant="subtitle1" fontWeight={700} sx={{ color: 'var(--c-on-surface)' }}>
              Schema Faults &amp; Validation
            </Typography>
            {faults.length === 0 ? (
              <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: 'var(--c-surface-lowest)', border: '1px solid var(--c-outline-variant)' }}>
                <Typography variant="caption" fontWeight={700} sx={{ color: '#0C4300', display: 'block' }}>
                  Schema Ready
                </Typography>
                <Typography variant="caption" sx={{ color: 'var(--c-on-surface-variant)' }}>
                  Click Validate Schema to run compiler checks before saving.
                </Typography>
              </Box>
            ) : (
              <Stack spacing={1}>
                {faults.map((f, idx) => (
                  <Alert key={idx} severity="error" variant="outlined">
                    <Typography variant="caption" fontWeight={800} display="block">
                      [{f.code}] Path: {f.path}
                    </Typography>
                    <Typography variant="caption" display="block">
                      {f.message}
                    </Typography>
                    {f.fix && (
                      <Typography variant="caption" color="text.secondary" display="block">
                        Fix: {f.fix}
                      </Typography>
                    )}
                  </Alert>
                ))}
              </Stack>
            )}
          </Paper>
        </Box>
      </Paper>
    </Box>
  );
}
