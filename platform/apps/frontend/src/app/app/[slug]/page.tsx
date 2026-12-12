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
  blueprintJson?: string;
  buildStateJson?: string;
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
  const [rpcUrl, setRpcUrl] = useState<string | undefined>();
  const [collections, setCollections] = useState<any[]>([]);
  const [selectedCollection, setSelectedCollection] = useState<string>('');
  const [actions, setActions] = useState<ActionMeta[]>([]);
  const [selectedActionId, setSelectedActionId] = useState<string>('');
  const [formValues, setFormValues] = useState<Record<string, string>>({});
  const [records, setRecords] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);

  const loadRecords = useCallback(async (depId: string, collectionName: string, targetRpc?: string) => {
    if (!collectionName) return;
    const recRes = await fetchNodeRpc<any[]>('cerulea_getRecords', [collectionName, null, 25, depId], targetRpc);
    if (recRes.ok && Array.isArray(recRes.result)) {
      setRecords(recRes.result);
    }
  }, []);

  const loadChainState = useCallback(
    async (depId: string, preferredCol?: string, targetRpc?: string) => {
      const colRes = await fetchNodeRpc<any[]>('cerulea_getCollections', [depId], targetRpc);
      if (colRes.ok && Array.isArray(colRes.result)) {
        setCollections(colRes.result);
        const firstCol = preferredCol || decodeChainBytes(colRes.result[0]?.name ?? colRes.result[0]) || '';
        if (firstCol) {
          setSelectedCollection(firstCol);
          await loadRecords(depId, firstCol, targetRpc);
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
        let chainRpcUrl: string | undefined;
        let hasChainState = false;
        if (found.buildStateJson) {
          const buildState = JSON.parse(found.buildStateJson) as { chainDeployment?: { deploymentId?: string; status?: string; rpcUrl?: string } };
          hasChainState = Boolean(buildState.chainDeployment);
          if (buildState.chainDeployment?.status === 'active' && buildState.chainDeployment.deploymentId) {
            depId = buildState.chainDeployment.deploymentId;
            chainRpcUrl = buildState.chainDeployment.rpcUrl;
          }
        }

        if (found.blueprintJson || found.blueprint) {
          const source = found.blueprintJson || found.blueprint;
          const bp = typeof source === 'string' ? JSON.parse(source) : source;
          if (!hasChainState && bp?.deploymentId) depId = String(bp.deploymentId);
          if (!hasChainState && typeof bp?.rpcUrl === 'string') chainRpcUrl = bp.rpcUrl;
          if (Array.isArray(bp?.actions)) {
            storedActions = bp.actions.map((entry: any) => ({
              id: String(entry?.id ?? entry?.name ?? ''),
              summary: String(entry?.summary ?? ''),
              parameters: Array.isArray(entry?.parameters)
                ? entry.parameters.map((param: any) => ({ name: String(param?.name ?? ''), kind: String(param?.kind ?? 'Text') }))
                : Array.isArray(entry?.params)
                  ? entry.params.map((param: any) => ({ name: String(param?.name ?? ''), kind: String(param?.ty ?? 'Text') }))
                  : [],
            })).filter((entry: ActionMeta) => entry.id && entry.parameters.every((param) => param.name));
          }
          if (Array.isArray(bp?.collections) && bp.collections.length > 0) {
            firstCol = String(bp.collections[0]?.name ?? bp.collections[0]?.id ?? bp.collections[0]);
          }
        }

        if (!depId) {
          setStatusMsg({
            type: 'info',
            text: 'This project has not been deployed on-chain yet. Deploy it from Studio Step 6 first.',
          });
        }

        setDeploymentId(depId);
        setRpcUrl(chainRpcUrl);
        setActions(storedActions);
        if (storedActions.length > 0) {
          setSelectedActionId(storedActions[0].id);
        }

        if (depId) {
          await loadChainState(depId, firstCol, chainRpcUrl);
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
      for (const param of activeAction.parameters) {
        const raw = formValues[param.name] ?? '';
        if (param.kind.toLowerCase().includes('int')) {
          argsPayload[param.name] = raw;
        } else if (param.kind.toLowerCase().includes('bool')) {
          if (raw !== 'true' && raw !== 'false') {
            setStatusMsg({ type: 'error', text: `${param.name} must be true or false.` });
            return;
          }
          argsPayload[param.name] = raw === 'true';
        } else {
          argsPayload[param.name] = raw;
        }
      }

      const res = await fetch('/api/chain/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: project?.id,
          deploymentId,
          action: activeAction.id,
          args: argsPayload,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setStatusMsg({ type: 'error', text: json.error || 'Failed to submit action to Cerulea node' });
        return;
      }
      setStatusMsg({ type: 'success', text: `Finalized "${activeAction.id}" on-chain. txHash: ${json.txHash}` });
      setFormValues({});
      if (selectedCollection) {
        setTimeout(() => loadRecords(deploymentId, selectedCollection, rpcUrl), 2000);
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
              onClick={() => loadRecords(deploymentId, selectedCollection, rpcUrl)}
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
            No actions are declared in this Blueprint. Define an action in Studio before deploying it.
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
                  if (deploymentId) loadRecords(deploymentId, col, rpcUrl);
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
              Chain RPC
            </Typography>
            <Chip label="JSON-RPC" size="small" color="primary" variant="outlined" />
          </Stack>
          <Typography variant="body2" color="text.secondary" mb={2}>
            Read committed records through your Cerulea node. Actions require a signed chain transaction.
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
          >{`// Read the chain's committed records from your node RPC endpoint.
await fetch("YOUR_CERULEA_NODE_RPC_URL", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    jsonrpc: "2.0",
    id: 1,
    method: "cerulea_getRecords",
    params: ["${selectedCollection || 'collection_name'}", null, 25, "${deploymentId}"]
  })
});`}</Box>
        </Paper>
      )}
    </Container>
  );
}
