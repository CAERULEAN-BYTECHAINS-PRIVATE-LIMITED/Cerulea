'use client';

import { useState } from 'react';
import { signIn } from 'next-auth/react';
import {
  Dialog, DialogContent, DialogTitle, Tabs, Tab, Box,
  TextField, Button, Stack, Typography, Alert, IconButton,
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import TotpQrCode from './TotpQrCode';

type Props = {
  open: boolean;
  title?: string;
  subtitle?: string;
  onSuccess: () => void;
  onClose: () => void;
};

export default function AuthModal({ open, title = 'Sign in', subtitle, onSuccess, onClose }: Props) {
  const [tab, setTab] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [loginForm, setLoginForm] = useState({ email: '', password: '', totpCode: '' });
  const [regForm, setRegForm] = useState({ name: '', email: '', password: '' });
  const [enrolment, setEnrolment] = useState<{ secret?: string; otpauthUri?: string; recoveryCodes?: string[] } | null>(null);
  const [regTotpCode, setRegTotpCode] = useState('');

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const res = await signIn('credentials', { redirect: false, ...loginForm, deviceId: 'web-browser' });
    setLoading(false);
    if (res?.error) return setError('Invalid email, password, or 2FA authenticator code.');
    onSuccess();
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(regForm),
    });
    const data = await res.json().catch(() => null);
    setLoading(false);
    if (!res.ok) {
      const msg = typeof data?.error === 'string' ? data.error : data?.error?.message || data?.message || 'Registration failed';
      return setError(msg);
    }
    if (!data?.enrolment) {
      return setError(data?.message || 'If this email is not already registered, please sign in.');
    }
    setEnrolment(data.enrolment);
  };

  const handleConfirmRegisterTotp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const code = regTotpCode.trim();
    const confirmRes = await fetch('/api/security/totp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: regForm.email, code }),
    });
    if (!confirmRes.ok) {
      setLoading(false);
      const j = await confirmRes.json().catch(() => null);
      const msg = typeof j?.error === 'string' ? j.error : j?.error?.message || j?.message || 'Invalid 2FA authenticator code.';
      return setError(msg);
    }
    const signInRes = await signIn('credentials', {
      redirect: false,
      email: regForm.email,
      password: regForm.password,
      totpCode: code,
      deviceId: 'web-browser',
    });
    setLoading(false);
    if (signInRes?.error) {
      setTab(0);
      setEnrolment(null);
      return setError('2FA confirmed. Please sign in.');
    }
    const isLocal = window.location.hostname.includes('localhost');
    const returnUrl = encodeURIComponent(window.location.href);
    const base = isLocal ? 'http://localhost:3000' : 'https://cerulea.app';
    window.location.href = `${base}/pricing?return=${returnUrl}`;
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="xs"
      fullWidth
      PaperProps={{ sx: { borderRadius: 3, p: 0.5 } }}
    >
      <DialogTitle sx={{ pb: 0, pr: 6 }}>
        <Typography variant="h6" fontWeight={700}>{title}</Typography>
        {subtitle && (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            {subtitle}
          </Typography>
        )}
        <IconButton
          size="small"
          onClick={onClose}
          sx={{ position: 'absolute', top: 12, right: 12, color: 'text.secondary' }}
        >
          <CloseIcon fontSize="small" />
        </IconButton>
      </DialogTitle>

      <DialogContent sx={{ pt: 1 }}>
        <Tabs value={tab} onChange={(_, v) => { setTab(v); setError(null); }} sx={{ mb: 2 }}>
          <Tab label="Sign In" />
          <Tab label="Create Account" />
        </Tabs>

        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

        {tab === 0 ? (
          <Box component="form" onSubmit={handleLogin}>
            <Stack spacing={1.5}>
              <TextField
                label="Email" type="email" size="small" required autoFocus
                value={loginForm.email}
                onChange={(e) => setLoginForm((f) => ({ ...f, email: e.target.value }))}
              />
              <TextField
                label="Password" type="password" size="small" required
                value={loginForm.password}
                onChange={(e) => setLoginForm((f) => ({ ...f, password: e.target.value }))}
              />
              <TextField
                label="2FA Authenticator Code" size="small" required
                placeholder="123456"
                inputProps={{ maxLength: 6, inputMode: 'numeric', autoComplete: 'one-time-code' }}
                value={loginForm.totpCode}
                onChange={(e) => setLoginForm((f) => ({ ...f, totpCode: e.target.value }))}
              />
              <Button type="submit" variant="contained" disabled={loading} fullWidth>
                {loading ? 'Signing in...' : 'Sign In'}
              </Button>
            </Stack>
          </Box>
        ) : !enrolment ? (
          <Box component="form" onSubmit={handleRegister}>
            <Stack spacing={1.5}>
              <TextField
                label="Full name" size="small" required autoFocus
                value={regForm.name}
                onChange={(e) => setRegForm((f) => ({ ...f, name: e.target.value }))}
              />
              <TextField
                label="Email" type="email" size="small" required
                value={regForm.email}
                onChange={(e) => setRegForm((f) => ({ ...f, email: e.target.value }))}
              />
              <TextField
                label="Password" type="password" size="small" required
                helperText="Min 12 chars with uppercase, lowercase, number, and symbol"
                value={regForm.password}
                onChange={(e) => setRegForm((f) => ({ ...f, password: e.target.value }))}
              />
              <Button type="submit" variant="contained" disabled={loading} fullWidth>
                {loading ? 'Creating account...' : 'Create Account & Set Up 2FA'}
              </Button>
            </Stack>
          </Box>
        ) : (
          <Box component="form" onSubmit={handleConfirmRegisterTotp}>
            <Stack spacing={1.5}>
              <Alert severity="info">
                Scan the QR code or add this secret to your authenticator app and enter the 6-digit code to activate 2FA.
              </Alert>
              {enrolment.otpauthUri && <TotpQrCode uri={enrolment.otpauthUri} size={148} />}
              {enrolment.secret && (
                <TextField label="TOTP Secret Key" value={enrolment.secret} InputProps={{ readOnly: true }} size="small" fullWidth />
              )}
              {enrolment.otpauthUri && (
                <TextField label="otpauth URI" value={enrolment.otpauthUri} InputProps={{ readOnly: true }} size="small" fullWidth />
              )}
              {Array.isArray(enrolment.recoveryCodes) && enrolment.recoveryCodes.length > 0 && (
                <Alert severity="warning">
                  <Typography variant="caption" display="block" fontWeight={600}>Save these recovery codes:</Typography>
                  <Typography variant="caption" component="pre" sx={{ m: 0, whiteSpace: 'pre-wrap', fontFamily: 'monospace' }}>
                    {enrolment.recoveryCodes.join('  ')}
                  </Typography>
                </Alert>
              )}
              <TextField
                label="6-Digit 2FA Code" size="small" required autoFocus
                placeholder="123456"
                inputProps={{ maxLength: 6, inputMode: 'numeric', autoComplete: 'one-time-code' }}
                value={regTotpCode}
                onChange={(e) => setRegTotpCode(e.target.value)}
              />
              <Button type="submit" variant="contained" disabled={loading} fullWidth>
                {loading ? 'Verifying 2FA...' : 'Verify 2FA & Continue'}
              </Button>
            </Stack>
          </Box>
        )}
      </DialogContent>
    </Dialog>
  );
}
