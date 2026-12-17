'use client';

import { useState } from 'react';
import { signIn } from 'next-auth/react';
import {
  Box, Paper, Typography, TextField, Button, Stack, Link, Alert, Collapse
} from '@mui/material';
import TotpQrCode from '@/components/auth/TotpQrCode';

export default function RegisterPage() {
  const [form, setForm] = useState({ name: '', company: '', role: '', email: '', password: '' });
  const [enrolment, setEnrolment] = useState<{ secret?: string; otpauthUri?: string; recoveryCodes?: string[] } | null>(null);
  const [showManual, setShowManual] = useState(false);
  const [totpCode, setTotpCode] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [loading, setLoading] = useState(false);

  const onChange = (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));

  const onSubmitDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setLoading(true);
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setLoading(false);
        const msg = typeof data?.error === 'string' ? data.error : data?.error?.message || data?.message || 'Registration failed';
        return setErr(msg);
      }
      if (data?.enrolment) {
        setEnrolment(data.enrolment);
        setLoading(false);
        return;
      }
      // If account already existed in pending state, fetch enrolment via login check
      const enrolRes = await fetch('/api/auth/enrol-2fa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: form.email, password: form.password, totpCode: '' }),
      });
      const enrolData = await enrolRes.json().catch(() => null);
      setLoading(false);
      if (enrolRes.status === 403 && enrolData?.details?.enrolment) {
        setEnrolment(enrolData.details.enrolment);
        return;
      }
      setErr('An account with this email already exists. Please sign in.');
    } catch {
      setLoading(false);
      setErr('Something went wrong. Please try again.');
    }
  };

  const onConfirmTotp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setOk(false);
    setLoading(true);
    try {
      const trimmedCode = totpCode.trim();
      const confirmRes = await fetch('/api/security/totp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: form.email, code: trimmedCode }),
      });
      const confirmData = await confirmRes.json().catch(() => null);
      if (!confirmRes.ok) {
        setLoading(false);
        const msg = typeof confirmData?.error === 'string' ? confirmData.error : confirmData?.error?.message || confirmData?.message || 'Invalid 2FA authenticator code.';
        return setErr(msg);
      }

      setOk(true);
      const signInRes = await signIn('credentials', {
        redirect: false,
        accessToken: confirmData?.accessToken,
        refreshToken: confirmData?.refreshToken,
        userId: confirmData?.user?.id,
        deviceId: 'web-browser',
      });

      if (signInRes?.error) {
        setLoading(false);
        setOk(false);
        return setErr('2FA verified, but session setup failed. Please sign in.');
      }

      window.location.href = '/pricing';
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
        width: '100%', maxWidth: 440, p: 4, borderRadius: '16px',
        bgcolor: 'var(--c-surface-lowest)',
        border: '1px solid var(--c-outline-variant)',
        boxShadow: '0 4px 16px rgba(0, 29, 50, 0.06)',
      }}>
        <Typography variant="h5" sx={{ mb: 0.75, fontFamily: '"Red Hat Text", sans-serif', fontWeight: 700, color: 'var(--c-on-surface)' }}>
          {!enrolment ? 'Create your account' : 'Set up 2FA'}
        </Typography>
        <Typography variant="body2" sx={{ mb: 2.5, color: 'var(--c-on-surface-variant)' }}>
          {!enrolment ? 'Step 1 of 2 · Account details' : 'Step 2 of 2 · Scan QR code and verify'}
        </Typography>
        {err && <Alert severity="error" sx={{ mb: 2 }}>{err}</Alert>}
        {ok && <Alert severity="success" sx={{ mb: 2 }}>Verified! Taking you inside...</Alert>}

        {!enrolment ? (
          <Box component="form" onSubmit={onSubmitDetails}>
            <Stack spacing={1.5}>
              <TextField label="Full name" name="name" value={form.name} onChange={onChange} required size="small" autoFocus />
              <TextField label="Company (optional)" name="company" value={form.company} onChange={onChange} size="small" />
              <TextField label="Role (optional)" name="role" value={form.role} onChange={onChange} size="small" />
              <TextField label="Email" name="email" type="email" value={form.email} onChange={onChange} required size="small" />
              <TextField
                label="Password"
                name="password"
                type="password"
                value={form.password}
                onChange={onChange}
                helperText="Min 12 chars with uppercase, lowercase, number, and symbol"
                required
                size="small"
              />
              <Button type="submit" variant="contained" disabled={loading}>
                {loading ? 'Creating account...' : 'Continue'}
              </Button>
            </Stack>
          </Box>
        ) : (
          <Box component="form" onSubmit={onConfirmTotp}>
            <Stack spacing={1.75}>
              {enrolment.otpauthUri && <TotpQrCode uri={enrolment.otpauthUri} size={172} />}

              <Button
                type="button"
                variant="text"
                size="small"
                onClick={() => setShowManual((v) => !v)}
                sx={{ alignSelf: 'center', textTransform: 'none' }}
              >
                {showManual ? 'Hide setup key & recovery codes' : "Can't scan? Show setup key & recovery codes"}
              </Button>

              <Collapse in={showManual}>
                <Stack spacing={1.25} sx={{ mb: 0.5 }}>
                  {enrolment.secret && (
                    <TextField label="Setup Key" value={enrolment.secret} InputProps={{ readOnly: true }} size="small" fullWidth />
                  )}
                  {Array.isArray(enrolment.recoveryCodes) && enrolment.recoveryCodes.length > 0 && (
                    <Alert severity="warning">
                      <Typography variant="caption" display="block" fontWeight={600}>
                        Save these one-time recovery codes:
                      </Typography>
                      <Typography variant="caption" component="pre" sx={{ m: 0, whiteSpace: 'pre-wrap', fontFamily: 'monospace' }}>
                        {enrolment.recoveryCodes.join('  ')}
                      </Typography>
                    </Alert>
                  )}
                </Stack>
              </Collapse>

              <TextField
                label="6-Digit 2FA Code"
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
                placeholder="Enter 6-digit code"
                inputProps={{ maxLength: 6, inputMode: 'numeric', autoComplete: 'one-time-code' }}
                required
                size="small"
                autoFocus
                fullWidth
              />
              <Button type="submit" variant="contained" disabled={loading}>
                {loading ? 'Verifying...' : 'Verify & Enter Cerulea'}
              </Button>
            </Stack>
          </Box>
        )}

        <Stack direction="row" justifyContent="flex-end" sx={{ mt: 2 }}>
          <Link href="/auth/login" underline="hover">Already have an account? Sign in</Link>
        </Stack>
      </Paper>
    </Box>
  );
}
