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
import { generateFieldKey, keyCommitment, openFieldValue, sealFieldValue, unwrapFieldKey, wrapFieldKey } from '@/lib/secure-field-crypto';
import { visibleForRecord } from '@/lib/typed-visibility';

type PrivateFieldMeta = { collection: string; recordType: string; primaryKey: string; field: string; holders: string[] };

type ActionParam = {
  name: string;
  kind: string;
};

type ActionMeta = {
  id: string;
  summary?: string;
  parameters: ActionParam[];
  roles: string[];
};

type ScreenComponent = { id: string; kind: string; props: Record<string, unknown>;
  overrides?: Array<{ breakpoint: string; visible: boolean; span: number; order: number }>;
  visibility?: Array<{ ForRoles?: string[]; InStates?: { workflow: string; states: string[] }; WhenValue?: unknown }>;
  binding?: { Collection?: string; Action?: string; View?: string; Field?: { collection: string; field: string[] } } };
type ScreenMeta = { id: string; title: string; collection?: string; action?: string;
  roles?: string[]; components: ScreenComponent[] };

function unrestrictedReaders(blueprint: any): Record<string, string[]> {
  const result: Record<string, string[]> = {};
  const studio = Array.isArray(blueprint?.permissions) ? blueprint.permissions : [];
  const canonical = Array.isArray(blueprint?.permissions?.entries) ? blueprint.permissions.entries : [];
  for (const entry of studio) {
    if (entry?.read !== true || typeof entry?.collection !== 'string' || typeof entry?.role !== 'string'
      || (entry.fields !== undefined && (!Array.isArray(entry.fields) || entry.fields.length > 0))
      || entry.rowFilter != null) continue;
    (result[entry.collection] ??= []).push(entry.role);
  }
  for (const entry of canonical) {
    if (entry?.capability !== 'Read' || entry?.fields !== 'EveryField' || entry?.rows !== 'EveryRow'
      || typeof entry?.collection !== 'string' || typeof entry?.role !== 'string') continue;
    (result[entry.collection] ??= []).push(entry.role);
  }
  return result;
}

function interfaceScreens(blueprint: any): ScreenMeta[] {
  if (Array.isArray(blueprint?.interface?.screens)) {
    const english = blueprint.interface.translations?.find((item: any) => item.language === 'en');
    const labels = new Map<string, string>(Array.isArray(english?.entries) ? english.entries : []);
    return blueprint.interface.screens.map((screen: any) => ({
      id: String(screen.id), title: labels.get(String(screen.title_key)) ?? String(screen.id),
      collection: typeof screen.collection === 'string' ? screen.collection : undefined,
      action: typeof screen.action === 'string' ? screen.action : undefined,
      roles: Array.isArray(screen.roles) ? screen.roles.filter((role: unknown): role is string => typeof role === 'string') : undefined,
      components: Array.isArray(screen.components) ? screen.components.map((component: any) => {
        const props: Record<string, unknown> = {};
        for (const property of component.properties ?? []) {
          if (!String(property.name).startsWith('studio_prop_')) continue;
          try {
            const [key, value] = JSON.parse(String(property.value));
            if (typeof key === 'string') props[key] = value;
          } catch { /* Invalid saved presentation data is ignored. */ }
        }
        return { id: String(component.id), kind: String(component.component), props,
          binding: component.binding ?? undefined,
          visibility: Array.isArray(component.visibility) ? component.visibility : undefined,
          overrides: Array.isArray(component.overrides) ? component.overrides : undefined };
      }) : [],
    }));
  }
  const studio = blueprint?.views?.find?.((view: any) => view?.name === 'Studio Interface')?.studioUi;
  if (!Array.isArray(studio?.pages)) return [];
  return studio.pages.map((page: any) => ({
    id: String(page.id), title: String(page.name),
    collection: typeof page.collection === 'string' ? page.collection : undefined,
    action: typeof page.action === 'string' ? page.action : undefined,
    roles: Array.isArray(page.roles) ? page.roles.filter((role: unknown): role is string => typeof role === 'string') : undefined,
    components: (studio.elementsByPage?.[page.id] ?? []).map((element: any) => {
      const selected = studio.bindings?.[element.id];
      const binding = selected?.kind === 'action' ? { Action: String(selected.ref) }
        : selected?.kind === 'view' ? { View: String(selected.ref) }
        : selected?.kind === 'list' ? { Collection: String(selected.ref).replace(/\[\]$/, '') }
          : undefined;
      return { id: String(element.id), kind: String(element.type), props: element.props ?? {}, binding };
    }),
  }));
}

function componentLayout(component: ScreenComponent) {
  const forWidth = (studio: string, breakpoint: string, columns: number) => {
    const typed = component.overrides?.find((item) => item.breakpoint === breakpoint);
    const rawSpan = typed?.span ?? component.props[`cols_${studio}`];
    const span = typeof rawSpan === 'number' && Number.isInteger(rawSpan)
      ? Math.max(1, Math.min(columns, rawSpan)) : columns;
    const visible = typed ? typed.visible : component.props[`hideOn_${studio}`] !== true;
    const rawOrder = typed?.order ?? component.props[`order_${studio}`];
    const order = typeof rawOrder === 'number' && Number.isInteger(rawOrder)
      ? Math.max(0, rawOrder) : 0;
    return { display: visible ? 'block' : 'none', gridColumn: `span ${span}`, order };
  };
  return { ...forWidth('mobile', 'phone', 4),
    '@media (min-width:600px)': forWidth('tablet', 'tablet', 8),
    '@media (min-width:1024px)': forWidth('desktop', 'desktop', 12) };
}

function viewValueText(value: unknown, depth = 0): string {
  if (depth > 32) return '[value too deep]';
  if (value === null || value === undefined) return '';
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) return value.map((item) => viewValueText(item, depth + 1)).join(', ');
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>);
    if (entries.length === 1) {
      const [kind, inner] = entries[0];
      if (kind === 'Text' || kind === 'Integer' || kind === 'Bool' || kind === 'Timestamp') {
        return viewValueText(inner, depth + 1);
      }
      if (kind === 'Decimal' && inner && typeof inner === 'object') {
        const decimal = inner as { units?: unknown; scale?: unknown };
        if (typeof decimal.units === 'string' && /^-?\d+$/.test(decimal.units)
          && typeof decimal.scale === 'number' && Number.isInteger(decimal.scale)
          && decimal.scale >= 0 && decimal.scale <= 30) {
          const negative = decimal.units.startsWith('-');
          const digits = (negative ? decimal.units.slice(1) : decimal.units)
            .padStart(decimal.scale + 1, '0');
          const split = digits.length - decimal.scale;
          return `${negative ? '-' : ''}${digits.slice(0, split)}${decimal.scale ? `.${digits.slice(split)}` : ''}`;
        }
      }
      if (kind === 'Bytes' || kind === 'Identity' || kind === 'Hash') {
        const bytes = Array.isArray(inner) ? inner : typeof inner === 'object' && inner !== null && '0' in inner
          ? Object.values(inner) : null;
        if (bytes?.every((byte) => Number.isInteger(byte) && Number(byte) >= 0 && Number(byte) <= 255)) {
          return `0x${bytes.map((byte) => Number(byte).toString(16).padStart(2, '0')).join('')}`;
        }
      }
      if (kind === 'Optional' && inner && typeof inner === 'object' && 'item' in inner) {
        const item = (inner as { item: unknown }).item;
        return item === null ? '—' : viewValueText(item, depth + 1);
      }
      if (kind === 'List' && inner && typeof inner === 'object' && Array.isArray((inner as { items?: unknown }).items)) {
        return (inner as { items: unknown[] }).items.map((item) => viewValueText(item, depth + 1)).join(', ');
      }
      if (kind === 'Record' && inner && typeof inner === 'object' && Array.isArray((inner as { fields?: unknown }).fields)) {
        return (inner as { fields: unknown[] }).fields.map((field) => Array.isArray(field) && field.length === 2
          ? `${String(field[0])}: ${viewValueText(field[1], depth + 1)}` : '').filter(Boolean).join(' · ');
      }
      if (kind === 'Map' && inner && typeof inner === 'object' && Array.isArray((inner as { entries?: unknown }).entries)) {
        return (inner as { entries: unknown[] }).entries.map((entry) => Array.isArray(entry) && entry.length === 2
          ? `${viewValueText(entry[0], depth + 1)} → ${viewValueText(entry[1], depth + 1)}` : '').filter(Boolean).join(', ');
      }
      if (kind === 'Enumeration' && inner && typeof inner === 'object' && 'variant' in inner) {
        return String((inner as { variant: unknown }).variant);
      }
      if (kind === 'Sum' && inner && typeof inner === 'object' && 'variant' in inner) {
        const sum = inner as { variant: unknown; payload?: unknown };
        return `${String(sum.variant)}${sum.payload == null ? '' : `(${viewValueText(sum.payload, depth + 1)})`}`;
      }
      if (kind === 'Reference' && inner && typeof inner === 'object' && 'collection' in inner) {
        const reference = inner as { collection: unknown; key?: unknown };
        return `${String(reference.collection)}: ${viewValueText(reference.key, depth + 1)}`;
      }
    }
  }
  return JSON.stringify(value);
}

type ProjectRecord = {
  id: string;
  name: string;
  slug: string;
  description?: string;
  status?: string;
  blueprintHash?: string;
  blueprintVersion?: number;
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
  const [readableCollections, setReadableCollections] = useState<string[]>([]);
  const [selectedCollection, setSelectedCollection] = useState<string>('');
  const [actions, setActions] = useState<ActionMeta[]>([]);
  const [screens, setScreens] = useState<ScreenMeta[]>([]);
  const [selectedScreenId, setSelectedScreenId] = useState('');
  const [selectedActionId, setSelectedActionId] = useState<string>('');
  const [formValues, setFormValues] = useState<Record<string, string>>({});
  const [privateFields, setPrivateFields] = useState<PrivateFieldMeta[]>([]);
  const [fieldKeys, setFieldKeys] = useState<Record<string, string>>({});
  const [roleKeys, setRoleKeys] = useState<Record<string, string>>({});
  const [fieldEpochs, setFieldEpochs] = useState<Record<string, number>>({});
  const [rotationKeys, setRotationKeys] = useState<Record<string, string>>({});
  const [rotationHolders, setRotationHolders] = useState<Record<string, string>>({});
  const [privateRecordKeys, setPrivateRecordKeys] = useState<Record<string, string>>({});
  const [privatePrimaries, setPrivatePrimaries] = useState<Record<string, string>>({});
  const [privateReadRoles, setPrivateReadRoles] = useState<Record<string, string>>({});
  const [privateReadResults, setPrivateReadResults] = useState<Record<string, string>>({});
  const [records, setRecords] = useState<any[]>([]);
  const [viewRows, setViewRows] = useState<Record<string, Record<string, unknown>[]>>({});
  const [viewerRoles, setViewerRoles] = useState<string[]>([]);
  const [workflowStateFields, setWorkflowStateFields] = useState<Record<string, string>>({});
  const [viewSources, setViewSources] = useState<Record<string, string>>({});
  const [selectedViewRecord, setSelectedViewRecord] = useState<{
    screen: string; collection: string; row: Record<string, unknown> } | null>(null);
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
    async (depId: string, readable: string[], preferredCol?: string, targetRpc?: string) => {
      const colRes = await fetchNodeRpc<any[]>('cerulea_getCollections', [depId], targetRpc);
      if (colRes.ok && Array.isArray(colRes.result)) {
        const allowed = new Set(readable);
        const listed = colRes.result.filter((collection) =>
          allowed.has(decodeChainBytes(collection?.name ?? collection)));
        setCollections(listed);
        const firstCol = preferredCol && allowed.has(preferredCol) ? preferredCol
          : decodeChainBytes(listed[0]?.name ?? listed[0]) || '';
        if (firstCol) {
          setSelectedCollection(firstCol);
          await loadRecords(depId, firstCol, targetRpc);
        } else {
          setSelectedCollection('');
          setRecords([]);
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
        let collectionReaders: Record<string, string[]> = {};
        let firstCol: string | undefined;
        let chainRpcUrl: string | undefined;
        let installedSourceHash: string | undefined;
        let hasChainState = false;
        if (found.buildStateJson) {
          const buildState = JSON.parse(found.buildStateJson) as { chainDeployment?: {
            deploymentId?: string; status?: string; rpcUrl?: string; sourceBlueprintHash?: string } };
          hasChainState = Boolean(buildState.chainDeployment);
          if (buildState.chainDeployment?.status === 'active' && buildState.chainDeployment.deploymentId) {
            depId = buildState.chainDeployment.deploymentId;
            chainRpcUrl = buildState.chainDeployment.rpcUrl;
            installedSourceHash = buildState.chainDeployment.sourceBlueprintHash;
          }
        }

        if (found.blueprintJson || found.blueprint) {
          let source = found.blueprintJson || found.blueprint;
          if (depId && installedSourceHash && found.blueprintHash?.toLowerCase() !== installedSourceHash.toLowerCase()) {
            const historyResponse = await fetch(`/api/projects/${encodeURIComponent(found.id)}/checkpoints`);
            if (!historyResponse.ok) throw new Error('The installed Blueprint version could not be loaded.');
            const history = await historyResponse.json() as { checkpoints?: Array<{
              contentAddress?: string; blueprintJson?: string }> };
            const checkpoint = history.checkpoints?.find((entry) =>
              entry.contentAddress?.toLowerCase() === installedSourceHash?.toLowerCase());
            if (!checkpoint?.blueprintJson) throw new Error('The Blueprint version used by this deployment is missing from project history.');
            source = checkpoint.blueprintJson;
          }
          const bp = typeof source === 'string' ? JSON.parse(source) : source;
          collectionReaders = unrestrictedReaders(bp);
          const stateFields: Record<string, string> = {};
          for (const workflow of Array.isArray(bp?.workflows) ? bp.workflows : []) {
            const rawPath = workflow?.state_field ?? workflow?.stateField;
            const path = typeof rawPath === 'string' ? rawPath.split('.') : rawPath;
            if (typeof workflow?.name === 'string' && Array.isArray(path) && path.length === 1
              && typeof path[0] === 'string') stateFields[workflow.name] = path[0];
          }
          setWorkflowStateFields(stateFields);
          const sources: Record<string, string> = {};
          for (const view of Array.isArray(bp?.views) ? bp.views : []) {
            const id = view?.id ?? view?.name;
            if (typeof id === 'string' && typeof view?.source === 'string') sources[id] = view.source;
          }
          setViewSources(sources);
          const declaredScreens = interfaceScreens(bp);
          setScreens(declaredScreens);
          setSelectedScreenId(declaredScreens[0]?.id ?? '');
          if (!hasChainState && bp?.deploymentId) depId = String(bp.deploymentId);
          if (!hasChainState && typeof bp?.rpcUrl === 'string') chainRpcUrl = bp.rpcUrl;
          if (Array.isArray(bp?.actions)) {
            storedActions = bp.actions.map((entry: any) => ({
              id: String(entry?.id ?? entry?.name ?? ''),
              summary: String(entry?.summary ?? ''),
              roles: Array.isArray(entry?.roles ?? entry?.permittedRoles)
                ? (entry.roles ?? entry.permittedRoles).filter((role: unknown): role is string => typeof role === 'string')
                : [],
              parameters: Array.isArray(entry?.parameters)
                ? entry.parameters.map((param: any) => ({ name: String(param?.name ?? ''), kind: String(param?.kind ?? 'Text') }))
                : Array.isArray(entry?.params)
                  ? entry.params.map((param: any) => ({ name: String(param?.name ?? ''), kind: String(param?.ty ?? 'Text') }))
                  : [],
            })).filter((entry: ActionMeta) => entry.id && entry.parameters.every((param) => param.name));
          }
          if (Array.isArray(bp?.collections) && bp.collections.length > 0) {
            firstCol = String(bp.collections[0]?.name ?? bp.collections[0]?.id ?? bp.collections[0]);
            const studioFields: PrivateFieldMeta[] = bp.collections.flatMap((collection: any) => {
              const name = String(collection?.name ?? collection?.id ?? '');
              const recordType = String(collection?.recordType ?? collection?.record_type ?? name);
              const primaryKey = String(collection?.primaryKey ?? collection?.primary_key?.[0] ?? '');
              const holders = Array.isArray(collection?.keyHolders) ? collection.keyHolders.map(String) : [];
              const wholePayload = collection?.privacyClass === 'encrypted' || collection?.privacyClass === 'encrypted_payload';
              return Array.isArray(collection?.fields) ? collection.fields
                .filter((field: any) => field?.private === true || (wholePayload && field?.name !== primaryKey))
                .map((field: any) => ({ collection: name, recordType, primaryKey,
                  field: String(field.name), holders })) : [];
            });
            const canonicalFields: PrivateFieldMeta[] = Array.isArray(bp?.encrypted_fields)
              ? bp.encrypted_fields.map((policy: any) => {
                const collectionName = String(policy?.collection ?? '');
                const sourceCollection = bp.collections.find((item: any) =>
                  String(item?.name ?? item?.id ?? '') === collectionName);
                return { collection: collectionName, field: String(policy?.field ?? ''),
                  recordType: String(sourceCollection?.recordType ?? sourceCollection?.record_type ?? ''),
                  primaryKey: String(sourceCollection?.primaryKey ?? sourceCollection?.primary_key?.[0] ?? ''),
                  holders: Array.isArray(policy?.key_holders) ? policy.key_holders.map(String) : [] };
              }).filter((field: PrivateFieldMeta) => field.collection && field.field)
              : [];
            const merged = new Map<string, PrivateFieldMeta>();
            for (const field of [...studioFields, ...canonicalFields]) merged.set(`${field.collection}.${field.field}`, field);
            setPrivateFields([...merged.values()]);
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
          let roles: string[] = [];
          try {
            const roleResponse = await fetch('/api/chain/roles', { method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ projectId: found.id, deploymentId: depId }) });
            const roleReply = await roleResponse.json();
            roles = roleResponse.ok && roleReply.ok && Array.isArray(roleReply.roles)
              ? roleReply.roles.filter((role: unknown): role is string => typeof role === 'string') : [];
          } catch {
            // Conditional components stay hidden when chain identity cannot be verified.
          }
          setViewerRoles(roles);
          const readable = Object.entries(collectionReaders)
            .filter(([, readers]) => readers.some((role) => roles.includes(role)))
            .map(([collection]) => collection);
          setReadableCollections(readable);
          await loadChainState(depId, readable, firstCol, chainRpcUrl);
        }
      } catch (err: any) {
        setStatusMsg({ type: 'error', text: err?.message || 'Failed to load dApp' });
      } finally {
        setLoading(false);
      }
    }
    if (slugStr) init();
  }, [slugStr, loadChainState]);

  const allowedActions = actions.filter((action) => action.roles.some((role) => viewerRoles.includes(role)));
  const activeAction = allowedActions.find((action) => action.id === selectedActionId) ?? allowedActions[0] ?? null;
  const readableSet = new Set(readableCollections);
  const visibleScreens = screens.filter((screen) => !screen.roles || screen.roles.some((role) => viewerRoles.includes(role)));
  const activeScreen = visibleScreens.find((screen) => screen.id === selectedScreenId) ?? visibleScreens[0];

  const followScreenBinding = async (component: ScreenComponent) => {
    const view = component.binding?.View;
    if (view && deploymentId && project?.id) {
      setSubmitting(true);
      try {
        const response = await fetch('/api/chain/view', { method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ projectId: project.id, deploymentId, view }) });
        const result = await response.json();
        if (!response.ok || !result.ok || !Array.isArray(result.rows)) {
          throw new Error(result.error || 'View evaluation failed');
        }
        setSelectedViewRecord(null);
        setViewRows((previous) => ({ ...previous, [view]: result.rows }));
      } catch (error: any) {
        setStatusMsg({ type: 'error', text: error?.message || 'View evaluation failed' });
      } finally { setSubmitting(false); }
      return;
    }
    const collection = component.binding?.Collection ?? component.binding?.Field?.collection ?? activeScreen?.collection;
    const action = component.binding?.Action ?? activeScreen?.action;
    if (collection && readableSet.has(collection) && deploymentId) {
      setSelectedCollection(collection);
      void loadRecords(deploymentId, collection, rpcUrl);
    }
    if (action && allowedActions.some((entry) => entry.id === action)) setSelectedActionId(action);
    const target = component.kind === 'Table' || component.binding?.Collection
      ? 'blueprint-records' : action ? 'blueprint-action' : 'blueprint-records';
    document.getElementById(target)?.scrollIntoView({ behavior: 'smooth' });
  };

  const submitSecureField = async (payload: Record<string, unknown>) => {
    const response = await fetch('/api/chain/secure-field', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ projectId: project?.id, deploymentId, ...payload }),
    });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error || 'Secure-field transaction failed');
    return result;
  };

  const configurePrivateField = async (meta: PrivateFieldMeta) => {
    const slot = `${meta.collection}.${meta.field}`;
    setSubmitting(true);
    try {
      if (!fieldKeys[slot]) throw new Error(`Enter a content key for ${slot}.`);
      if (!meta.holders.length) throw new Error(`${slot} needs key-holder roles in the installed Blueprint.`);
      const result = await submitSecureField({ operation: 'configure', collection: meta.collection,
        field: meta.field, holders: meta.holders, keyCommitment: await keyCommitment(fieldKeys[slot]) });
      setStatusMsg({ type: 'success', text: `Configured ${slot} at epoch 1. ${result.txHash}` });
    } catch (error: any) {
      setStatusMsg({ type: 'error', text: error?.message || 'Configuration failed' });
    } finally { setSubmitting(false); }
  };

  const publishPrivateRoleKey = async (meta: PrivateFieldMeta, role: string, nextEpoch = false) => {
    const slot = `${meta.collection}.${meta.field}`;
    const roleSlot = `${slot}.${role}`;
    setSubmitting(true);
    try {
      const contentKey = nextEpoch ? rotationKeys[slot] : fieldKeys[slot];
      if (!contentKey || !roleKeys[roleSlot]) throw new Error('Enter both the content key and the local role key.');
      const result = await submitSecureField({ operation: 'publishKey', collection: meta.collection,
        field: meta.field, role, epoch: (fieldEpochs[slot] ?? 1) + (nextEpoch ? 1 : 0),
        roleKeyCommitment: await keyCommitment(roleKeys[roleSlot]),
        wrappedKey: await wrapFieldKey(contentKey, roleKeys[roleSlot]) });
      setStatusMsg({ type: 'success', text: `Published a wrapped key for ${role}. ${result.txHash}` });
    } catch (error: any) {
      setStatusMsg({ type: 'error', text: error?.message || 'Key publication failed' });
    } finally { setSubmitting(false); }
  };

  const decryptPrivateValue = async (meta: PrivateFieldMeta): Promise<{ opened: unknown; primary: string; epoch: number }> => {
    const slot = `${meta.collection}.${meta.field}`;
    const role = privateReadRoles[slot] ?? meta.holders[0];
    const roleKey = roleKeys[`${slot}.${role}`];
      if (!deploymentId || !project?.id || !role || !roleKey) throw new Error('Enter the local role key for a holder role.');
      const primary = JSON.stringify(JSON.parse(privatePrimaries[slot] ?? ''));
      const common = new URLSearchParams({ projectId: project.id, deploymentId,
        collection: meta.collection, field: meta.field });
      const valueQuery = new URLSearchParams(common);
      if (privateRecordKeys[slot]) valueQuery.set('recordKey', privateRecordKeys[slot]);
      else valueQuery.set('primary', privatePrimaries[slot] ?? '');
      const valueResponse = await fetch(`/api/chain/secure-field?${valueQuery}`);
      const value = await valueResponse.json();
      if (!valueResponse.ok || !value.ok) throw new Error(value.error || 'Could not read private ciphertext.');
      const wrappedQuery = new URLSearchParams(common);
      wrappedQuery.set('kind', 'wrapped');
      wrappedQuery.set('role', role);
      wrappedQuery.set('epoch', String(value.epoch));
      const wrappedResponse = await fetch(`/api/chain/secure-field?${wrappedQuery}`);
      const envelope = await wrappedResponse.json();
      if (!wrappedResponse.ok || !envelope.ok) throw new Error(envelope.error || 'Could not read the role envelope.');
      const fieldKey = await unwrapFieldKey(envelope.wrappedKey, roleKey);
      const opened = await openFieldValue(value.sealed, fieldKey, {
        deployment: deploymentId, collection: meta.collection, field: meta.field,
        primary, epoch: Number(value.epoch),
      });
      return { opened, primary, epoch: Number(value.epoch) };
  };

  const readPrivateField = async (meta: PrivateFieldMeta) => {
    const slot = `${meta.collection}.${meta.field}`;
    setSubmitting(true);
    try {
      const { opened } = await decryptPrivateValue(meta);
      setPrivateReadResults((previous) => ({ ...previous, [slot]: JSON.stringify(opened, null, 2) }));
    } catch (error: any) {
      setStatusMsg({ type: 'error', text: error?.message || 'Private field read failed.' });
    } finally { setSubmitting(false); }
  };

  const beginPrivateRotation = async (meta: PrivateFieldMeta) => {
    const slot = `${meta.collection}.${meta.field}`;
    setSubmitting(true);
    try {
      const next = rotationKeys[slot];
      if (!next) throw new Error('Generate or enter the next content key.');
      const holders = (rotationHolders[slot] ?? meta.holders.join(','))
        .split(',').map((value) => value.trim()).filter(Boolean);
      const result = await submitSecureField({ operation: 'beginRotation', collection: meta.collection,
        field: meta.field, holders, nextKeyCommitment: await keyCommitment(next) });
      setStatusMsg({ type: 'success', text: `Started ${slot} rotation. Stage every record and publish each next-epoch holder envelope. ${result.txHash}` });
    } catch (error: any) {
      setStatusMsg({ type: 'error', text: error?.message || 'Rotation start failed.' });
    } finally { setSubmitting(false); }
  };

  const stagePrivateRotation = async (meta: PrivateFieldMeta) => {
    const slot = `${meta.collection}.${meta.field}`;
    setSubmitting(true);
    try {
      if (!deploymentId || !rotationKeys[slot]) throw new Error('Enter the next content key before staging.');
      const { opened, primary, epoch } = await decryptPrivateValue(meta);
      const nextEpoch = epoch + 1;
      const sealed = await sealFieldValue(opened, rotationKeys[slot], {
        deployment: deploymentId, collection: meta.collection, field: meta.field, primary, epoch: nextEpoch,
      });
      const result = await submitSecureField({ operation: 'stageRotation', collection: meta.collection,
        field: meta.field, ...(privateRecordKeys[slot] ? { recordKey: privateRecordKeys[slot] }
          : { primary: privatePrimaries[slot] }), sealed });
      setStatusMsg({ type: 'success', text: `Staged ${slot} record for epoch ${nextEpoch}. ${result.txHash}` });
    } catch (error: any) {
      setStatusMsg({ type: 'error', text: error?.message || 'Rotation staging failed.' });
    } finally { setSubmitting(false); }
  };

  const finishPrivateRotation = async (meta: PrivateFieldMeta) => {
    const slot = `${meta.collection}.${meta.field}`;
    setSubmitting(true);
    try {
      if (!rotationKeys[slot]) throw new Error('The next content key is missing from this browser session.');
      const result = await submitSecureField({ operation: 'finishRotation', collection: meta.collection, field: meta.field });
      setFieldKeys((previous) => ({ ...previous, [slot]: rotationKeys[slot] }));
      setFieldEpochs((previous) => ({ ...previous, [slot]: (previous[slot] ?? 1) + 1 }));
      setRotationKeys((previous) => ({ ...previous, [slot]: '' }));
      const nextHolders = (rotationHolders[slot] ?? meta.holders.join(','))
        .split(',').map((value) => value.trim()).filter(Boolean);
      setPrivateFields((previous) => previous.map((entry) =>
        entry.collection === meta.collection && entry.field === meta.field
          ? { ...entry, holders: nextHolders } : entry));
      setStatusMsg({ type: 'success', text: `Activated the next key epoch for ${slot}. ${result.txHash}` });
    } catch (error: any) {
      setStatusMsg({ type: 'error', text: error?.message || 'Rotation finish failed.' });
    } finally { setSubmitting(false); }
  };

  const abortPrivateRotation = async (meta: PrivateFieldMeta) => {
    const slot = `${meta.collection}.${meta.field}`;
    setSubmitting(true);
    try {
      const result = await submitSecureField({ operation: 'abortRotation', collection: meta.collection, field: meta.field });
      setRotationKeys((previous) => ({ ...previous, [slot]: '' }));
      setStatusMsg({ type: 'success', text: `Abandoned the staged rotation for ${slot}. ${result.txHash}` });
    } catch (error: any) {
      setStatusMsg({ type: 'error', text: error?.message || 'Rotation abort failed.' });
    } finally { setSubmitting(false); }
  };

  const handleSubmitAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deploymentId || !activeAction) return;
    setSubmitting(true);
    setStatusMsg(null);
    try {
      const argsPayload: Record<string, unknown> = {};
      for (const param of activeAction.parameters) {
        const raw = formValues[param.name] ?? '';
        const kind = param.kind.toLowerCase();
        if (kind.includes('record') || kind.includes('list') || kind.includes('map')
          || kind.includes('named(')) {
          try {
            argsPayload[param.name] = JSON.parse(raw);
          } catch {
            setStatusMsg({ type: 'error', text: `${param.name} must be valid JSON.` });
            return;
          }
        } else if (param.kind.toLowerCase().includes('int')) {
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

      const sealedValues: Array<{ collection: string; field: string; recordArgument: string; epoch: number; sealed: string }> = [];
      for (const param of activeAction.parameters) {
        const record = argsPayload[param.name];
        if (!record || typeof record !== 'object' || Array.isArray(record)) continue;
        const matching = privateFields.filter((meta) => param.kind.includes(`"${meta.recordType}"`)
          || activeAction.id.startsWith(`${meta.collection}_`));
        for (const meta of matching) {
          const publicRecord = record as Record<string, unknown>;
          const privateValue = publicRecord[meta.field];
          if (privateValue === undefined || privateValue === null) continue;
          const slot = `${meta.collection}.${meta.field}`;
          const contentKey = fieldKeys[slot];
          if (!contentKey) throw new Error(`Enter the local content key for ${slot} before submitting.`);
          let primary: unknown = publicRecord;
          for (const segment of meta.primaryKey.split('.')) {
            primary = primary && typeof primary === 'object' ? (primary as Record<string, unknown>)[segment] : undefined;
          }
          if (primary === undefined || primary === null) throw new Error(`${meta.collection} needs its public primary key.`);
          const epoch = fieldEpochs[slot] ?? 1;
          sealedValues.push({ collection: meta.collection, field: meta.field, recordArgument: param.name, epoch,
            sealed: await sealFieldValue(privateValue, contentKey, {
              deployment: deploymentId, collection: meta.collection, field: meta.field,
              primary: JSON.stringify(primary), epoch,
            }) });
          publicRecord[meta.field] = null;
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
          ...(sealedValues.length ? { sealedValues } : {}),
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

      {screens.length > 0 && visibleScreens.length === 0 && deploymentId && (
        <Alert severity="info" sx={{ mb: 3 }}>
          No Blueprint screen is available to the chain account serving this app. Check its active roles.
        </Alert>
      )}

      {visibleScreens.length > 0 && (
        <Paper variant="outlined" sx={{ p: 3, borderRadius: 3, mb: 4 }}>
          <Stack direction="row" spacing={1} flexWrap="wrap" mb={2}>
            {visibleScreens.map((screen) => <Button key={screen.id}
              variant={screen.id === activeScreen?.id ? 'contained' : 'outlined'}
              onClick={() => {
                setSelectedScreenId(screen.id);
                setSelectedViewRecord(null);
                if (screen.collection && readableSet.has(screen.collection) && deploymentId) {
                  setSelectedCollection(screen.collection);
                  void loadRecords(deploymentId, screen.collection, rpcUrl);
                }
                if (screen.action && allowedActions.some((action) => action.id === screen.action)) {
                  setSelectedActionId(screen.action);
                }
              }}>{screen.title}</Button>)}
          </Stack>
          {activeScreen && <>
            <Typography variant="h5" fontWeight={800} mb={2}>{activeScreen.title}</Typography>
            <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(4,minmax(0,1fr))', gap: 2,
              '@media (min-width:600px)': { gridTemplateColumns: 'repeat(8,minmax(0,1fr))' },
              '@media (min-width:1024px)': { gridTemplateColumns: 'repeat(12,minmax(0,1fr))' } }}>
              {activeScreen.components.map((component) => {
                if (component.binding?.Action
                  && !allowedActions.some((action) => action.id === component.binding?.Action)) return null;
                if (component.binding?.Collection && !readableSet.has(component.binding.Collection)) return null;
                const selectedRow = selectedViewRecord?.screen === activeScreen.id
                  && selectedViewRecord.collection === (component.binding?.Field?.collection ?? activeScreen.collection)
                  ? selectedViewRecord.row : null;
                if (component.visibility?.some((rule) => {
                  if (Array.isArray(rule.ForRoles)) return !rule.ForRoles.some((role) => viewerRoles.includes(role));
                  if (component.binding?.View) return false;
                  return !selectedRow || !visibleForRecord([rule], selectedRow, workflowStateFields);
                })) return null;
                const title = String(component.props.title ?? component.props.label ?? component.props.text ?? component.kind);
                const view = component.binding?.View;
                const rows = view ? viewRows[view] : undefined;
                const visibleRows = rows?.filter((row) => visibleForRecord(
                  component.visibility ?? [], row, workflowStateFields));
                const viewContent = view && <Box>
                  <Button variant="outlined" disabled={submitting} onClick={() => void followScreenBinding(component)}>{title}</Button>
                  {visibleRows && (component.kind === 'Table' || component.kind === 'List' || component.kind === 'CardGrid'
                    ? <TableContainer sx={{ mt: 1 }}><Table size="small"><TableHead><TableRow>
                        {Object.keys(visibleRows[0] ?? {}).map((field) => <TableCell key={field}>{field}</TableCell>)}
                      </TableRow></TableHead><TableBody>
                        {visibleRows.map((row, index) => <TableRow key={index} hover sx={{ cursor: 'pointer' }}
                          onClick={() => setSelectedViewRecord({ screen: activeScreen.id,
                            collection: viewSources[view] ?? '', row })}>
                          {Object.entries(row).map(([field, value]) => <TableCell key={field}>{viewValueText(value)}</TableCell>)}
                        </TableRow>)}
                      </TableBody></Table></TableContainer>
                    : <Stack spacing={1} sx={{ mt: 1 }}>
                        {visibleRows.map((row, index) => <Button key={index} variant="text"
                          onClick={() => setSelectedViewRecord({ screen: activeScreen.id,
                            collection: viewSources[view] ?? '', row })}>
                          {Object.entries(row).map(([field, value]) => `${field}: ${viewValueText(value)}`).join(' · ')}
                        </Button>)}
                      </Stack>)}
                </Box>;
                let content: React.ReactNode;
                if (view) content = viewContent;
                else if (component.binding?.Field) {
                  const field = component.binding.Field.field;
                  let value: unknown = selectedRow;
                  for (const segment of field) {
                    const record = value && typeof value === 'object' && !Array.isArray(value)
                      ? value as Record<string, unknown> : {};
                    value = record[segment];
                  }
                  content = <Typography variant="body2">{title}: {value === undefined
                    ? 'Select a row from a view on this screen' : viewValueText(value)}</Typography>;
                }
                else if (component.kind === 'Heading' || component.kind === 'Hero') content = <Typography variant="h6">{title}</Typography>;
                else if (component.kind === 'Text' || component.kind === 'Card' || component.kind === 'Stat') content = <Typography>{title}</Typography>;
                else if (component.kind === 'Divider') content = <Box sx={{ borderBottom: 1, borderColor: 'divider' }} />;
                else if (component.kind === 'Alert') content = <Alert severity="info">{title}</Alert>;
                else if (component.kind === 'Button' || component.kind === 'Form' || component.kind === 'Table') content = <Box>
                  <Button variant="outlined" disabled={submitting} onClick={() => void followScreenBinding(component)}>{title}</Button>
                </Box>;
                else content = <Typography variant="body2" color="text.secondary">{title}</Typography>;
                return <Box key={component.id} sx={componentLayout(component)}>{content}</Box>;
              })}
            </Box>
          </>}
        </Paper>
      )}

      {deploymentId && privateFields.length > 0 && (
        <Paper variant="outlined" sx={{ p: 3, borderRadius: 3, mb: 4 }}>
          <Typography variant="h6" fontWeight={800} mb={1}>Private fields</Typography>
          <Typography variant="body2" color="text.secondary" mb={2}>
            Keys stay in this browser session. Save them securely before leaving; the chain receives commitments, wrapped keys, and ciphertext.
          </Typography>
          <Stack spacing={3}>
            {privateFields.map((meta) => {
              const slot = `${meta.collection}.${meta.field}`;
              return <Box key={slot}>
                <Typography fontWeight={700} mb={1}>{slot}</Typography>
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} mb={1}>
                  <TextField size="small" fullWidth label="Local content key (32-byte hex)"
                    value={fieldKeys[slot] ?? ''}
                    onChange={(event) => setFieldKeys((previous) => ({ ...previous, [slot]: event.target.value.trim() }))} />
                  <TextField size="small" type="number" label="Key epoch" sx={{ width: 110 }}
                    value={fieldEpochs[slot] ?? 1}
                    onChange={(event) => setFieldEpochs((previous) => ({ ...previous, [slot]: Number(event.target.value) }))} />
                  <Button variant="outlined" disabled={submitting} onClick={() =>
                    setFieldKeys((previous) => ({ ...previous, [slot]: generateFieldKey() }))}>Generate</Button>
                  <Button variant="contained" disabled={submitting} onClick={() => void configurePrivateField(meta)}>Configure</Button>
                </Stack>
                {[...new Set([...meta.holders, ...(rotationHolders[slot] ?? '')
                  .split(',').map((value) => value.trim()).filter(Boolean)])].map((role) => {
                  const roleSlot = `${slot}.${role}`;
                  return <Stack key={role} direction={{ xs: 'column', sm: 'row' }} spacing={1} mb={1}>
                    <TextField size="small" fullWidth label={`${role} local role key (32-byte hex)`}
                      value={roleKeys[roleSlot] ?? ''}
                      onChange={(event) => setRoleKeys((previous) => ({ ...previous, [roleSlot]: event.target.value.trim() }))} />
                    <Button variant="outlined" disabled={submitting} onClick={() =>
                      setRoleKeys((previous) => ({ ...previous, [roleSlot]: generateFieldKey() }))}>Generate</Button>
                    {meta.holders.includes(role) && <Button variant="outlined" disabled={submitting}
                      onClick={() => void publishPrivateRoleKey(meta, role)}>Publish wrapped key</Button>}
                    {rotationKeys[slot] && <Button variant="outlined" disabled={submitting}
                      onClick={() => void publishPrivateRoleKey(meta, role, true)}>Publish next key</Button>}
                  </Stack>;
                })}
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} mt={1}>
                  <TextField size="small" fullWidth label="Canonical record key (hex, optional)"
                    value={privateRecordKeys[slot] ?? ''}
                    onChange={(event) => setPrivateRecordKeys((previous) => ({ ...previous, [slot]: event.target.value.trim() }))} />
                  <TextField size="small" fullWidth label="Primary value (JSON)"
                    value={privatePrimaries[slot] ?? ''}
                    onChange={(event) => setPrivatePrimaries((previous) => ({ ...previous, [slot]: event.target.value }))} />
                  <FormControl size="small" sx={{ minWidth: 150 }}>
                    <InputLabel>Holder role</InputLabel>
                    <Select label="Holder role" value={privateReadRoles[slot] ?? meta.holders[0] ?? ''}
                      onChange={(event) => setPrivateReadRoles((previous) => ({ ...previous, [slot]: String(event.target.value) }))}>
                      {meta.holders.map((role) => <MenuItem key={role} value={role}>{role}</MenuItem>)}
                    </Select>
                  </FormControl>
                  <Button variant="outlined" disabled={submitting} onClick={() => void readPrivateField(meta)}>Decrypt</Button>
                </Stack>
                {privateReadResults[slot] && <Box component="pre" sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', p: 1 }}>
                  {privateReadResults[slot]}
                </Box>}
                <Typography variant="subtitle2" mt={2}>Rotate field key</Typography>
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} mt={1}>
                  <TextField size="small" fullWidth label="Next local content key (32-byte hex)"
                    value={rotationKeys[slot] ?? ''}
                    onChange={(event) => setRotationKeys((previous) => ({ ...previous, [slot]: event.target.value.trim() }))} />
                  <Button variant="outlined" disabled={submitting} onClick={() =>
                    setRotationKeys((previous) => ({ ...previous, [slot]: generateFieldKey() }))}>Generate</Button>
                  <TextField size="small" fullWidth label="Next holder roles (comma separated)"
                    value={rotationHolders[slot] ?? meta.holders.join(',')}
                    onChange={(event) => setRotationHolders((previous) => ({ ...previous, [slot]: event.target.value }))} />
                </Stack>
                <Stack direction="row" spacing={1} mt={1}>
                  <Button variant="outlined" disabled={submitting} onClick={() => void beginPrivateRotation(meta)}>Begin rotation</Button>
                  <Button variant="outlined" disabled={submitting} onClick={() => void stagePrivateRotation(meta)}>Stage selected record</Button>
                  <Button variant="contained" disabled={submitting} onClick={() => void finishPrivateRotation(meta)}>Finish rotation</Button>
                  <Button variant="text" disabled={submitting} onClick={() => void abortPrivateRotation(meta)}>Abort rotation</Button>
                </Stack>
              </Box>;
            })}
          </Stack>
        </Paper>
      )}

      {allowedActions.length > 0 && <Paper id="blueprint-action" variant="outlined" sx={{ p: 3, borderRadius: 3, mb: 4 }}>
        <Stack direction="row" alignItems="center" justifyContent="space-between" mb={2}>
          <Typography variant="h6" fontWeight={800}>
            Execute Blueprint Action
          </Typography>
          <FormControl size="small" sx={{ minWidth: 220 }}>
              <InputLabel>Action</InputLabel>
              <Select
                label="Action"
                value={activeAction?.id ?? ''}
                onChange={(e) => {
                  setSelectedActionId(String(e.target.value));
                  setFormValues({});
                }}
              >
                {allowedActions.map((a) => (
                  <MenuItem key={a.id} value={a.id}>
                    {a.id}
                  </MenuItem>
                ))}
              </Select>
          </FormControl>
        </Stack>

        {activeAction && (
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
      </Paper>}

      {collections.length > 0 && <Paper id="blueprint-records" variant="outlined" sx={{ borderRadius: 3, overflow: 'hidden' }}>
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
      </Paper>}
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
