'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import SecurityIcon from '@mui/icons-material/Security';
import RefreshIcon from '@mui/icons-material/Refresh';
import { fetchNodeRpc } from '@/lib/node-rpc-client';
import { useDashboardProject } from '@/context/DashboardProjectContext';

export default function SecurityPage() {
  const { selectedRpcUrl, selectedDeploymentId } = useDashboardProject();
  const [enabled, setEnabled] = useState(false);
  const [secret, setSecret] = useState<string | null>(null);
  const [otpauthUrl, setOtpauthUrl] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [controls, setControls] = useState<any[]>([]);
  const [statement, setStatement] = useState('');
  const [auditLength, setAuditLength] = useState<number | null>(null);

  const load = useCallback(async () => {
    setError(null);
    const [secRes, auditRes] = await Promise.all([
      fetch('/api/security/totp').then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetchNodeRpc<number>('cerulea_getAuditLength', [selectedDeploymentId || null], selectedRpcUrl ?? undefined),
    ]);
    if (secRes?.ok) {
      setEnabled(Boolean(secRes.enabled));
      setStatement(secRes.controls?.statement || '');
      setControls(Array.isArray(secRes.controls?.controls) ? secRes.controls.controls : []);
    }
    if (auditRes.ok && typeof auditRes.result === 'number') {
      setAuditLength(auditRes.result);
    }
  }, [selectedDeploymentId, selectedRpcUrl]);

  useEffect(() => {
    load();
  }, [load]);

  const handleEnroll = async () => {
    setError(null);
    setNotice(null);
    const res = await fetch('/api/security/totp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'enroll' }),
    }).then((r) => r.json());
    if (res?.ok) {
      setSecret(res.secret);
      setOtpauthUrl(res.otpauthUrl);
      setNotice('Add this secret to your authenticator app, then verify with a 6-digit code.');
    } else {
      setError(res?.error || 'Failed to enroll TOTP');
    }
  };

  const handleVerify = async () => {
    setError(null);
    setNotice(null);
    const res = await fetch('/api/security/totp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'verify', code }),
    }).then((r) => r.json());
    if (res?.ok && res.enabled) {
      setEnabled(true);
      setSecret(null);
      setOtpauthUrl(null);
      setCode('');
      setNotice('TOTP Two-Factor Authentication is now active.');
    } else {
      setError(res?.error || 'Verification failed.');
    }
  };

  const handleDisable = async () => {
    const res = await fetch('/api/security/totp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'disable' }),
    }).then((r) => r.json());
    if (res?.ok) {
      setEnabled(false);
      setSecret(null);
      setOtpauthUrl(null);
      setNotice('TOTP 2FA disabled.');
    }
  };

  return (
    <Stack spacing={3}>
      <Stack direction="row" justifyContent="space-between" alignItems="center">
        <Box>
          <Stack direction="row" alignItems="center" spacing={1.5}>
            <SecurityIcon color="primary" />
            <Typography variant="h4" fontWeight={900}>Security &amp; Compliance</Typography>
            <Chip label={enabled ? '2FA Enabled' : '2FA Not Enrolled'} color={enabled ? 'success' : 'warning'} size="small" variant="outlined" />
          </Stack>
          <Typography variant="body2" color="text.secondary">
            TOTP two-factor operator protection, on-chain audit status, and ISO 27001 / NIST SP 800-53 control register.
          </Typography>
        </Box>
        <Button variant="outlined" startIcon={<RefreshIcon />} onClick={load} sx={{ borderRadius: 999 }}>
          Refresh
        </Button>
      </Stack>

      {error && <Alert severity="error">{error}</Alert>}
      {notice && <Alert severity="success">{notice}</Alert>}

      <Paper variant="outlined" sx={{ p: 3, borderRadius: 3 }}>
        <Stack direction="row" justifyContent="space-between" alignItems="center" mb={2}>
          <Box>
            <Typography variant="subtitle1" fontWeight={800}>
              TOTP Two-Factor Authentication (RFC 6238)
            </Typography>
            <Typography variant="caption" color="text.secondary">
              Required for institutional and operator-grade deployments ({auditLength !== null ? `${auditLength} on-chain audit entries` : 'Audit log ready'}).
            </Typography>
          </Box>
          {!enabled ? (
            <Button variant="contained" onClick={handleEnroll} sx={{ borderRadius: 999 }}>
              {secret ? 'Regenerate Secret' : 'Enable TOTP 2FA'}
            </Button>
          ) : (
            <Button variant="outlined" color="error" onClick={handleDisable} sx={{ borderRadius: 999 }}>
              Disable 2FA
            </Button>
          )}
        </Stack>

        {secret && (
          <Stack spacing={2} sx={{ p: 2, borderRadius: 2, bgcolor: 'background.default', border: '1px solid', borderColor: 'divider' }}>
            <Typography variant="caption" fontFamily="monospace">
              <b>Secret Key:</b> {secret}
            </Typography>
            {otpauthUrl && (
              <Typography variant="caption" fontFamily="monospace" sx={{ wordBreak: 'break-all' }}>
                <b>otpauth URI:</b> {otpauthUrl}
              </Typography>
            )}
            <Stack direction="row" spacing={1.5} alignItems="center">
              <TextField
                size="small"
                label="6-Digit Code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                sx={{ width: 180 }}
              />
              <Button variant="contained" onClick={handleVerify}>
                Verify &amp; Activate
              </Button>
            </Stack>
          </Stack>
        )}
      </Paper>

      <Paper variant="outlined" sx={{ p: 3, borderRadius: 3 }}>
        <Stack direction="row" justifyContent="space-between" alignItems="center" mb={2}>
          <Typography variant="subtitle1" fontWeight={800}>
            Compliance Control Register ({controls.length})
          </Typography>
          {statement && <Chip label={statement} size="small" variant="outlined" />}
        </Stack>
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell><b>Control ID</b></TableCell>
                <TableCell><b>Title</b></TableCell>
                <TableCell><b>ISO 27001 / 27017 / 27018</b></TableCell>
                <TableCell><b>NIST SP 800-53 rev 5</b></TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {controls.map((c) => (
                <TableRow key={c.id}>
                  <TableCell sx={{ fontFamily: 'monospace', fontWeight: 700 }}>{c.id}</TableCell>
                  <TableCell>{c.title}</TableCell>
                  <TableCell sx={{ fontFamily: 'monospace', fontSize: '0.75rem' }}>
                    {[c.standards?.iso_27001, c.standards?.iso_27017, c.standards?.iso_27018].filter(Boolean).join(' · ')}
                  </TableCell>
                  <TableCell sx={{ fontFamily: 'monospace', fontSize: '0.75rem' }}>
                    {c.standards?.sp_800_53_rev5 || '—'}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>
    </Stack>
  );
}
