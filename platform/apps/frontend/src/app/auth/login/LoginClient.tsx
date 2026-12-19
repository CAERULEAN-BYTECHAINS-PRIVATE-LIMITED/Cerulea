'use client';

import { useState } from 'react';
import { signIn } from 'next-auth/react';
import { useSearchParams } from 'next/navigation';
import {
  Box, Paper, Typography, TextField, Button, Stack, Link, Alert, IconButton, InputAdornment
} from '@mui/material';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import VisibilityOffOutlinedIcon from '@mui/icons-material/VisibilityOffOutlined';
import NextLink from 'next/link';
import TotpQrCode from '@/components/auth/TotpQrCode';
import { sanitizeStudioRedirect } from '@/lib/safe-redirect';

function toErrorText(payload: unknown, fallback: string): string {
  if (!payload || typeof payload !== 'object') return fallback;
  const p = payload as { message?: unknown; error?: unknown };
  if (typeof p.message === 'string' && p.message) return p.message;
  if (typeof p.error === 'string' && p.error) return p.error;
  if (p.error && typeof p.error === 'object' && typeof (p.error as { message?: unknown }).message === 'string') {
    return (p.error as { message: string }).message;
  }
  return fallback;
}

export default function LoginPage() {
  const sp = useSearchParams();
  const next = sanitizeStudioRedirect(sp.get('next'), '/dashboard');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [enrolment, setEnrolment] = useState<{ secret?: string; otpauthUri?: string; recoveryCodes?: string[] } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setLoading(true);
    try {
      const trimmedCode = totpCode.trim();
      if (!trimmedCode) {
        const enrolRes = await fetch('/api/auth/enrol-2fa', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password, totpCode: '' }),
        });
        const enrolData = await enrolRes.json().catch(() => null);
        if (enrolRes.status === 403 && enrolData?.details?.enrolment) {
          setEnrolment(enrolData.details.enrolment);
          setLoading(false);
          return;
        }
        setLoading(false);
        return setErr(toErrorText(enrolData, 'Enter your 6-digit 2FA authenticator code to sign in.'));
      }

      const res = await signIn('credentials', {
        redirect: false,
        email,
        password,
        totpCode: trimmedCode,
        deviceId: 'web-browser',
      });
      setLoading(false);
      if (res?.error) return setErr('Invalid email, password, or 2FA code.');
      window.location.href = next;
    } catch {
      setLoading(false);
      setErr('Something went wrong. Please try again.');
    }
  };

  const onConfirmEnrolment = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setLoading(true);
    try {
      const code = totpCode.trim();
      const confirmRes = await fetch('/api/security/totp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, code }),
      });
      const confirmData = await confirmRes.json().catch(() => null);
      if (!confirmRes.ok) {
        setLoading(false);
        return setErr(toErrorText(confirmData, 'Invalid 2FA authenticator code.'));
      }
      const res = await signIn('credentials', {
        redirect: false,
        accessToken: confirmData?.accessToken,
        refreshToken: confirmData?.refreshToken,
        userId: confirmData?.user?.id,
        deviceId: 'web-browser',
      });
      setLoading(false);
      if (res?.error) return setErr('2FA confirmed, but sign-in failed. Please try signing in again.');
      window.location.href = next;
    } catch {
      setLoading(false);
      setErr('Something went wrong. Please try again.');
    }
  };

  return (
    <Box sx={{
      display: 'grid', placeItems: 'center', minHeight: 'calc(100vh - 64px)', py: 4, px: 2,
      bgcolor: 'var(--c-surface)',
    }}>
      <Paper elevation={0} sx={{
        width: '100%', maxWidth: enrolment ? 500 : 420, p: 4, borderRadius: '16px',
        bgcolor: 'var(--c-surface-lowest)',
        border: '1px solid var(--c-outline-variant)',
        boxShadow: '0 4px 16px rgba(0, 29, 50, 0.06)',
      }}>
        <Typography variant="h5" sx={{ mb: 0.75, fontFamily: '"Red Hat Text", sans-serif', fontWeight: 700, color: 'var(--c-on-surface)' }}>
          Access Cerulea Studio
        </Typography>
        <Typography variant="body2" sx={{ mb: 2.5, color: 'var(--c-on-surface-variant)' }}>
          {enrolment ? 'Complete your 2FA authenticator setup to finish signing in.' : 'Two-factor authentication is required for all Studio workspaces.'}
        </Typography>

        {/* Screen 2: 3-Tab Auth Mode Switcher */}
        <Box
          role="tablist"
          aria-label="Authentication mode"
          sx={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gap: 0.5,
            p: 0.5,
            mb: 2.5,
            borderRadius: '8px',
            bgcolor: 'var(--c-surface-container)',
            border: '1px solid var(--c-outline-variant)',
          }}
        >
          <Button
            size="small"
            sx={{
              borderRadius: '6px',
              fontSize: '0.75rem',
              fontWeight: 600,
              bgcolor: 'var(--c-surface-lowest)',
              color: 'var(--c-on-surface)',
              boxShadow: '0 1px 2px rgba(0,29,50,0.08)',
            }}
          >
            Sign In
          </Button>
          <Button
            component={NextLink}
            href="/auth/register"
            size="small"
            sx={{
              borderRadius: '6px',
              fontSize: '0.75rem',
              fontWeight: 600,
              color: 'var(--c-on-surface-variant)',
            }}
          >
            Sign Up (2FA)
          </Button>
          <Button
            component={NextLink}
            href="/auth/forgot-password"
            size="small"
            sx={{
              borderRadius: '6px',
              fontSize: '0.75rem',
              fontWeight: 600,
              color: 'var(--c-on-surface-variant)',
            }}
          >
            Recover
          </Button>
        </Box>

        {/* Redirect chip */}
        <Box
          sx={{
            px: 1.5,
            py: 0.75,
            mb: 2,
            borderRadius: '6px',
            bgcolor: 'var(--c-surface-low)',
            border: '1px solid var(--c-outline-variant)',
            fontFamily: '"Source Code Pro", monospace',
            fontSize: '0.75rem',
            color: 'var(--c-on-surface-variant)',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          Redirect: {next}
        </Box>
        {err && <Alert severity="error" sx={{mb:2}}>{err}</Alert>}
        {!enrolment ? (
          <Box component="form" onSubmit={onSubmit}>
            <Stack spacing={1.5}>
              <TextField
                label="Email" type="email" value={email} onChange={e=>setEmail(e.target.value)} required
                size="small" autoFocus fullWidth
              />
              <TextField
                label="Password" type="password" value={password} onChange={e=>setPassword(e.target.value)} required
                size="small" fullWidth
              />
              <TextField
                label="2FA Authenticator Code"
                value={totpCode}
                onChange={e => setTotpCode(e.target.value)}
                placeholder="6-digit code (leave blank if 2FA not set up yet)"
                helperText="First-time or migrated accounts without 2FA can leave this blank to set up 2FA."
                inputProps={{ maxLength: 16, autoComplete: 'one-time-code' }}
                size="small"
                fullWidth
              />
              <Button type="submit" variant="contained" disabled={loading}>
                {loading ? 'Signing in…' : 'Sign in'}
              </Button>
            </Stack>
          </Box>
        ) : (
          <Box component="form" onSubmit={onConfirmEnrolment}>
            <Stack spacing={1.5}>
              <Alert severity="info">
                Scan the QR code or add the secret to your authenticator app, then enter the 6-digit code below.
              </Alert>
              {enrolment.otpauthUri && <TotpQrCode uri={enrolment.otpauthUri} />}
              {enrolment.secret && (
                <TextField label="TOTP Secret Key" value={enrolment.secret} InputProps={{ readOnly: true }} size="small" fullWidth />
              )}
              {enrolment.otpauthUri && (
                <TextField label="Authenticator Setup URI (otpauth)" value={enrolment.otpauthUri} InputProps={{ readOnly: true }} size="small" fullWidth />
              )}
              {Array.isArray(enrolment.recoveryCodes) && enrolment.recoveryCodes.length > 0 && (
                <Alert severity="warning">
                  <Typography variant="caption" display="block" fontWeight={600}>Save these one-time recovery codes:</Typography>
                  <Typography variant="caption" component="pre" sx={{ m: 0, whiteSpace: 'pre-wrap', fontFamily: 'monospace' }}>
                    {enrolment.recoveryCodes.join('  ')}
                  </Typography>
                </Alert>
              )}
              <TextField
                label="6-Digit 2FA Code"
                value={totpCode}
                onChange={e => setTotpCode(e.target.value)}
                placeholder="123456"
                inputProps={{ maxLength: 6, inputMode: 'numeric', autoComplete: 'one-time-code' }}
                required
                size="small"
                autoFocus
                fullWidth
              />
              <Button type="submit" variant="contained" disabled={loading}>
                {loading ? 'Activating 2FA…' : 'Activate 2FA & Sign in'}
              </Button>
            </Stack>
          </Box>
        )}
        <Stack direction="row" justifyContent="space-between" sx={{mt:2}}>
          <Link href="/auth/register" underline="hover">Create account</Link>
          <Link href="/auth/forgot-password" underline="hover">Forgot password?</Link>
        </Stack>
      </Paper>
    </Box>
  );
}
