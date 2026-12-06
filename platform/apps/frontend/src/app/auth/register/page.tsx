'use client';

import { useState } from 'react';
import { signIn } from 'next-auth/react';
import {
  Box, Paper, Typography, TextField, Button, Stack, Link, Alert
} from '@mui/material';

export default function RegisterPage() {
  const [form, setForm] = useState({ name:'', email:'', password:'', company:'', role:'' });
  const [enrolment, setEnrolment] = useState<{ secret?: string; otpauthUrl?: string; uri?: string } | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [totpCode, setTotpCode] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [loading, setLoading] = useState(false);

  const onChange = (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm(prev => ({...prev, [e.target.name]: e.target.value}));

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null); setOk(false); setLoading(true);

    // 1. Create the account
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form),
    });
    if (!res.ok) {
      setLoading(false);
      const j = await res.json().catch(() => ({ error: 'Failed' }));
      return setErr(j.error || 'Registration failed');
    }

    const data = await res.json().catch(() => null);
    setLoading(false);
    if (!data?.enrolment) {
      return setErr('Account created, but TOTP enrolment details were not returned.');
    }

    setEnrolment(data.enrolment);
    setRecoveryCodes(Array.isArray(data.recoveryCodes) ? data.recoveryCodes : []);
  };

  const onConfirmTotp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null); setOk(false); setLoading(true);

    const trimmedCode = totpCode.trim();
    const confirmRes = await fetch('/api/security/totp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: form.email, code: trimmedCode }),
    });
    if (!confirmRes.ok) {
      setLoading(false);
      const j = await confirmRes.json().catch(() => ({ error: '2FA verification failed' }));
      return setErr(j.error || 'Invalid 2FA authenticator code.');
    }

    setOk(true);

    // 2. Auto sign-in with the new credentials + confirmed TOTP code
    const signInRes = await signIn('credentials', {
      redirect: false,
      email: form.email,
      password: form.password,
      totpCode: trimmedCode,
      deviceId: 'web-browser',
    });

    if (signInRes?.error) {
      setLoading(false);
      setOk(false);
      setErr('Account created but sign-in failed. Please sign in manually.');
      return;
    }

    // 3. Hard redirect so middleware runs fresh and enforces the pricing gate
    window.location.href = '/pricing';
  };

  return (
    <Box sx={{
      display: 'grid', placeItems: 'center', minHeight: '100vh',
      background: 'radial-gradient(1200px 600px at 10% 10%, rgba(99,102,241,.18), transparent), radial-gradient(1000px 500px at 90% 10%, rgba(16,185,129,.12), transparent)'
    }}>
      <Paper elevation={0} sx={{
        width: 520, p: 3, borderRadius: 3,
        backdropFilter: 'blur(16px)',
        backgroundColor: 'rgba(255,255,255,0.08)',
        border: '1px solid rgba(255,255,255,0.16)'
      }}>
        <Typography variant="h5" sx={{ mb: 1.5, fontWeight: 700 }}>Create your account</Typography>
        <Typography variant="body2" sx={{ mb: 3, opacity: .8 }}>
          One account for dashboard and studio.
        </Typography>
        {err && <Alert severity="error" sx={{ mb: 2 }}>{err}</Alert>}
        {ok && <Alert severity="success" sx={{ mb: 2 }}>2FA confirmed. Setting up your workspace...</Alert>}
        {!enrolment ? (
          <Box component="form" onSubmit={onSubmit}>
            <Stack spacing={1.5}>
              <TextField label="Full name" name="name" value={form.name} onChange={onChange} required size="small" />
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
                {loading ? 'Creating account...' : 'Create account'}
              </Button>
            </Stack>
          </Box>
        ) : (
          <Box component="form" onSubmit={onConfirmTotp}>
            <Stack spacing={1.5}>
              <Alert severity="info">
                Account created. Add this secret to your authenticator app and enter the 6-digit code below to activate 2FA.
              </Alert>
              {enrolment.secret && (
                <TextField
                  label="TOTP Secret Key"
                  value={enrolment.secret}
                  InputProps={{ readOnly: true }}
                  size="small"
                  fullWidth
                />
              )}
              {(enrolment.otpauthUrl || enrolment.uri) && (
                <TextField
                  label="otpauth URI"
                  value={enrolment.otpauthUrl || enrolment.uri || ''}
                  InputProps={{ readOnly: true }}
                  size="small"
                  fullWidth
                />
              )}
              {recoveryCodes.length > 0 && (
                <Alert severity="warning">
                  <Typography variant="caption" display="block" fontWeight={600}>
                    Save these one-time recovery codes:
                  </Typography>
                  <Typography variant="caption" component="pre" sx={{ m: 0, whiteSpace: 'pre-wrap', fontFamily: 'monospace' }}>
                    {recoveryCodes.join('  ')}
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
                {loading ? 'Verifying 2FA...' : 'Verify 2FA & Continue'}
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
