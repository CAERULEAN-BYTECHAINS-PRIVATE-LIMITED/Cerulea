'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import {
  Box,
  Typography,
  Paper,
  CircularProgress,
  TextField,
  Button,
  Container,
  Stack,
  Chip,
  Alert,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  MenuItem,
  Select,
  FormControl,
  InputLabel,
} from '@mui/material';
import SendIcon from '@mui/icons-material/Send';
import RefreshIcon from '@mui/icons-material/Refresh';
import { decodeChainBytes, fetchNodeRpc } from '@/lib/node-rpc-client';

type ActionParam = {
  name: string;
  kind: string;
};

type ActionMeta = {
  id: string;
  summary?: string;
  parameters: ActionParam[];
};

type ProjectRecord = {
  id: string;
  name: string;
  slug: string;
  description?: string;
  status?: string;
  schemaJson?: string | { entities?: any[] };
  blueprint?:
    | string
    | {
        deploymentId?: string;
        txHash?: string;
        collections?: string[];
        actions?: ActionMeta[];
      };
};

export default function DeployedAppPage() {
  const { slug } = useParams();
  const slugStr = Array.isArray(slug) ? slug[0] : String(slug || '');

  const [project, setProject] = useState<ProjectRecord | null>(null);
  const [deploymentId, setDeploymentId] = useState<string | null>(null);
  const [collections, setCollections] = useState<any[]>([]);
  const [selectedCollection, setSelectedCollection] = useState<string>('');
  const [actions, setActions] = useState<ActionMeta[]>([]);
  const [selectedActionId, setSelectedActionId] = useState<string>('');
  const [formValues, setFormValues] = useState<Record<string, string>>({});
  const [records, setRecords] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);

  const loadRecords = useCallback(async (depId: string, collectionName: string) => {
    if (!collectionName) return;
    const recRes = await fetchNodeRpc<any[]>('cerulea_getRecords', [collectionName, null, 25, depId]);
    if (recRes.ok && Array.isArray(recRes.result)) {
      setRecords(recRes.result);
    }
  }, []);

  const loadChainState = useCallback(
    async (depId: string, preferredCol?: string) => {
      const colRes = await fetchNodeRpc<any[]>('cerulea_getCollections', [depId]);
      if (colRes.ok && Array.isArray(colRes.result)) {
        setCollections(colRes.result);
        const firstCol = preferredCol || decodeChainBytes(colRes.result[0]?.name ?? colRes.result[0]) || '';
        if (firstCol) {
          setSelectedCollection(firstCol);
          await loadRecords(depId, firstCol);
        }
      }
    },
    [loadRecords]
  );

  useEffect(() => {
    async function init() {
      try {
        const res = await fetch('/api/projects');
        if (!res.ok) {
          setStatusMsg({ type: 'error', text: 'Sign in to access this deployed dApp.' });
          setLoading(false);
          return;
        }
        const data = await res.json();
        const matched: ProjectRecord | undefined = (data.projects || []).find(
          (p: ProjectRecord) => p.slug === slugStr || p.id === slugStr
        );
        if (!matched) {
          setStatusMsg({ type: 'error', text: `No project found for "${slugStr}".` });
          setLoading(false);
          return;
        }
        let found: ProjectRecord = matched;
        try {
          const detailRes = await fetch(`/api/projects/${matched.id}`);
          if (detailRes.ok) {
            const detailJson = await detailRes.json();
            if (detailJson?.project) found = detailJson.project;
          }
        } catch {}
        setProject(found);

        let depId: string | null = null;
        let storedActions: ActionMeta[] = [];
        let firstCol: string | undefined;

        if (found.blueprint) {
          const bp = typeof found.blueprint === 'string' ? JSON.parse(found.blueprint) : found.blueprint;
          if (bp?.deploymentId) depId = String(bp.deploymentId);
          if (Array.isArray(bp?.actions)) storedActions = bp.actions;
          if (Array.isArray(bp?.collections) && bp.collections.length > 0) firstCol = bp.collections[0];
        }

        if (storedActions.length === 0 && found.schemaJson) {
          try {
            const parsedSchema =
              typeof found.schemaJson === 'string' ? JSON.parse(found.schemaJson) : found.schemaJson;
            if (Array.isArray(parsedSchema?.entities)) {
              storedActions = parsedSchema.entities.map((ent: any) => {
                const colIdent = String(ent?.name || 'record')
                  .toLowerCase()
                  .replace(/[^a-z0-9_]/g, '_');
                const fields = Array.isArray(ent?.fields) ? ent.fields : [];
                return {
                  id: `create_${colIdent}`,
                  summary: `Create a record in ${colIdent}.`,
                  parameters:
                    fields.length > 0
                      ? fields.map((f: any) => ({
                          name: String(f?.name || 'value').replace(/[^a-zA-Z0-9_]/g, '_'),
                          kind: String(f?.type || 'Text'),
                        }))
                      : [{ name: 'id', kind: 'Text' }],
                };
              });
              if (!firstCol && parsedSchema.entities[0]?.name) {
                firstCol = String(parsedSchema.entities[0].name)
                  .toLowerCase()
                  .replace(/[^a-z0-9_]/g, '_');
              }
            }
          } catch {}
        }

        if (!depId) {
          setStatusMsg({
            type: 'info',
            text: 'This project has not been deployed on-chain yet. Deploy it from Studio Step 6 first.',
          });
        }

        setDeploymentId(depId);
        setActions(storedActions);
        if (storedActions.length > 0) {
          setSelectedActionId(storedActions[0].id);
        }

        if (depId) {
          await loadChainState(depId, firstCol);
        }
      } catch (err: any) {
        setStatusMsg({ type: 'error', text: err?.message || 'Failed to load dApp' });
      } finally {
        setLoading(false);
      }
    }
    if (slugStr) init();
  }, [slugStr, loadChainState]);

  const activeAction = actions.find((a) => a.id === selectedActionId) || null;

  const handleSubmitAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deploymentId || !activeAction) return;
    setSubmitting(true);
    setStatusMsg(null);
    try {
      const argsPayload: Record<string, unknown> = {};
      const paramTypes: Record<string, string> = {};
      for (const param of activeAction.parameters) {
        const raw = formValues[param.name] ?? '';
        paramTypes[param.name] = param.kind;
        if (param.kind.toLowerCase().includes('int')) {
          argsPayload[param.name] = Number(raw || 0);
        } else if (param.kind.toLowerCase().includes('bool')) {
          argsPayload[param.name] = raw === 'true';
        } else {
          argsPayload[param.name] = raw;
        }
      }

      const res = await fetch('/api/chain/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deploymentId,
          action: activeAction.id,
          args: argsPayload,
          paramTypes,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setStatusMsg({ type: 'error', text: json.error || 'Failed to submit action to Cerulea node' });
        return;
      }
      setStatusMsg({ type: 'success', text: `Submitted "${activeAction.id}" on-chain! txHash: ${json.txHash}` });
      setFormValues({});
      if (selectedCollection) {
        setTimeout(() => loadRecords(deploymentId, selectedCollection), 2000);
      }
    } catch (err: any) {
      setStatusMsg({ type: 'error', text: err?.message || 'Submission failed' });
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 10 }}>
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Container maxWidth="md" sx={{ py: 5 }}>
      <Stack direction="row" alignItems="center" justifyContent="space-between" mb={1}>
        <Typography variant="h4" fontWeight={900}>
          {project?.name || slugStr}
        </Typography>
        <Stack direction="row" spacing={1}>
          <Chip
            label={deploymentId ? `On-Chain: ${deploymentId.slice(0, 12)}…` : 'Not Deployed On-Chain'}
            color={deploymentId ? 'success' : 'warning'}
            variant="outlined"
            size="small"
          />
          {deploymentId && selectedCollection && (
            <Button
              size="small"
              variant="outlined"
              startIcon={<RefreshIcon />}
              onClick={() => loadRecords(deploymentId, selectedCollection)}
            >
              Refresh
            </Button>
          )}
        </Stack>
      </Stack>

      <Typography variant="body2" color="text.secondary" mb={3}>
        {project?.description || 'Cerulea Public-Chain dApp generated from your Studio Blueprint.'}
      </Typography>

      {statusMsg && (
        <Alert severity={statusMsg.type} sx={{ mb: 3 }}>
          {statusMsg.text}
        </Alert>
      )}

      <Paper variant="outlined" sx={{ p: 3, borderRadius: 3, mb: 4 }}>
        <Stack direction="row" alignItems="center" justifyContent="space-between" mb={2}>
          <Typography variant="h6" fontWeight={800}>
            Execute Blueprint Action
          </Typography>
          {actions.length > 0 && (
            <FormControl size="small" sx={{ minWidth: 220 }}>
              <InputLabel>Action</InputLabel>
              <Select
                label="Action"
                value={selectedActionId}
                onChange={(e) => {
                  setSelectedActionId(String(e.target.value));
                  setFormValues({});
                }}
              >
                {actions.map((a) => (
                  <MenuItem key={a.id} value={a.id}>
                    {a.id}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          )}
        </Stack>

        {!activeAction ? (
          <Typography variant="body2" color="text.secondary">
            No Blueprint actions found yet. Build your entities in Studio Step 3 and deploy in Step 6.
          </Typography>
        ) : (
          <Box component="form" onSubmit={handleSubmitAction}>
            <Stack spacing={2}>
              {activeAction.parameters.map((param) => (
                <TextField
                  key={param.name}
                  label={`${param.name} (${param.kind})`}
                  required
                  value={formValues[param.name] || ''}
                  onChange={(e) =>
                    setFormValues((prev) => ({ ...prev, [param.name]: e.target.value }))
                  }
                  size="small"
                  fullWidth
                />
              ))}
              <Box>
                <Button
                  type="submit"
                  variant="contained"
                  disabled={submitting || !deploymentId}
                  startIcon={<SendIcon />}
                  sx={{ borderRadius: 999, fontWeight: 700 }}
                >
                  {submitting ? 'Submitting to Chain…' : `Run ${activeAction.id}`}
                </Button>
              </Box>
            </Stack>
          </Box>
        )}
      </Paper>

      <Paper variant="outlined" sx={{ borderRadius: 3, overflow: 'hidden' }}>
        <Stack
          direction="row"
          alignItems="center"
          justifyContent="space-between"
          sx={{ px: 3, py: 2, borderBottom: 1, borderColor: 'divider' }}
        >
          <Typography variant="h6" fontWeight={800}>
            On-Chain Records ({records.length})
          </Typography>
          {collections.length > 0 && (
            <FormControl size="small" sx={{ minWidth: 200 }}>
              <InputLabel>Collection</InputLabel>
              <Select
                label="Collection"
                value={selectedCollection}
                onChange={(e) => {
                  const col = String(e.target.value);
                  setSelectedCollection(col);
                  if (deploymentId) loadRecords(deploymentId, col);
                }}
              >
                {collections.map((c) => {
                  const cname = decodeChainBytes(c?.name ?? c);
                  return (
                    <MenuItem key={cname} value={cname}>
                      {cname}
                    </MenuItem>
                  );
                })}
              </Select>
            </FormControl>
          )}
        </Stack>
        {records.length === 0 ? (
          <Box sx={{ p: 3 }}>
            <Typography variant="body2" color="text.secondary">
              No on-chain records yet in "{selectedCollection || 'collection'}". Submit an action above and click Refresh.
            </Typography>
          </Box>
        ) : (
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>KEY</TableCell>
                  <TableCell>VALUE</TableCell>
                  <TableCell>VERSION</TableCell>
                  <TableCell>BLOCK</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {records.map((r, idx) => (
                  <TableRow key={idx}>
                    <TableCell>
                      <Typography variant="caption" sx={{ fontFamily: 'monospace' }}>
                        {decodeChainBytes(r.key) || String(idx)}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Typography variant="caption" sx={{ fontFamily: 'monospace' }}>
                        {decodeChainBytes(r.value) || '(encrypted/empty)'}
                      </Typography>
                    </TableCell>
                    <TableCell>v{r.version ?? 1}</TableCell>
                    <TableCell>#{r.changed_block ?? r.created_block ?? 0}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Paper>
      {deploymentId && (
        <Paper variant="outlined" sx={{ p: 3, borderRadius: 3, mt: 4 }}>
          <Stack direction="row" alignItems="center" justifyContent="space-between" mb={1.5}>
            <Typography variant="h6" fontWeight={800}>
              External Frontend API
            </Typography>
            <Chip label="REST + CORS" size="small" color="primary" variant="outlined" />
          </Stack>
          <Typography variant="body2" color="text.secondary" mb={2}>
            Use your API key from <strong>Dashboard → Keys &amp; Access</strong> to call this deployment from any external website or backend.
          </Typography>
          <Box
            component="pre"
            sx={{
              p: 2,
              borderRadius: 2,
              bgcolor: 'action.hover',
              fontFamily: 'monospace',
              fontSize: '0.78rem',
              overflowX: 'auto',
              m: 0,
            }}
          >{`// 1. Discover schema & actions
GET /api/v1/deployments/${deploymentId}/schema

// 2. Read on-chain records
GET /api/v1/deployments/${deploymentId}/records?collection=${selectedCollection || 'user'}

// 3. Execute "${activeAction?.id || 'create_user'}" from your own site
await fetch("${typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000'}/api/v1/deployments/${deploymentId}/actions/${activeAction?.id || 'create_user'}", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "Authorization": "Bearer YOUR_CERULEA_API_KEY"
  },
  body: JSON.stringify({ args: { ${activeAction?.parameters?.map((p) => `${p.name}: "..."`).join(', ') || 'id: "1"'} } })
});`}</Box>
        </Paper>
      )}
    </Container>
  );
}
