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

  useEffect(() => {
    let active = true;
    async function load() {
      if (projectId) {
        try {
          const r = await fetch(`/api/projects/${projectId}`, { cache: 'no-store' });
          if (r.ok) {
            const data = await r.json();
            const rawBp = data?.project?.blueprint ?? data?.blueprint;
            if (active && rawBp) {
              const obj = typeof rawBp === 'string' ? JSON.parse(rawBp) : rawBp;
              setText(JSON.stringify(obj, null, 2));
              return;
            }
          }
        } catch {
          // fallback below
        }
      }
      if (active) {
        setText(
          JSON.stringify(
            {
              meta: {
                name: studio.appMetadata?.appName || 'Cerulea Application',
                description: studio.appMetadata?.appDescription || '',
                version: studio.blueprintVersion || 1,
                substrate: 'native',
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
        const saveRes = await fetch(`/api/projects/${projectId}/blueprint`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(parsed),
        });
        if (!saveRes.ok) {
          setStatusMsg({ kind: 'error', text: `Save failed (HTTP ${saveRes.status}).` });
          return;
        }
      }

      // STU-129: Sync Blueprint changes back into StudioContext so every level reflects the same Blueprint
      studio.setStudioState({
        selectedModules: Array.isArray(parsed.modules) ? parsed.modules : studio.selectedModules,
        step2Data: {
          ...(studio.step2Data || {}),
          entities: Array.isArray(parsed.collections) ? parsed.collections : studio.step2Data?.entities,
          permissions: parsed.permissions ?? studio.step2Data?.permissions,
        },
        step3Economics: parsed.economics ?? studio.step3Economics,
        appMetadata: {
          ...studio.appMetadata,
          appName: parsed.meta?.name ?? studio.appMetadata?.appName,
          appDescription: parsed.meta?.description ?? studio.appMetadata?.appDescription,
        },
      });

      setStatusMsg({ kind: 'success', text: 'Blueprint Document validated and saved to Cerulea APIs.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Box sx={{ p: 3, maxWidth: 1100, mx: 'auto', width: '100%' }}>
      <Paper variant="outlined" sx={{ p: 3, borderRadius: 3 }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} alignItems={{ sm: 'center' }} justifyContent="space-between" gap={1.5} mb={2}>
          <Box>
            <Stack direction="row" spacing={1} alignItems="center">
              <Typography variant="h6" fontWeight={900}>
                Blueprint Document
              </Typography>
              <Chip size="small" label="Level 4 · Typed Document" color="primary" variant="outlined" />
              {blueprintHash && <Chip size="small" label={`Hash ${blueprintHash.slice(0, 10)}`} variant="outlined" />}
            </Stack>
            <Typography variant="caption" color="text.secondary">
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
            >
              Validate Schema
            </Button>
            <Button
              variant="contained"
              size="small"
              startIcon={<SaveIcon />}
              onClick={() => void validateAndSave(true)}
              disabled={saving}
            >
              Validate &amp; Save
            </Button>
            {onClose && (
              <Button variant="text" size="small" startIcon={<CloseIcon />} onClick={onClose}>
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

        {faults.length > 0 && (
          <Stack spacing={1} sx={{ mb: 2 }}>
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

        <TextField
          multiline
          minRows={18}
          maxRows={28}
          fullWidth
          value={text}
          onChange={(e) => setText(e.target.value)}
          sx={{
            '& .MuiInputBase-root': {
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
              fontSize: 13,
              lineHeight: 1.5,
            },
          }}
        />
      </Paper>
    </Box>
  );
}
