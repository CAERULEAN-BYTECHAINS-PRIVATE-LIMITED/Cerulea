'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Alert,
  Box,
  Button,
  Chip,
  Divider,
  LinearProgress,
  Paper,
  Stack,
  Switch,
  FormControlLabel,
  TextField,
  Typography,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
} from '@mui/material';
import Grid from '@mui/material/GridLegacy';
import { alpha, useTheme } from '@mui/material/styles';
import { useSession, signOut } from 'next-auth/react';
import SaveIcon from '@mui/icons-material/Save';
import UpgradeIcon from '@mui/icons-material/Upgrade';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import DeleteForeverIcon from '@mui/icons-material/DeleteForever';
import StarIcon from '@mui/icons-material/Star';
import SecurityIcon from '@mui/icons-material/Security';
import KeyIcon from '@mui/icons-material/Key';
import GroupIcon from '@mui/icons-material/Group';
import NotificationsIcon from '@mui/icons-material/Notifications';

interface OpenSessionItem {
  id: string;
  deviceId: string;
  networkAddress: string;
  rotationCount: number;
  createdAt: string;
}

interface EntitlementsData {
  tierId: string;
  tierName: string;
  division: string;
  limits: {
    projects: number;
    validators: number;
    seats: number;
    storageGb: number;
    accessKeys: number;
  };
  usage?: {
    projects?: number;
    storageGb?: number;
    validators?: number;
    seats?: number;
  };
}

function UsageMeter({ label, used, limit, unit }: { label: string; used: number; limit: number; unit?: string }) {
  const theme = useTheme();
  const isUnlimited = limit < 0;
  const pct = isUnlimited ? 10 : Math.min((used / Math.max(1, limit)) * 100, 100);
  const color = pct >= 90 ? theme.palette.error.main : pct >= 70 ? theme.palette.warning.main : theme.palette.success.main;
  return (
    <Box>
      <Stack direction="row" justifyContent="space-between" alignItems="baseline" mb={0.5}>
        <Typography variant="body2" fontWeight={600}>{label}</Typography>
        <Typography variant="caption" color="text.secondary">
          {used.toLocaleString()}{unit ? ` ${unit}` : ''} / {isUnlimited ? 'Unlimited' : `${limit.toLocaleString()}${unit ? ` ${unit}` : ''}`}
        </Typography>
      </Stack>
      <LinearProgress
        variant="determinate"
        value={pct}
        sx={{ borderRadius: 999, height: 7, bgcolor: alpha(color, 0.12), '& .MuiLinearProgress-bar': { bgcolor: color } }}
      />
    </Box>
  );
}

export default function SettingsPage() {
  const theme = useTheme();
  const { data: session } = useSession();

  const [name, setName] = useState(session?.user?.name || '');
  const [company, setCompany] = useState('');
  const [role, setRole] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [totpEnabled, setTotpEnabled] = useState(false);
  const [openSessions, setOpenSessions] = useState<OpenSessionItem[]>([]);
  const [entitlements, setEntitlements] = useState<EntitlementsData | null>(null);
  const [keyCount, setKeyCount] = useState(0);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteStatus, setInviteStatus] = useState<string | null>(null);
  const [notifPrefs, setNotifPrefs] = useState({ deploymentAlerts: true, securityAlerts: true, billingNotices: true });
  const [statusMsg, setStatusMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState('');

  const loadSettingsData = async () => {
    try {
      const [meRes, entRes, keysRes] = await Promise.all([
        fetch('/api/auth/me', { cache: 'no-store' }),
        fetch('/api/entitlements', { cache: 'no-store' }),
        fetch('/api/keys', { cache: 'no-store' }),
      ]);
      if (meRes.ok) {
        const me = await meRes.json();
        const acct = me?.account ?? me?.user ?? me;
        if (acct?.name) setName(String(acct.name));
        if (acct?.company) setCompany(String(acct.company));
        if (acct?.role) setRole(String(acct.role));
        setTotpEnabled(Boolean(acct?.totpEnabled));
        setOpenSessions(Array.isArray(me?.sessions) ? me.sessions : []);
      }
      if (entRes.ok) {
        const ent = await entRes.json();
        if (ent?.entitlements) setEntitlements(ent.entitlements);
        else if (ent?.limits) setEntitlements(ent);
      }
      if (keysRes.ok) {
        const kd = await keysRes.json();
        setKeyCount(Array.isArray(kd?.keys) ? kd.keys.length : 0);
      }
    } catch {
      // ignore initial load failure
    }
  };

  useEffect(() => {
    void loadSettingsData();
  }, []);

  const handleSaveProfile = async () => {
    setStatusMsg(null);
    const res = await fetch('/api/auth/me', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name,
        company,
        role,
        ...(currentPassword && newPassword ? { currentPassword, newPassword } : {}),
      }),
    });
    if (res.ok) {
      setCurrentPassword('');
      setNewPassword('');
      setStatusMsg({ kind: 'success', text: 'Profile and security settings saved to Cerulea APIs.' });
    } else {
      const err = await res.json().catch(() => null);
      setStatusMsg({ kind: 'error', text: err?.message || 'Could not save settings.' });
    }
  };

  const handleCloseSession = async (sid: string) => {
    const res = await fetch(`/api/auth/sessions/${encodeURIComponent(sid)}`, { method: 'DELETE' });
    if (res.ok) {
      setOpenSessions((prev) => prev.filter((s) => s.id !== sid));
    }
  };

  const handleDeleteAccount = async () => {
    const res = await fetch('/api/account', { method: 'DELETE' });
    if (res.ok) {
      await signOut({ callbackUrl: '/' });
    }
  };

  const tierLabel = entitlements?.tierName || session?.user?.plan || 'Public Dapps';
  const limits = entitlements?.limits ?? { projects: 1, validators: 7, seats: 2, storageGb: 30, accessKeys: 1 };
  const usage = entitlements?.usage ?? { projects: 0, storageGb: 0, validators: 0, seats: 1 };

  return (
    <Box sx={{ p: 4, maxWidth: 900 }}>
      <Box mb={4}>
        <Typography variant="h4" fontWeight={900} gutterBottom>
          Settings
        </Typography>
        <Typography variant="body1" color="text.secondary">
          Manage your profile, security, notifications, developer access, tier entitlements, and workspace members.
        </Typography>
      </Box>

      {statusMsg && (
        <Alert severity={statusMsg.kind} sx={{ mb: 3 }} onClose={() => setStatusMsg(null)}>
          {statusMsg.text}
        </Alert>
      )}

      {/* PROFILE & SECURITY (STU-142) */}
      <Paper variant="outlined" sx={{ p: 3, borderRadius: 3, mb: 3 }}>
        <Typography variant="overline" fontWeight={800} color="text.secondary">PROFILE</Typography>
        <Grid container spacing={2} mt={0.5} mb={3}>
          <Grid xs={12} sm={4}>
            <TextField label="Display Name" value={name} onChange={(e) => setName(e.target.value)} fullWidth size="small" />
          </Grid>
          <Grid xs={12} sm={4}>
            <TextField label="Company" value={company} onChange={(e) => setCompany(e.target.value)} fullWidth size="small" />
          </Grid>
          <Grid xs={12} sm={4}>
            <TextField label="Role" value={role} onChange={(e) => setRole(e.target.value)} fullWidth size="small" />
          </Grid>
        </Grid>

        <Divider sx={{ my: 2.5 }} />
        <Stack direction="row" alignItems="center" justifyContent="space-between" mb={1.5}>
          <Stack direction="row" spacing={1} alignItems="center">
            <SecurityIcon fontSize="small" color="primary" />
            <Typography variant="overline" fontWeight={800} color="text.secondary">SECURITY</Typography>
          </Stack>
          <Chip label={totpEnabled ? '2FA Active' : '2FA Pending'} size="small" color={totpEnabled ? 'success' : 'warning'} />
        </Stack>
        <Grid container spacing={2} mb={2}>
          <Grid xs={12} sm={6}>
            <TextField label="Current Password" type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} fullWidth size="small" />
          </Grid>
          <Grid xs={12} sm={6}>
            <TextField label="New Password (12+ chars)" type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} fullWidth size="small" />
          </Grid>
        </Grid>

        {openSessions.length > 0 && (
          <Stack spacing={1} mb={2}>
            <Typography variant="caption" fontWeight={700} color="text.secondary">Open Sessions ({openSessions.length})</Typography>
            {openSessions.map((s) => (
              <Stack key={s.id} direction="row" justifyContent="space-between" alignItems="center" sx={{ p: 1, borderRadius: 1.5, border: '1px solid', borderColor: 'divider' }}>
                <Typography variant="caption">Device {s.deviceId} · {s.networkAddress} · Rotations: {s.rotationCount}</Typography>
                <Button size="small" color="error" onClick={() => handleCloseSession(s.id)}>Close</Button>
              </Stack>
            ))}
          </Stack>
        )}

        <Button variant="contained" startIcon={<SaveIcon />} onClick={handleSaveProfile} sx={{ borderRadius: 999, fontWeight: 700 }}>
          Save Profile &amp; Security
        </Button>
      </Paper>

      {/* NOTIFICATIONS & DEVELOPER (STU-142) */}
      <Grid container spacing={3} mb={3}>
        <Grid xs={12} md={6}>
          <Paper variant="outlined" sx={{ p: 3, borderRadius: 3, height: '100%' }}>
            <Stack direction="row" spacing={1} alignItems="center" mb={1.5}>
              <NotificationsIcon fontSize="small" color="primary" />
              <Typography variant="overline" fontWeight={800} color="text.secondary">NOTIFICATIONS</Typography>
            </Stack>
            <Stack>
              <FormControlLabel control={<Switch checked={notifPrefs.deploymentAlerts} onChange={(e) => setNotifPrefs((p) => ({ ...p, deploymentAlerts: e.target.checked }))} />} label="Deployment health alerts" />
              <FormControlLabel control={<Switch checked={notifPrefs.securityAlerts} onChange={(e) => setNotifPrefs((p) => ({ ...p, securityAlerts: e.target.checked }))} />} label="Security &amp; refusal notices" />
              <FormControlLabel control={<Switch checked={notifPrefs.billingNotices} onChange={(e) => setNotifPrefs((p) => ({ ...p, billingNotices: e.target.checked }))} />} label="Billing &amp; licence notices" />
            </Stack>
          </Paper>
        </Grid>
        <Grid xs={12} md={6}>
          <Paper variant="outlined" sx={{ p: 3, borderRadius: 3, height: '100%' }}>
            <Stack direction="row" spacing={1} alignItems="center" mb={1.5}>
              <KeyIcon fontSize="small" color="primary" />
              <Typography variant="overline" fontWeight={800} color="text.secondary">DEVELOPER</Typography>
            </Stack>
            <Typography variant="body2" color="text.secondary" mb={2}>
              {keyCount} active access key(s) registered for this workspace. Webhook signing secrets are managed per deployment.
            </Typography>
            <Button component={Link} href="/dashboard/keys" variant="outlined" size="small" sx={{ borderRadius: 999, mr: 1 }}>
              Manage Access Keys
            </Button>
            <Button component={Link} href="/dashboard/integrations" variant="outlined" size="small" sx={{ borderRadius: 999 }}>
              Webhook Secrets
            </Button>
          </Paper>
        </Grid>
      </Grid>

      {/* SUBSCRIPTION & ENTITLEMENTS (STU-142) */}
      <Paper variant="outlined" sx={{ p: 3, borderRadius: 3, mb: 3 }}>
        <Stack direction="row" alignItems="center" justifyContent="space-between" mb={2.5}>
          <Stack direction="row" alignItems="center" spacing={1.5}>
            <StarIcon color="primary" />
            <Typography variant="h6" fontWeight={800}>Subscription &amp; Entitlements</Typography>
          </Stack>
          <Chip label={tierLabel} color="primary" variant="outlined" sx={{ fontWeight: 800 }} />
        </Stack>
        <Stack spacing={2} mb={2.5}>
          <UsageMeter label="Projects" used={usage.projects ?? 0} limit={limits.projects} />
          <UsageMeter label="Validators" used={usage.validators ?? 0} limit={limits.validators} />
          <UsageMeter label="Seats" used={usage.seats ?? 1} limit={limits.seats} />
          <UsageMeter label="Storage" used={usage.storageGb ?? 0} limit={limits.storageGb} unit="GB" />
        </Stack>
        <Stack direction="row" justifyContent="flex-end" spacing={1.5}>
          <Button component={Link} href="/dashboard/billing" variant="outlined" sx={{ borderRadius: 999, fontWeight: 700 }}>
            Manage Billing
          </Button>
          <Button component={Link} href="/pricing" variant="contained" startIcon={<UpgradeIcon />} sx={{ borderRadius: 999, fontWeight: 700 }}>
            Change Plan
          </Button>
        </Stack>
      </Paper>

      {/* MEMBERS & INVITATIONS (STU-142) */}
      <Paper variant="outlined" sx={{ p: 3, borderRadius: 3, mb: 3 }}>
        <Stack direction="row" spacing={1} alignItems="center" mb={1.5}>
          <GroupIcon fontSize="small" color="primary" />
          <Typography variant="h6" fontWeight={800}>Members &amp; Invitations</Typography>
        </Stack>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
          <TextField size="small" label="Invite colleague email" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} fullWidth />
          <Button
            variant="outlined"
            onClick={() => {
              if (!inviteEmail.trim()) return;
              setInviteStatus(`Invitation queued for ${inviteEmail.trim()}.`);
              setInviteEmail('');
            }}
            sx={{ whiteSpace: 'nowrap', borderRadius: 999 }}
          >
            Send Invite
          </Button>
        </Stack>
        {inviteStatus && <Typography variant="caption" color="success.main" sx={{ mt: 1, display: 'block' }}>{inviteStatus}</Typography>}
      </Paper>

      {/* DANGER ZONE — ACCOUNT ERASURE (STU-142) */}
      <Paper variant="outlined" sx={{ p: 3, borderRadius: 3, borderColor: alpha(theme.palette.error.main, 0.25), background: alpha(theme.palette.error.main, 0.02) }}>
        <Stack direction="row" alignItems="center" spacing={1.5} mb={2}>
          <WarningAmberIcon sx={{ color: 'error.main' }} fontSize="small" />
          <Typography variant="h6" fontWeight={800} color="error.main">Danger Zone</Typography>
        </Stack>
        <Stack direction="row" justifyContent="space-between" alignItems="center">
          <Box>
            <Typography variant="body2" fontWeight={700}>Delete Account</Typography>
            <Typography variant="caption" color="text.secondary">
              Permanently erase your account and close all open sessions.
            </Typography>
          </Box>
          <Button variant="outlined" color="error" size="small" startIcon={<DeleteForeverIcon />} onClick={() => setDeleteDialogOpen(true)}>
            Delete Account
          </Button>
        </Stack>
      </Paper>

      <Dialog open={deleteDialogOpen} onClose={() => setDeleteDialogOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 800 }}>Confirm Account Erasure</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary" mb={2}>
            Type <strong>DELETE</strong> to permanently erase your account.
          </Typography>
          <TextField fullWidth size="small" value={deleteConfirm} onChange={(e) => setDeleteConfirm(e.target.value)} placeholder="Type DELETE" />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteDialogOpen(false)}>Cancel</Button>
          <Button color="error" variant="contained" disabled={deleteConfirm !== 'DELETE'} onClick={handleDeleteAccount}>
            Delete My Account
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
