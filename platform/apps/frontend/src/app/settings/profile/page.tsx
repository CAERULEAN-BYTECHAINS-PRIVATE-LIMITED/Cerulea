'use client';

import { useEffect, useState } from 'react';
import { Container, Typography, TextField, Button, Stack, Alert, Paper, Divider, Chip } from '@mui/material';

interface OpenSession {
  id: string;
  rotationCount?: number;
  networkGroup: string;
  createdAt: string;
  current?: boolean;
}

export default function ProfilePage() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [openSessions, setOpenSessions] = useState<OpenSession[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [closingSessionId, setClosingSessionId] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const r = await fetch('/api/auth/me', { credentials: 'include' });
        if (r.ok) {
          const data = await r.json();
          const u = data.account ?? data.user ?? data;
          setName(u.name || '');
          setEmail(u.email || '');
          setOpenSessions(Array.isArray(u.openSessions) ? u.openSessions : []);
        } else {
          setErr('Not signed in');
        }
      } catch {
        setErr('Could not load profile');
      }
    })();
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null); setErr(null); setBusy(true);
    try {
      const r = await fetch('/api/auth/me', {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      });
      if (!r.ok) throw new Error('Could not update profile');
      const data = await r.json();
      const u = data.account ?? data;
      setName(u.name || name);
      setMsg('Profile updated');

      // ✅ Make the header/avatar refresh immediately
      window.dispatchEvent(new Event('cerulea-auth-changed'));
    } catch (e: any) {
      setErr(e.message || 'Update failed');
    } finally {
      setBusy(false);
    }
  };

  const closeSession = async (sessionId: string) => {
    setMsg(null);
    setErr(null);
    setClosingSessionId(sessionId);
    try {
      const r = await fetch(`/api/auth/sessions/${encodeURIComponent(sessionId)}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      if (!r.ok) {
        const body = await r.json().catch(() => ({}));
        throw new Error(body.message || 'Could not close session');
      }
      setOpenSessions((prev) => prev.filter((s) => s.id !== sessionId));
      setMsg('Session closed');
    } catch (e: any) {
      setErr(e.message || 'Could not close session');
    } finally {
      setClosingSessionId(null);
    }
  };

  return (
    <Container maxWidth="sm" sx={{ py: 8 }}>
      <Typography variant="h4" fontWeight={800} sx={{ mb: 2 }}>Profile</Typography>
      {msg && <Alert severity="success" sx={{ mb: 2 }}>{msg}</Alert>}
      {err && <Alert severity="error" sx={{ mb: 2 }}>{err}</Alert>}
      <form onSubmit={submit}>
        <Stack spacing={2}>
          <TextField label="Full name" value={name} onChange={(e) => setName(e.target.value)} fullWidth />
          <TextField label="Email" value={email} disabled fullWidth />
          <Button type="submit" variant="contained" disabled={busy}>
            {busy ? 'Saving…' : 'Save changes'}
          </Button>
        </Stack>
      </form>

      <Divider sx={{ my: 4 }} />
      <Typography variant="h6" fontWeight={700} sx={{ mb: 1.5 }}>
        Open sessions
      </Typography>
      {openSessions.length === 0 ? (
        <Typography variant="body2" color="text.secondary">
          No open sessions found.
        </Typography>
      ) : (
        <Stack spacing={1.5}>
          {openSessions.map((s) => (
            <Paper
              key={s.id}
              variant="outlined"
              sx={{ p: 2, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2 }}
            >
              <div>
                <Stack direction="row" spacing={1} alignItems="center">
                  <Typography variant="body2" fontWeight={600}>
                    Network: {s.networkGroup}
                  </Typography>
                  {s.current && <Chip label="Current session" size="small" color="primary" />}
                </Stack>
                <Typography variant="caption" color="text.secondary">
                  Started {new Date(s.createdAt).toLocaleString()}
                </Typography>
              </div>
              {!s.current && (
                <Button
                  size="small"
                  color="error"
                  variant="outlined"
                  disabled={closingSessionId === s.id}
                  onClick={() => void closeSession(s.id)}
                >
                  {closingSessionId === s.id ? 'Closing…' : 'Close session'}
                </Button>
              )}
            </Paper>
          ))}
        </Stack>
      )}
    </Container>
  );
}
