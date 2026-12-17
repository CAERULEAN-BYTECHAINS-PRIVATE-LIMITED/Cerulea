'use client';

import { useEffect, useState } from 'react';
import {
  Box, Typography, Paper, Stack, Chip, Button,
  Table, TableBody, TableCell, TableContainer, TableHead, TableRow,
  Dialog, DialogTitle, DialogContent, DialogActions,
  TextField, IconButton, Tooltip, Alert, Divider,
} from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import { fetchNodeRpc } from '@/lib/node-rpc-client';
import { useDashboardProject } from '@/context/DashboardProjectContext';
import AddIcon from '@mui/icons-material/Add';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import KeyIcon from '@mui/icons-material/Key';
import LockIcon from '@mui/icons-material/Lock';
import CheckIcon from '@mui/icons-material/Check';

type ApiKey = {
  id: string;
  name: string;
  projectId?: string | null;
  scopes: string[];
  created: string;
  lastUsed: string;
  preview: string;
  requestCount?: number;
};

type ApiReqLog = {
  id: string;
  method: string;
  endpoint: string;
  statusCode: string;
  durationMs: string;
  createdAt: string;
  deploymentId: string;
};

type ValidatorKey = {
  id: string;
  address: string;
  type: string;
  network: string;
  added: string;
};

const SCOPE_COLOR: Record<string, 'primary' | 'success' | 'warning' | 'error'> = {
  read: 'primary',
  write: 'warning',
  deploy: 'success',
  admin: 'error',
};

function CopyButton({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  const handleCopy = () => {
    navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <Tooltip title={copied ? 'Copied!' : 'Copy'} arrow>
      <IconButton size="small" onClick={handleCopy}>
        {copied ? <CheckIcon sx={{ fontSize: 14, color: 'success.main' }} /> : <ContentCopyIcon sx={{ fontSize: 14 }} />}
      </IconButton>
    </Tooltip>
  );
}

export default function KeysPage() {
  const theme = useTheme();
  const { selectedProjectId } = useDashboardProject();
  const [apiKeys, setApiKeys] = useState<ApiKey[]>([]);
  const [recentRequests, setRecentRequests] = useState<ApiReqLog[]>([]);
  const [validatorKeys, setValidatorKeys] = useState<ValidatorKey[]>([]);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [newKeyName, setNewKeyName] = useState('');
  const [generatedKey, setGeneratedKey] = useState<string | null>(null);
  const [revokeId, setRevokeId] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const [apiRes, keysRes, chainRes] = await Promise.all([
        fetch('/api/keys').then((r) => (r.ok ? r.json() : null)).catch(() => null),
        fetchNodeRpc<any[]>('cerulea_getValidatorKeys'),
        fetchNodeRpc<string>('system_chain'),
      ]);
      if (apiRes?.ok && Array.isArray(apiRes.keys)) {
        setApiKeys(apiRes.keys);
      }
      if (apiRes?.ok && Array.isArray(apiRes.recentRequests)) {
        setRecentRequests(apiRes.recentRequests);
      }
      const net = chainRes.ok && chainRes.result ? chainRes.result : 'Cerulea Node';
      if (keysRes.ok && Array.isArray(keysRes.result)) {
        setValidatorKeys(
          keysRes.result.map((vk: any, idx: number) => ({
            id: `vk-${idx}`,
            address: String(vk?.account || vk?.drawKey || vk?.address || `validator-${idx}`),
            type: vk?.sealKey ? 'Ed25519 / Seal' : 'Ed25519',
            network: net,
            added: 'On-chain',
          }))
        );
      }
    })();
  }, []);

  const handleGenerate = async () => {
    const res = await fetch('/api/keys', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: newKeyName || 'New API Key',
        projectId: selectedProjectId !== 'all' ? selectedProjectId : null,
        scopes: ['read', 'write'],
      }),
    });
    const data = await res.json().catch(() => null);
    if (res.ok && data?.ok && data.key) {
      setApiKeys((prev) => [data.key, ...prev]);
      setGeneratedKey(data.rawKey);
      setNewKeyName('');
    }
  };

  const handleRevoke = async (id: string) => {
    await fetch(`/api/keys/${id}`, { method: 'DELETE' });
    setApiKeys((prev) => prev.filter((k) => k.id !== id));
    setRevokeId(null);
  };

  return (
    <Box sx={{ width: '100%', p: { xs: 2, md: 3 }, maxWidth: 1280, mx: 'auto' }}>
      {/* Header */}
      <Stack direction={{ xs: 'column', sm: 'row' }} alignItems={{ sm: 'center' }} justifyContent="space-between" mb={3} gap={2}>
        <Box>
          <Typography variant="h4" fontWeight={700} sx={{ color: 'var(--c-on-surface)' }}>
            Workspace Access &amp; Signing Keys
          </Typography>
          <Typography variant="body2" sx={{ color: 'var(--c-on-surface-variant)' }}>
            Manage API keys, validator signing keys, and access credentials.
          </Typography>
        </Box>
        <Button
          variant="contained"
          startIcon={<AddIcon />}
          onClick={() => { setGeneratedKey(null); setDialogOpen(true); }}
          sx={{ borderRadius: 2, fontWeight: 700, textTransform: 'none', px: 2.5 }}
        >
          Generate Key
        </Button>
      </Stack>

      {/* API Keys */}
      <Paper variant="outlined" sx={{ borderRadius: 2.5, overflow: 'hidden', mb: 3, bgcolor: 'var(--c-surface-lowest)', borderColor: 'var(--c-outline-variant)' }}>
        <Box sx={{ px: 3, pt: 2.5, pb: 2, borderBottom: '1px solid var(--c-outline-variant)', bgcolor: 'var(--c-surface-low)' }}>
          <Stack direction="row" alignItems="center" gap={1} mb={0.5}>
            <KeyIcon fontSize="small" sx={{ color: 'primary.main' }} />
            <Typography variant="h6" fontWeight={800}>API Keys</Typography>
            <Chip label={apiKeys.length} size="small" sx={{ fontWeight: 700, ml: 0.5 }} />
          </Stack>
          <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 640 }}>
            API keys authenticate your backend services, CI/CD pipelines, and third-party integrations with the Cerulea platform. Each key can be scoped to specific permissions (read, write, deploy). Treat API keys like passwords: store them in environment variables, never commit them to source control, and rotate them regularly.
          </Typography>
        </Box>
        <TableContainer>
          <Table>
            <TableHead>
              <TableRow>
                {['Name', 'Key', 'Scopes', 'Requests', 'Created', 'Last Used', ''].map((h) => (
                  <TableCell key={h} sx={{ fontWeight: 700, color: 'text.secondary', fontSize: '0.75rem', letterSpacing: 0.5 }}>
                    {h.toUpperCase()}
                  </TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {apiKeys.map((key) => (
                <TableRow key={key.id} sx={{ '&:hover': { bgcolor: alpha(theme.palette.action.hover, 0.5) } }}>
                  <TableCell>
                    <Typography variant="body2" fontWeight={700}>{key.name}</Typography>
                  </TableCell>
                  <TableCell>
                    <Stack direction="row" alignItems="center" spacing={0.5}>
                      <Typography variant="body2" sx={{ fontFamily: 'monospace', color: 'text.secondary' }}>
                        {key.preview}
                      </Typography>
                      <CopyButton value={key.preview} />
                    </Stack>
                  </TableCell>
                  <TableCell>
                    <Stack direction="row" spacing={0.5} flexWrap="wrap">
                      {key.scopes.map((s) => (
                        <Chip
                          key={s}
                          label={s}
                          size="small"
                          color={SCOPE_COLOR[s] || 'default'}
                          variant="outlined"
                          sx={{ fontWeight: 700, fontSize: '0.65rem', height: 18 }}
                        />
                      ))}
                    </Stack>
                  </TableCell>
                  <TableCell>
                    <Chip label={key.requestCount ?? 0} size="small" variant="outlined" sx={{ fontWeight: 700, fontFamily: 'monospace' }} />
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2" color="text.secondary">{key.created}</Typography>
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2" color="text.secondary">{key.lastUsed}</Typography>
                  </TableCell>
                  <TableCell align="right">
                    <Tooltip title="Revoke key" arrow>
                      <IconButton
                        size="small"
                        color="error"
                        onClick={() => setRevokeId(key.id)}
                      >
                        <DeleteOutlineIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  </TableCell>
                </TableRow>
                ))}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>

      {/* Recent API Requests */}
      <Paper variant="outlined" sx={{ borderRadius: 3, overflow: 'hidden', mb: 4 }}>
        <Box sx={{ px: 3, pt: 2.5, pb: 2, borderBottom: `1px solid ${theme.palette.divider}` }}>
          <Stack direction="row" alignItems="center" gap={1}>
            <KeyIcon fontSize="small" sx={{ color: 'info.main' }} />
            <Typography variant="h6" fontWeight={800}>API Request Tracking</Typography>
            <Chip label={recentRequests.length} size="small" sx={{ fontWeight: 700, ml: 0.5 }} />
          </Stack>
        </Box>
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow>
                {['Method', 'Endpoint', 'Status', 'Latency', 'Timestamp'].map((h) => (
                  <TableCell key={h} sx={{ fontWeight: 700, color: 'text.secondary', fontSize: '0.75rem' }}>
                    {h.toUpperCase()}
                  </TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {recentRequests.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5}>
                    <Typography variant="body2" color="text.secondary">
                      No external /api/v1 requests recorded yet.
                    </Typography>
                  </TableCell>
                </TableRow>
              ) : (
                recentRequests.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell>
                      <Chip label={r.method} size="small" variant="outlined" color={r.method === 'POST' ? 'primary' : 'default'} sx={{ fontFamily: 'monospace', fontWeight: 700 }} />
                    </TableCell>
                    <TableCell>
                      <Typography variant="caption" fontFamily="monospace">{r.endpoint}</Typography>
                    </TableCell>
                    <TableCell>
                      <Chip label={r.statusCode} size="small" color={r.statusCode.startsWith('2') ? 'success' : 'error'} variant="outlined" />
                    </TableCell>
                    <TableCell>
                      <Typography variant="caption" fontFamily="monospace">{r.durationMs} ms</Typography>
                    </TableCell>
                    <TableCell>
                      <Typography variant="caption" color="text.secondary">{r.createdAt}</Typography>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>

      {/* Validator Keys */}
      <Paper variant="outlined" sx={{ borderRadius: 3, overflow: 'hidden' }}>
        <Box sx={{ px: 3, pt: 2.5, pb: 2, borderBottom: `1px solid ${theme.palette.divider}` }}>
          <Stack direction="row" alignItems="center" gap={1} mb={0.5}>
            <LockIcon fontSize="small" sx={{ color: 'secondary.main' }} />
            <Typography variant="h6" fontWeight={800}>Validator Keys</Typography>
            <Chip label={validatorKeys.length} size="small" sx={{ fontWeight: 700, ml: 0.5 }} />
          </Stack>
          <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 640 }}>
            Validator keys are cryptographic Ed25519 signing keys assigned to nodes that participate in your network's Dynamic Consensus Framework (DCF). These keys sign blocks and attestations to prove the node's identity and finality vote. Never share private validator keys; compromise can disrupt consensus quorum.
          </Typography>
        </Box>
        <TableContainer>
          <Table>
            <TableHead>
              <TableRow>
                {['Address', 'Type', 'Network', 'Added', ''].map((h) => (
                  <TableCell key={h} sx={{ fontWeight: 700, color: 'text.secondary', fontSize: '0.75rem', letterSpacing: 0.5 }}>
                    {h.toUpperCase()}
                  </TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {validatorKeys.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5}>
                    <Typography variant="body2" color="text.secondary">
                      No active validator keys returned by cerulea-node.
                    </Typography>
                  </TableCell>
                </TableRow>
              ) : (
                validatorKeys.map((vk) => (
                <TableRow key={vk.id} sx={{ '&:hover': { bgcolor: alpha(theme.palette.action.hover, 0.5) } }}>
                  <TableCell>
                    <Stack direction="row" alignItems="center" spacing={0.5}>
                      <Typography variant="body2" sx={{ fontFamily: 'monospace', fontWeight: 600 }}>
                        {vk.address}
                      </Typography>
                      <CopyButton value={vk.address} />
                    </Stack>
                  </TableCell>
                  <TableCell>
                    <Chip
                      label={vk.type}
                      size="small"
                      variant="outlined"
                      color="secondary"
                      sx={{ fontWeight: 700, fontSize: '0.7rem' }}
                    />
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2" color="text.secondary">{vk.network}</Typography>
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2" color="text.secondary">{vk.added}</Typography>
                  </TableCell>
                  <TableCell align="right">
                    <Button size="small" variant="outlined" sx={{ borderRadius: 999, fontSize: '0.7rem' }}>
                      Export
                    </Button>
                  </TableCell>
                </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>

      {/* Generate Key Dialog */}
      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} maxWidth="sm" fullWidth
        PaperProps={{ sx: { borderRadius: 3 } }}>
        <DialogTitle sx={{ fontWeight: 800 }}>Generate New API Key</DialogTitle>
        <DialogContent>
          {!generatedKey ? (
            <Stack spacing={2.5} pt={1}>
              <TextField
                label="Key Name"
                placeholder="e.g. Production Backend"
                value={newKeyName}
                onChange={(e) => setNewKeyName(e.target.value)}
                fullWidth
                size="small"
              />
              <Typography variant="caption" color="text.secondary">
                The key will be shown only once. Store it securely after generation.
              </Typography>
            </Stack>
          ) : (
            <Stack spacing={2} pt={1}>
              <Alert severity="warning" sx={{ borderRadius: 2 }}>
                Copy this key now; it will not be shown again.
              </Alert>
              <Paper
                variant="outlined"
                sx={{
                  p: 2, borderRadius: 2,
                  bgcolor: alpha(theme.palette.success.main, 0.05),
                  borderColor: alpha(theme.palette.success.main, 0.3),
                }}
              >
                <Stack direction="row" alignItems="center" justifyContent="space-between">
                  <Typography variant="body2" sx={{ fontFamily: 'monospace', wordBreak: 'break-all' }}>
                    {generatedKey}
                  </Typography>
                  <CopyButton value={generatedKey} />
                </Stack>
              </Paper>
            </Stack>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setDialogOpen(false)} sx={{ borderRadius: 999 }}>
            {generatedKey ? 'Done' : 'Cancel'}
          </Button>
          {!generatedKey && (
            <Button
              variant="contained"
              onClick={handleGenerate}
              disabled={!newKeyName.trim()}
              sx={{ borderRadius: 999, fontWeight: 700 }}
            >
              Generate
            </Button>
          )}
        </DialogActions>
      </Dialog>

      {/* Revoke Confirm Dialog */}
      <Dialog open={!!revokeId} onClose={() => setRevokeId(null)} maxWidth="xs" fullWidth
        PaperProps={{ sx: { borderRadius: 3 } }}>
        <DialogTitle sx={{ fontWeight: 800 }}>Revoke API Key?</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary">
            This action is irreversible. Any service using this key will lose access immediately.
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setRevokeId(null)} sx={{ borderRadius: 999 }}>Cancel</Button>
          <Button
            variant="contained"
            color="error"
            onClick={() => revokeId && handleRevoke(revokeId)}
            sx={{ borderRadius: 999, fontWeight: 700 }}
          >
            Revoke
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
