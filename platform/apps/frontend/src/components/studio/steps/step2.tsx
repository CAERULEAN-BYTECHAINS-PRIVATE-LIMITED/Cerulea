'use client';

import React, { useEffect, useMemo, useState } from "react";
import {
  Box, Stack, Paper, Typography, TextField, Button, IconButton,
  Divider, Select, MenuItem, Tooltip, Fade, Chip, Switch, FormControl,
  Table, TableBody, TableCell, TableContainer, TableHead, TableRow,
  Dialog, DialogTitle, DialogContent, DialogActions, InputAdornment,
  Accordion, AccordionSummary, AccordionDetails, FormControlLabel,
} from "@mui/material";
import { useTheme, styled, alpha } from "@mui/material/styles";
import { useStudio } from "@/context/StudioContext";
import { saveBlueprintWithVersion } from '@/lib/project-state';
import { useRouter } from "next/navigation";

// Icons
import ArrowBackIcon from "@mui/icons-material/KeyboardArrowLeft";
import ArrowForwardIcon from "@mui/icons-material/KeyboardArrowRight";
import AddIcon from "@mui/icons-material/Add";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import StorageIcon from "@mui/icons-material/Storage";
import SecurityIcon from "@mui/icons-material/Security";
import BoltIcon from "@mui/icons-material/Bolt";
import PublicIcon from "@mui/icons-material/Public";
import CodeIcon from "@mui/icons-material/Code";
import AccountTreeIcon from "@mui/icons-material/AccountTree";
import KeyIcon from '@mui/icons-material/Key';
import CloseIcon from '@mui/icons-material/Close';
import QuestionMarkIcon from '@mui/icons-material/QuestionMark';
import AutoFixHighIcon from '@mui/icons-material/AutoFixHigh';
import SearchIcon from "@mui/icons-material/Search";
import HexagonOutlinedIcon from "@mui/icons-material/HexagonOutlined";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";

// Data
import ENTITY_PRESETS_RAW from "@/data/module-entity-presets.json";
import MODULES_SEED_RAW from "@/data/modules.seed.json";

// Internal Components
import RelationshipCanvas, { RelationshipDef as Relationship } from "../logic/RelationshipCanvas";
import LogicCanvas from "../logic/LogicCanvas";
import WorkflowCanvas, { type WorkflowDef } from "../logic/WorkflowCanvas";
import TimelineIcon from "@mui/icons-material/Timeline";

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */
type Phase = "data" | "governance" | "behavior" | "exposure" | "workflows";

type PrivacyClass = "open" | "hash_only" | "encrypted_payload" | "external_payload";

const PRIVACY_CLASS_INFO: Record<PrivacyClass, { label: string; description: string }> = {
  open: { label: "Open", description: "Visible to permitted readers without encryption." },
  hash_only: { label: "Hash only", description: "Only the cryptographic commitment is stored on-chain." },
  encrypted_payload: { label: "Encrypted payload", description: "Field values are encrypted and unreadable without the role key." },
  external_payload: { label: "External payload", description: "Content lives in external storage with a commitment on-chain." },
};

type DataType =
  | "string" | "int" | "decimal" | "boolean" | "timestamp" | "identity"
  | "hash" | "reference" | "enum" | "sum" | "list" | "map" | "optional";

type StorageStrategy = "database" | "on-chain" | "ipfs";

type Field = {
  id: string;
  name: string;
  label?: string;
  unit?: string;
  optionList?: string;
  type: DataType;
  scale?: number;
  storage: StorageStrategy;
  required: boolean;
  unique: boolean;
  indexed: boolean;
  encrypted: boolean;
  description?: string;
  defaultValue?: string;
};

type Entity = {
  id: string;
  name: string;
  description?: string;
  fields: Field[];
  isCore?: boolean;
  privacyClass?: PrivacyClass;
  retentionDays?: number;
  purpose?: string;
  personalData?: boolean;
  lawfulBasis?: 'consent' | { legitimateUse: string };
  consentTracking?: string;
  erasureRule?: string;
  keyHolders?: string[];
  commitmentField?: string;
  locatorField?: string;
  permissions?: Record<string, string>;
};

type ModuleInfo = { id: string; label: string; category?: string };

function uid() { return Math.random().toString(36).slice(2, 10); }

/* ------------------------------------------------------------------ */
/* Helpers: map JSON preset field → Field type                        */
/* ------------------------------------------------------------------ */
function mapFieldType(f: any): DataType {
  if (f.format === "eth-address" || f.type === "address") return "identity";
  if (f.type === "uuid" || f.type === "string" || f.type === "text") return "string";
  if (f.type === "boolean") return "boolean";
  if (f.type === "integer" || f.type === "int" || f.type === "uint256") return "int";
  if (f.type === "float" || f.type === "number" || f.type === "decimal") return "decimal";
  if (f.type === "datetime" || f.type === "timestamp") return "timestamp";
  if (f.type === "json" || f.type === "map") return "map";
  if (f.type === "bytes32" || f.type === "ipfs-hash" || f.type === "hash") return "hash";
  if (f.type === "reference") return "reference";
  if (f.type === "enum") return "enum";
  if (f.type === "sum") return "sum";
  if (f.type === "list") return "list";
  if (f.type === "optional") return "optional";
  return "string";
}

function mapStorage(f: any): StorageStrategy {
  if (f.type === "ipfs-hash") return "ipfs";
  if (f.format === "eth-address" || f.type === "address" || f.type === "uint256" || f.type === "bytes32") return "on-chain";
  return "database";
}

function presetToEntity(preset: any): Entity {
  return {
    id: uid(),
    name: preset.name,
    description: preset.description || "",
    isCore: true,
    fields: (preset.fields || []).map((f: any): Field => ({
      id: uid(),
      name: f.name,
      type: mapFieldType(f),
      scale: mapFieldType(f) === 'decimal' ? (Number.isInteger(f.scale) ? f.scale : 2) : undefined,
      storage: mapStorage(f),
      required: f.nullable === false || f.name === "id",
      unique: f.name === "id" || !!f.unique,
      indexed: f.name === "id" || (f.name || "").endsWith("Id") || f.format === "eth-address",
      encrypted: f.name === "email" || f.name === "password" || f.name === "privateKey",
      defaultValue: (f.name === "createdAt" || f.name === "updatedAt") ? "now()" : undefined,
      description: f.description,
    })),
  };
}

/* ------------------------------------------------------------------ */
/* Catalog helpers                                                     */
/* ------------------------------------------------------------------ */
const PRESETS = (ENTITY_PRESETS_RAW as any).presets as Record<string, any[]>;

const MODULE_LABELS: Record<string, string> = {};
((MODULES_SEED_RAW as any).modules || []).forEach((m: any) => {
  MODULE_LABELS[m.moduleId] = m.title;
});

const MODULE_CATEGORIES: Record<string, string> = {};
((MODULES_SEED_RAW as any).modules || []).forEach((m: any) => {
  MODULE_CATEGORIES[m.moduleId] = m.category || "other";
});

/* ------------------------------------------------------------------ */
/* Styled Components                                                   */
/* ------------------------------------------------------------------ */
const FloatingIsland = styled(Paper)(() => ({
  background: 'var(--c-surface-lowest)',
  border: '1px solid var(--c-outline-variant)',
  boxShadow: '0 8px 24px -4px rgba(0, 29, 50, 0.12)',
  borderRadius: 9999,
  padding: '8px 24px',
  display: 'flex',
  alignItems: 'center',
  gap: 16,
  zIndex: 1000,
  pointerEvents: 'auto',
}));

const StepPill = styled(Paper)(() => ({
  background: 'var(--c-surface-lowest)',
  border: '1px solid var(--c-outline-variant)',
  borderRadius: 9999,
  padding: '8px 20px',
  display: 'flex',
  alignItems: 'center',
  gap: 12,
  boxShadow: '0 2px 8px rgba(0, 29, 50, 0.08)',
  pointerEvents: 'auto',
}));

const PhaseSidebar = styled(Box)(() => ({
  width: 220,
  height: '100%',
  borderRight: '1px solid var(--c-outline-variant)',
  display: 'flex',
  flexDirection: 'column',
  background: 'var(--c-surface-low)',
  paddingTop: 80,
  overflowY: 'auto',
}));

const PhaseItem = styled(Box, { shouldForwardProp: (p) => p !== 'active' })<{ active?: boolean }>(({ theme, active }) => ({
  padding: '12px 20px',
  cursor: 'pointer',
  display: 'flex',
  alignItems: 'center',
  gap: 12,
  borderLeft: `3px solid ${active ? theme.palette.primary.main : 'transparent'}`,
  background: active ? alpha(theme.palette.primary.main, 0.05) : 'transparent',
  color: active ? theme.palette.primary.main : theme.palette.text.secondary,
  transition: 'all 0.2s ease',
  '&:hover': {
    background: active ? alpha(theme.palette.primary.main, 0.08) : alpha(theme.palette.action.hover, 0.5),
    color: active ? theme.palette.primary.main : theme.palette.text.primary,
  },
}));

const Workspace = styled(Box)(() => ({
  flex: 1,
  height: '100%',
  position: 'relative',
  overflow: 'hidden',
  display: 'flex',
  flexDirection: 'column',
  paddingTop: 80,
}));

const OPAQUE_MENU_PROPS = {
  PaperProps: {
    sx: {
      backgroundImage: 'none',
      backgroundColor: (t: any) => t.palette.mode === 'light' ? '#ffffff' : '#1e1e20',
      border: '1px solid',
      borderColor: 'divider',
      boxShadow: '0 8px 32px rgba(0,0,0,0.3)',
    },
  },
};

/* ------------------------------------------------------------------ */
/* Component                                                           */
/* ------------------------------------------------------------------ */
/* ------------------------------------------------------------------ */
/* Fallback entity generator for modules without preset data          */
/* ------------------------------------------------------------------ */
function generateFallbackEntities(mod: ModuleInfo): Entity[] {
  const label = mod.label || mod.id;

  const makeFields = (...extra: Omit<Field, 'id'>[]): Field[] => [
    { id: uid(), name: 'id', type: 'string', storage: 'database', required: true, unique: true, indexed: true, encrypted: false },
    { id: uid(), name: 'createdAt', type: 'timestamp', storage: 'database', required: false, unique: false, indexed: true, encrypted: false, defaultValue: 'now()' },
    { id: uid(), name: 'updatedAt', type: 'timestamp', storage: 'database', required: false, unique: false, indexed: false, encrypted: false, defaultValue: 'now()' },
    ...extra.map(f => ({ ...f, id: uid() })),
  ];

  return [
    {
      id: uid(),
      name: label,
      description: `Core data model for ${label}`,
      isCore: true,
      fields: makeFields(
        { name: 'name', type: 'string', storage: 'database', required: true, unique: false, indexed: true, encrypted: false },
        { name: 'status', type: 'string', storage: 'database', required: true, unique: false, indexed: true, encrypted: false, defaultValue: 'active' },
        { name: 'ownerId', type: 'identity', storage: 'database', required: true, unique: false, indexed: true, encrypted: false },
        { name: 'metadata', type: 'map', storage: 'database', required: false, unique: false, indexed: false, encrypted: false },
      ),
    },
    {
      id: uid(),
      name: `${label}Event`,
      description: `Blockchain events emitted by ${label}`,
      isCore: true,
      fields: makeFields(
        { name: 'eventType', type: 'string', storage: 'database', required: true, unique: false, indexed: true, encrypted: false },
        { name: 'actor', type: 'identity', storage: 'on-chain', required: true, unique: false, indexed: true, encrypted: false },
        { name: 'payload', type: 'map', storage: 'database', required: false, unique: false, indexed: false, encrypted: false },
        { name: 'blockNumber', type: 'int', storage: 'on-chain', required: false, unique: false, indexed: true, encrypted: false },
      ),
    },
    {
      id: uid(),
      name: `${label}Parameters`,
      description: `Parameters for ${label}`,
      isCore: true,
      fields: makeFields(
        { name: 'key', type: 'string', storage: 'database', required: true, unique: true, indexed: true, encrypted: false },
        { name: 'value', type: 'string', storage: 'database', required: false, unique: false, indexed: false, encrypted: false },
        { name: 'isActive', type: 'boolean', storage: 'database', required: true, unique: false, indexed: false, encrypted: false, defaultValue: 'true' },
        { name: 'expiresAt', type: 'timestamp', storage: 'database', required: false, unique: false, indexed: false, encrypted: false },
      ),
    },
    {
      id: uid(),
      name: `${label}Permission`,
      description: `Role-based access control for ${label}`,
      isCore: false,
      fields: makeFields(
        { name: 'role', type: 'string', storage: 'database', required: true, unique: false, indexed: true, encrypted: false },
        { name: 'accountIdentity', type: 'identity', storage: 'on-chain', required: true, unique: false, indexed: true, encrypted: false },
        { name: 'canRead', type: 'boolean', storage: 'database', required: true, unique: false, indexed: false, encrypted: false, defaultValue: 'true' },
        { name: 'canWrite', type: 'boolean', storage: 'database', required: true, unique: false, indexed: false, encrypted: false, defaultValue: 'false' },
        { name: 'grantedAt', type: 'timestamp', storage: 'database', required: false, unique: false, indexed: false, encrypted: false, defaultValue: 'now()' },
      ),
    },
    {
      id: uid(),
      name: `${label}AuditLog`,
      description: `Immutable audit trail for ${label} operations`,
      isCore: false,
      fields: makeFields(
        { name: 'action', type: 'string', storage: 'database', required: true, unique: false, indexed: true, encrypted: false },
        { name: 'actor', type: 'identity', storage: 'database', required: true, unique: false, indexed: true, encrypted: false },
        { name: 'resourceId', type: 'string', storage: 'database', required: true, unique: false, indexed: true, encrypted: false },
        { name: 'changes', type: 'map', storage: 'database', required: false, unique: false, indexed: false, encrypted: false },
        { name: 'ipAddress', type: 'string', storage: 'database', required: false, unique: false, indexed: false, encrypted: false },
      ),
    },
  ];
}

export default function Step2({ goPrev, goNext }: { goPrev?: () => void; goNext?: () => void }) {
  const theme = useTheme();
  const { setStudioState, selectedModules: ctxModules, projectId: ctxProjectId, blueprintVersion: ctxBlueprintVersion, step1Graph: ctxStep1Graph, step2Data: ctxStep2Data, saveDraftToApi } = useStudio();
  const router = useRouter();

  /* ---------- phase navigation ---------- */
  const [phase, setPhase] = useState<Phase>("data");

  /* ---------- entity state ---------- */
  // Per-module entity storage: Record<moduleId, Entity[]>
  const [moduleEntities, setModuleEntities] = useState<Record<string, Entity[]>>({});
  // Modules list from Blueprint (step1)
  const [blueprintModules, setBlueprintModules] = useState<ModuleInfo[]>([]);
  const [selectedModuleId, setSelectedModuleId] = useState<string | null>(null);
  const [selectedEntityId, setSelectedEntityId] = useState<string | null>(null);
  const [addEntityOpen, setAddEntityOpen] = useState(false);
  const [entitySearch, setEntitySearch] = useState('');
  const [relationships, setRelationships] = useState<Relationship[]>([]);
  const [logicMode, setLogicMode] = useState<'visual' | 'code'>('visual');
  const [isHelpOpen, setIsHelpOpen] = useState(false);
  const [accessManifests, setAccessManifests] = useState<
    Record<string, { reads: string[]; writes: string[]; txClass: 'routine' | 'financial' | 'structural' | 'constitutional' }>
  >(() => (ctxStep2Data?.accessManifests as any) || {});
  const [compiledBlueprintActions, setCompiledBlueprintActions] = useState<
    Array<{ action: string; reads: string[]; writes: string[]; txClass: 'routine' | 'financial' | 'structural' | 'constitutional' }>
  >([]);
  const [amfFaults, setAmfFaults] = useState<Record<string, string[]>>({});
  const updateAccessManifest = (
    key: string,
    patch: Partial<{ reads: string[]; writes: string[]; txClass: 'routine' | 'financial' | 'structural' | 'constitutional' }>
  ) => {
    setAccessManifests((prev) => {
      const existing = prev[key] || { reads: [], writes: [], txClass: 'routine' as const };
      const next = { ...prev, [key]: { ...existing, ...patch } };
      setStudioState({ step2Data: { ...ctxStep2Data, accessManifests: next } });
      void saveDraftToApi(2, { step2Data: { ...ctxStep2Data, accessManifests: next } });
      return next;
    });
  };

  // Sync canonical Access Manifests from the actual Blueprint actions via the 7-stage compiler (AMF-007)
  useEffect(() => {
    const collections = Object.values(moduleEntities)
      .flat()
      .map((e) => ({ name: e.name }));

    // Clear stale derived manifests whenever the active Blueprint changes or has no actions
    setCompiledBlueprintActions([]);
    setAmfFaults({});

    let cancelled = false;
    const compileBlueprintPayload = (bpPayload: Record<string, unknown>, fallbackKeys?: string[]) => {
      void fetch('/api/compiler/compile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ blueprint: bpPayload }),
      })
        .then((r) => (r.ok || r.status === 422 ? r.json() : null))
        .then((compiled) => {
          if (cancelled) return;
          if (!compiled || !Array.isArray(compiled.accessManifests)) {
            setCompiledBlueprintActions([]);
            setAmfFaults({});
            return;
          }
          const nextMap: Record<string, { reads: string[]; writes: string[]; txClass: 'routine' | 'financial' | 'structural' | 'constitutional' }> = {};
          for (const entry of compiled.accessManifests as Array<{
            action: string;
            reads: Array<{ collection: string; span: string }>;
            writes: Array<{ collection: string; span: string }>;
            transactionClass: 'routine' | 'financial' | 'structural' | 'constitutional';
          }>) {
            nextMap[entry.action] = {
              reads: (entry.reads || []).map((r) => `${r.collection} (${r.span})`),
              writes: (entry.writes || []).map((w) => `${w.collection} (${w.span})`),
              txClass: entry.transactionClass || 'routine',
            };
          }
          const bpActions = Array.isArray(bpPayload.actions) ? (bpPayload.actions as Array<{ name?: string }>) : [];
          const faultsByAction: Record<string, string[]> = {};
          for (const diag of (compiled.diagnostics || []) as Array<{ code?: string; path?: string; message?: string }>) {
            if (diag.code === 'AMF_DERIVATION_FAULT' && diag.path) {
              const match = diag.path.match(/^actions\[(\d+)\]/);
              const idx = match ? Number(match[1]) : -1;
              const actName = bpActions[idx]?.name ?? fallbackKeys?.[idx];
              if (actName) {
                faultsByAction[actName] = [...(faultsByAction[actName] || []), diag.message || diag.path];
              }
            }
          }
          setAmfFaults(faultsByAction);
          setCompiledBlueprintActions(
            Object.entries(nextMap).map(([action, m]) => ({ action, ...m })),
          );
          setAccessManifests(nextMap);
        })
        .catch(() => {
          if (!cancelled) {
            setCompiledBlueprintActions([]);
            setAmfFaults({});
          }
        });
    };

    if (ctxProjectId) {
      void fetch(`/api/projects/${ctxProjectId}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (cancelled) return;
          if (!data?.project?.blueprintJson) {
            setCompiledBlueprintActions([]);
            setAmfFaults({});
            setAccessManifests({});
            return;
          }
          try {
            const bp = JSON.parse(data.project.blueprintJson) as Record<string, unknown>;
            if (Array.isArray(bp.actions) && bp.actions.length > 0) {
              compileBlueprintPayload(bp);
            } else {
              setCompiledBlueprintActions([]);
              setAccessManifests({});
            }
          } catch {
            setCompiledBlueprintActions([]);
            setAccessManifests({});
          }
        })
        .catch(() => {
          if (!cancelled) {
            setCompiledBlueprintActions([]);
          }
        });
    } else if (Array.isArray((ctxStep2Data as any)?.actions) && (ctxStep2Data as any).actions.length > 0) {
      compileBlueprintPayload({
        collections,
        actions: (ctxStep2Data as any).actions,
      });
    } else {
      setAccessManifests({});
    }

    return () => {
      cancelled = true;
    };
  }, [ctxProjectId, ctxStep2Data, moduleEntities]);

  /* ---------- derived ---------- */
  const allEntities = useMemo(
    () => Object.values(moduleEntities).flat(),
    [moduleEntities]
  );
  const currentModuleEntities = useMemo(
    () => (selectedModuleId ? (moduleEntities[selectedModuleId] || []) : []),
    [moduleEntities, selectedModuleId]
  );
  const selectedEntity = useMemo(
    () => allEntities.find((e) => e.id === selectedEntityId) || null,
    [allEntities, selectedEntityId]
  );

  // Which module owns the selected entity
  const selectedEntityModuleId = useMemo(() => {
    if (!selectedEntityId) return null;
    return Object.entries(moduleEntities).find(([, ents]) =>
      ents.some((e) => e.id === selectedEntityId)
    )?.[0] || null;
  }, [selectedEntityId, moduleEntities]);

  /* ---------- seeding ---------- */
  useEffect(() => {
    try {
      let mods: ModuleInfo[] = [];

      // Priority 1: StudioContext selectedModules — always wins if present
      if (Array.isArray(ctxModules) && ctxModules.length > 0) {
        mods = ctxModules.map((id: string) => ({
          id,
          label: MODULE_LABELS[id] || id,
          category: MODULE_CATEGORIES[id],
        }));
      }

      // Priority 2: StudioContext step1 graph
      if (mods.length === 0 && ctxStep1Graph?.nodes) {
        const seen = new Set<string>();
        ctxStep1Graph.nodes.forEach((n: any) => {
          const mid = n.data?.moduleId;
          if (mid && mid !== '_custom' && !seen.has(mid)) {
            seen.add(mid);
            mods.push({
              id: mid,
              label: n.data?.label || MODULE_LABELS[mid] || mid,
              category: MODULE_CATEGORIES[mid],
            });
          }
        });
      }

      // Priority 3: StudioContext saved draft moduleEntities
      if (mods.length === 0 && ctxStep2Data?.entities?.length) {
        const draftMods = Object.keys((ctxStep2Data as any).moduleEntities || {}).filter((id) => id !== '_custom');
        if (draftMods.length > 0) {
          setModuleEntities((ctxStep2Data as any).moduleEntities);
          setRelationships((ctxStep2Data as any).relationships || []);
          setBlueprintModules(
            draftMods.map((id) => ({
              id,
              label: MODULE_LABELS[id] || id,
              category: MODULE_CATEGORIES[id],
            }))
          );
          setSelectedModuleId(draftMods[0]);
          const firstEnt = (ctxStep2Data as any).moduleEntities[draftMods[0]]?.[0];
          if (firstEnt) setSelectedEntityId(firstEnt.id);
          return;
        }
      }

      // Priority 4: minimum fallback
      if (mods.length === 0) {
        mods = [{ id: 'user-auth', label: 'User Authentication', category: 'identity' }];
      }

      setBlueprintModules(mods);
      setSelectedModuleId(mods[0].id);

      const savedEntities: Record<string, Entity[]> = ((ctxStep2Data as any)?.moduleEntities as Record<string, Entity[]>) || {};
      if (Array.isArray((ctxStep2Data as any)?.relationships)) {
        setRelationships((ctxStep2Data as any).relationships);
      }

      // Seed entities: use saved edits if present for this module, else presets, else fallback
      const seeded: Record<string, Entity[]> = { ...savedEntities };
      mods.forEach((mod) => {
        if (savedEntities[mod.id]?.length > 0) {
          seeded[mod.id] = savedEntities[mod.id];
        } else {
          const preset = PRESETS[mod.id] || [];
          seeded[mod.id] = preset.length > 0
            ? preset.map(presetToEntity)
            : generateFallbackEntities(mod);
        }
      });

      setModuleEntities(seeded);
      const firstEnt = seeded[mods[0].id]?.[0];
      if (firstEnt) setSelectedEntityId(firstEnt.id);
    } catch (e) {
      console.warn('Step2 seeding error:', e);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const [workflows, setWorkflows] = useState<WorkflowDef[]>([]);
  useEffect(() => {
    if (Array.isArray(ctxStep2Data?.workflows)) setWorkflows(ctxStep2Data.workflows as WorkflowDef[]);
  }, [ctxStep2Data?.workflows]);
  const [customRoles, setCustomRoles] = useState<string[]>(['public', 'auth', 'owner', 'admin']);
  useEffect(() => {
    if (Array.isArray(ctxStep2Data?.roles) && ctxStep2Data.roles.every((role: unknown) => typeof role === 'string')) {
      setCustomRoles(Array.from(new Set([...['public', 'auth', 'owner', 'admin'], ...ctxStep2Data.roles])));
    }
  }, [ctxStep2Data?.roles]);
  const [newRoleName, setNewRoleName] = useState('');
  const [customEntityDialogOpen, setCustomEntityDialogOpen] = useState(false);
  const [customEntityForm, setCustomEntityForm] = useState<{ name: string; privacyClass: PrivacyClass; retentionDays: number; purpose: string; personalData: boolean; consentTracking: string; erasureRule: string; keyHolders: string; commitmentField: string; locatorField: string }>({
    name: '',
    privacyClass: 'open',
    retentionDays: 365,
    purpose: 'Operational record storage',
    personalData: false,
    consentTracking: '',
    erasureRule: '',
    keyHolders: '', commitmentField: '', locatorField: '',
  });
  const [customRules, setCustomRules] = useState<Array<{ id: string; modId: string; when: string; then: string; why: string; kind: 'invariant' | 'precondition'; collection?: string; formal: Record<string, unknown>; inputs?: Array<{ name: string; kind: string }> }>>([]);
  useEffect(() => {
    if (Array.isArray(ctxStep2Data?.customRules)) setCustomRules(ctxStep2Data.customRules);
  }, [ctxStep2Data?.customRules]);
  const [ruleDialogOpen, setRuleDialogOpen] = useState(false);
  const [ruleError, setRuleError] = useState<string | null>(null);
  const [ruleForm, setRuleForm] = useState<{ modId: string; when: string; then: string; why: string; kind: 'invariant' | 'precondition'; collection: string; formal: string; inputs: string }>({
    modId: '',
    when: '',
    then: '',
    why: '',
    kind: 'invariant', collection: '', formal: '', inputs: '[]',
  });
  const [logicGraph, setLogicGraph] = useState<{ nodes: any[]; edges: any[] }>({ nodes: [], edges: [] });

  /* ---------- save (STU-073) ---------- */
  const handleSave = async () => {
    const flatEntities = Object.values(moduleEntities).flat();
    const snapshot = { moduleEntities, entities: flatEntities, relationships, accessManifests, workflows, customRules, logicGraph, roles: customRoles, permissions: ctxStep2Data?.permissions ?? {} };
    setStudioState({ step2Data: snapshot as any });
    if (ctxProjectId) {
      try {
        const currentResponse = await fetch(`/api/projects/${encodeURIComponent(ctxProjectId)}/blueprint`, { cache: 'no-store' });
        if (!currentResponse.ok) throw new Error('The current Blueprint could not be loaded.');
        const current = await currentResponse.json() as { version: number; blueprint: Record<string, any> };
        if (ctxBlueprintVersion > 0 && current.version !== ctxBlueprintVersion) {
          setStudioState({ draftSaveError: `A newer Blueprint version (${current.version}) exists. Reload the project and reapply your changes.` });
          return;
        }
        const existingCollections = new Map((Array.isArray(current.blueprint.collections) ? current.blueprint.collections : []).map((collection: any) => [collection.name, collection]));
        const existingTypes = new Map((Array.isArray(current.blueprint.types) ? current.blueprint.types : []).map((type: any) => [type.name, type]));
        const kindOf = (field: Field) => field.type === 'string' ? 'text' : field.type === 'int' ? 'integer' : field.type;
        const generated = Object.entries(moduleEntities).flatMap(([moduleId, entities]) => entities.map((entity) => ({ moduleId, entity })));
        const generatedNames = new Set(generated.map(({ entity }) => entity.name));
        if (generatedNames.size !== generated.length) {
          throw new Error('Two collections share a name. Rename one before saving the Blueprint.');
        }
        for (const { entity } of generated) {
          if (new Set(entity.fields.map((field) => field.name)).size !== entity.fields.length) {
            throw new Error(`Collection "${entity.name}" has duplicate field names. Rename the duplicate before saving.`);
          }
        }
        const untouchedCollections = (Array.isArray(current.blueprint.collections) ? current.blueprint.collections : [])
          .filter((collection: { name?: string; moduleId?: string }) => !collection.moduleId && !generatedNames.has(collection.name ?? ''));
        const collections = [...untouchedCollections, ...generated.map(({ moduleId, entity }) => {
          const previous = (existingCollections.get(entity.name) ?? {}) as Record<string, unknown>;
          const primaryKey = entity.fields.find((field) => field.unique)?.name ?? entity.fields[0]?.name;
          return {
            ...previous,
            name: entity.name,
            recordType: entity.name,
            primaryKey,
            secondaryIndexes: entity.fields.filter((field) => field.indexed && field.name !== primaryKey).map((field) => field.name),
            fields: entity.fields.map((field) => ({
              name: field.name,
              kind: kindOf(field),
              required: field.required,
              private: field.encrypted,
              unique: field.unique,
              ...(field.type === 'decimal' ? { scale: field.scale ?? 2 } : {}),
            })),
            privacyClass: entity.privacyClass ?? 'open',
            purpose: entity.purpose,
            retention: entity.retentionDays ? `${entity.retentionDays} days` : undefined,
            personalData: entity.personalData === true,
            lawfulBasis: entity.personalData ? entity.lawfulBasis ?? 'consent' : undefined,
            consentTracking: entity.personalData ? entity.consentTracking ?? '' : undefined,
            erasureRule: entity.personalData ? entity.erasureRule : undefined,
            keyHolders: entity.keyHolders ?? previous.keyHolders,
            commitmentField: entity.commitmentField ?? previous.commitmentField,
            locatorField: entity.locatorField ?? previous.locatorField,
            moduleId,
          };
        })];
        const untouchedTypes = (Array.isArray(current.blueprint.types) ? current.blueprint.types : [])
          .filter((type: { name?: string; moduleId?: string }) => !type.moduleId && !generatedNames.has(type.name ?? ''));
        const types = [...untouchedTypes, ...generated.map(({ moduleId, entity }) => ({
          ...((existingTypes.get(entity.name) ?? {}) as Record<string, unknown>),
          name: entity.name,
          kind: 'record',
          fields: entity.fields.map((field) => ({
            name: field.name,
            kind: kindOf(field),
            ...(field.type === 'decimal' ? { scale: field.scale ?? 2 } : {}),
          })),
          moduleId,
        }))];
        const existingRoles = Array.isArray(current.blueprint.identities) ? current.blueprint.identities as Array<{ name?: string }> : [];
        const knownRoles = new Set(existingRoles.map((role) => role.name).filter((role): role is string => typeof role === 'string'));
        const identities = [...existingRoles, ...customRoles.filter((role) => !knownRoles.has(role)).map((name) => ({ name }))];
        const generatedPermissionRows = generated.flatMap(({ entity }) => {
          const selected = entity.permissions ?? (ctxStep2Data?.permissions?.[entity.id] as Record<string, string> | undefined) ?? {};
          return (['create', 'read', 'update', 'delete'] as const).map((capability) => {
            const role = selected[capability] ?? (capability === 'read' ? 'public' : 'owner');
            if (!customRoles.includes(role) && !knownRoles.has(role)) throw new Error(`Collection "${entity.name}" names undeclared role "${role}".`);
            return {
              role, collection: entity.name,
              read: capability === 'read', create: capability === 'create',
              update: capability === 'update', delete: capability === 'delete',
            };
          });
        });
        const untouchedPermissions = (Array.isArray(current.blueprint.permissions) ? current.blueprint.permissions : [])
          .filter((permission: { collection?: string }) => !generatedNames.has(permission.collection ?? ''));
        const permissions = [...untouchedPermissions, ...generatedPermissionRows];
        const generatedActions = generated.flatMap(({ moduleId, entity }) => {
          const primary = entity.fields.find((field) => field.unique) ?? entity.fields[0];
          if (!primary) throw new Error(`Collection "${entity.name}" needs a primary key before actions can be generated.`);
          const selected = entity.permissions ?? (ctxStep2Data?.permissions?.[entity.id] as Record<string, string> | undefined) ?? {};
          const record = { Bound: 'record' };
          const key = { Exact: { Field: { base: record, field: primary.name } } };
          const params = [{ name: 'record', kind: 'record', target: entity.name, summary: `The ${entity.name} record.` }];
          const create = {
            name: `${entity.name}_create`, summary: `Create one ${entity.name} record.`,
            parameters: params, preconditions: [], effects: [{ Insert: { collection: entity.name, key, record } }],
            compensation: [], emittedEvents: [], transactionClass: 'routine',
            permittedRoles: [selected.create ?? 'owner'], moduleId,
          };
          const mutable = entity.fields.filter((field) => field.name !== primary.name);
          const update = mutable.length ? [{
            name: `${entity.name}_update`, summary: `Update one ${entity.name} record.`,
            parameters: params, preconditions: [],
            effects: mutable.map((field) => ({ Update: {
              collection: entity.name, key, field: [field.name],
              value: { Field: { base: record, field: field.name } },
            } })),
            compensation: [], emittedEvents: [], transactionClass: 'routine',
            permittedRoles: [selected.update ?? 'owner'], moduleId,
          }] : [];
          return [create, ...update];
        });
        const generatedActionNames = new Set(generatedActions.map((action) => action.name));
        const untouchedActions = (Array.isArray(current.blueprint.actions) ? current.blueprint.actions : [])
          .filter((action: { name?: string; moduleId?: string }) => !action.moduleId && !generatedActionNames.has(action.name ?? ''));
        const actions = [...untouchedActions, ...generatedActions];
        const untouchedRules = (Array.isArray(current.blueprint.rules) ? current.blueprint.rules : [])
          .filter((rule: { moduleId?: string }) => !rule.moduleId);
        const rules = [...untouchedRules, ...customRules.map((rule) => ({
          name: rule.id,
          kind: rule.kind,
          collection: rule.kind === 'invariant' ? rule.collection : undefined,
          inputs: rule.kind === 'precondition' ? rule.inputs ?? [] : undefined,
          formal: rule.formal,
          plainSentence: `${rule.when}. ${rule.why}`,
          fix: rule.then,
          moduleId: rule.modId,
        }))];
        const untouchedWorkflows = (Array.isArray(current.blueprint.workflows) ? current.blueprint.workflows : [])
          .filter((workflow: { moduleId?: string }) => !workflow.moduleId);
        const savedWorkflows = workflows.map((workflow) => {
          if (!workflow.collection?.trim() || !workflow.stateField?.trim()) {
            throw new Error(`Workflow "${workflow.name}" needs a collection and state field before saving.`);
          }
          return {
            name: workflow.id,
            collection: workflow.collection.trim(),
            stateField: workflow.stateField.trim(),
            initialState: workflow.states.find((state) => state.isInitial)?.id ?? workflow.states[0]?.id,
            states: workflow.states.map((state) => state.id),
            terminalStates: workflow.states.filter((state) => state.isTerminal).map((state) => state.id),
            transitions: workflow.transitions.map((transition) => ({
              from: transition.from, to: transition.to,
              ...(transition.action ? { action: transition.action } : {}),
              ...(transition.timerMs && transition.timerMs > 0
                ? { timerMs: transition.timerMs }
                : transition.guard ? { guard: transition.guard } : {}),
            })),
            deadlines: workflow.deadlines ?? [],
            cycles: 'forbid',
            summary: workflow.name,
            ...(selectedModuleId ? { moduleId: selectedModuleId } : {}),
          };
        });
        const saved = await saveBlueprintWithVersion({
          projectId: ctxProjectId,
          blueprint: { ...current.blueprint, collections, types, identities, permissions, rules, actions, workflows: [...untouchedWorkflows, ...savedWorkflows] },
          expectedVersion: current.version,
        });
        if (!saved.ok) {
          setStudioState({ draftSaveError: saved.error ?? 'The Blueprint schema could not be saved.' });
          return;
        }
        const savedVersion = saved.version ?? current.version;
        setStudioState({ blueprintVersion: savedVersion, draftSaveError: undefined });
        const hasCollection = flatEntities.length > 0;
        const hasPermission = Boolean(ctxStep2Data?.permissions && Object.keys(ctxStep2Data.permissions).length > 0) || flatEntities.some((e: any) => e.permissions);
        const stateResponse = await fetch(`/api/projects/${encodeURIComponent(ctxProjectId)}/build-state`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            stepFlags: { schema: hasCollection && hasPermission },
          }),
        });
        if (!stateResponse.ok) throw new Error(`The Blueprint was saved, but the step marker failed (HTTP ${stateResponse.status}).`);
        if (!await saveDraftToApi(2, { step2Data: snapshot }, ctxProjectId, savedVersion)) return;
      } catch (err) {
        setStudioState({ draftSaveError: err instanceof Error ? err.message : 'The Blueprint schema could not be saved.' });
        return;
      }
    }
    if (goNext) goNext();
  };

  /* ---------- entity actions (STU-059) ---------- */
  const addBlankEntity = () => {
    setCustomEntityForm({ name: '', privacyClass: 'open', retentionDays: 365, purpose: 'Operational record storage', personalData: false, consentTracking: '', erasureRule: '', keyHolders: '', commitmentField: '', locatorField: '' });
    setCustomEntityDialogOpen(true);
  };

  const confirmCreateCustomEntity = () => {
    if (!selectedModuleId || !customEntityForm.name.trim()) return;
    const id = uid();
    const newEnt: Entity = {
      id,
      name: customEntityForm.name.trim(),
      description: '',
      isCore: false,
      privacyClass: customEntityForm.privacyClass,
      retentionDays: Number(customEntityForm.retentionDays) || 365,
      purpose: customEntityForm.purpose.trim() || 'Operational record storage',
      personalData: customEntityForm.personalData,
      lawfulBasis: customEntityForm.personalData ? 'consent' : undefined,
      consentTracking: customEntityForm.consentTracking.trim(),
      erasureRule: customEntityForm.erasureRule.trim(),
      keyHolders: customEntityForm.keyHolders.split(',').map((value) => value.trim()).filter(Boolean),
      commitmentField: customEntityForm.commitmentField.trim() || undefined,
      locatorField: customEntityForm.locatorField.trim() || undefined,
      fields: [{ id: uid(), name: 'id', type: 'string', storage: 'database', required: true, unique: true, indexed: true, encrypted: false }],
    };
    setModuleEntities((prev) => ({
      ...prev,
      [selectedModuleId]: [...(prev[selectedModuleId] || []), newEnt],
    }));
    setSelectedEntityId(id);
    setCustomEntityDialogOpen(false);
  };

  const deleteEntity = (modId: string, entId: string) => {
    const target = (moduleEntities[modId] || []).find((e) => e.id === entId);
    if (target?.isCore) return;
    setModuleEntities((prev) => ({
      ...prev,
      [modId]: (prev[modId] || []).filter((e) => e.id !== entId),
    }));
    if (selectedEntityId === entId) setSelectedEntityId(null);
  };

  const updateEntity = (modId: string, entId: string, patch: Partial<Entity>) => {
    const prevEnt = (moduleEntities[modId] || []).find((e) => e.id === entId);
    if (patch.name && prevEnt && patch.name !== prevEnt.name) {
      const oldName = prevEnt.name;
      const newName = patch.name;
      setRelationships((rels) =>
        rels.map((r: any) => ({
          ...r,
          fromEntity: r.fromEntity === oldName ? newName : r.fromEntity,
          toEntity: r.toEntity === oldName ? newName : r.toEntity,
        })),
      );
    }
    setModuleEntities((prev) => ({
      ...prev,
      [modId]: (prev[modId] || []).map((e) => (e.id === entId ? { ...e, ...patch } : e)),
    }));
  };

  const addField = () => {
    if (!selectedEntity || !selectedEntityModuleId) return;
    const newField: Field = {
      id: uid(), name: 'newField', type: 'string', storage: 'database',
      required: false, unique: false, indexed: false, encrypted: false,
    };
    updateEntity(selectedEntityModuleId, selectedEntity.id, {
      fields: [...selectedEntity.fields, newField],
    });
  };

  const updateField = (fieldId: string, patch: Partial<Field>) => {
    if (!selectedEntity || !selectedEntityModuleId) return;
    updateEntity(selectedEntityModuleId, selectedEntity.id, {
      fields: selectedEntity.fields.map((f) => (f.id === fieldId ? { ...f, ...patch } : f)),
    });
  };

  const deleteField = (fieldId: string) => {
    if (!selectedEntity || !selectedEntityModuleId) return;
    updateEntity(selectedEntityModuleId, selectedEntity.id, {
      fields: selectedEntity.fields.filter((f) => f.id !== fieldId),
    });
  };

  const addEntityFromCatalog = (preset: any) => {
    if (!selectedModuleId) return;
    const ent = presetToEntity({ ...preset, isCore: false });
    ent.isCore = false;
    setModuleEntities((prev) => ({
      ...prev,
      [selectedModuleId]: [...(prev[selectedModuleId] || []), ent],
    }));
    setSelectedEntityId(ent.id);
    setAddEntityOpen(false);
  };

  /* ---------- catalog for "Add More Entities" dialog ---------- */
  const catalogEntries = useMemo(() => {
    const currentNames = new Set(currentModuleEntities.map((e) => e.name.toLowerCase()));
    const entries: Array<{ moduleId: string; moduleLabel: string; entity: any }> = [];
    Object.entries(PRESETS).forEach(([moduleId, ents]) => {
      ents.forEach((ent) => {
        if (!currentNames.has(ent.name.toLowerCase())) {
          entries.push({
            moduleId,
            moduleLabel: MODULE_LABELS[moduleId] || moduleId,
            entity: ent,
          });
        }
      });
    });
    return entries;
  }, [currentModuleEntities]);

  const filteredCatalog = useMemo(() => {
    if (!entitySearch) return catalogEntries;
    const q = entitySearch.toLowerCase();
    return catalogEntries.filter(
      (e) =>
        e.entity.name.toLowerCase().includes(q) ||
        e.moduleLabel.toLowerCase().includes(q)
    );
  }, [catalogEntries, entitySearch]);

  // Group by module label for display
  const catalogGroups = useMemo(() => {
    const groups: Record<string, typeof filteredCatalog> = {};
    filteredCatalog.forEach((e) => {
      const key = e.moduleLabel;
      if (!groups[key]) groups[key] = [];
      groups[key].push(e);
    });
    return groups;
  }, [filteredCatalog]);

  /* ---------------------------------------------------------------- */
  /* Render: DATA LAYER (3-column)                                    */
  /* ---------------------------------------------------------------- */
  const renderDataLayer = () => (
    <Box sx={{ height: '100%', display: 'flex', overflow: 'hidden' }}>

      {/* COLUMN 1: Blueprint Modules */}
      <Box
        sx={{
          width: 200, flexShrink: 0,
          borderRight: `1px solid ${theme.palette.divider}`,
          bgcolor: alpha(theme.palette.background.default, 0.4),
          display: 'flex', flexDirection: 'column', overflowY: 'auto',
        }}
      >
        <Box sx={{ p: 2, pb: 1, borderBottom: `1px solid ${theme.palette.divider}` }}>
          <Stack direction="row" alignItems="center" spacing={0.5} mb={0.25}>
            <HexagonOutlinedIcon sx={{ fontSize: 14, color: 'text.secondary' }} />
            <Typography variant="overline" fontWeight={800} fontSize="0.6rem" color="text.secondary">
              BLUEPRINT MODULES
            </Typography>
          </Stack>
          <Typography variant="caption" color="text.secondary" sx={{ lineHeight: 1.3 }}>
            Entities pre-filled from your Blueprint selections.
          </Typography>
        </Box>
        <Box sx={{ flex: 1, py: 1 }}>
          {blueprintModules.length === 0 ? (
            <Box sx={{ p: 2 }}>
              <Typography variant="caption" color="text.disabled">
                Add modules in Blueprint Builder (Step 2) first.
              </Typography>
            </Box>
          ) : (
            blueprintModules.map((mod) => {
              const count = moduleEntities[mod.id]?.length || 0;
              const isActive = selectedModuleId === mod.id;
              return (
                <Box
                  key={mod.id}
                  onClick={() => {
                    setSelectedModuleId(mod.id);
                    const first = moduleEntities[mod.id]?.[0];
                    if (first) setSelectedEntityId(first.id);
                  }}
                  sx={{
                    mx: 1, mb: 0.5, px: 1.5, py: 1.25, borderRadius: 2, cursor: 'pointer',
                    bgcolor: isActive ? alpha(theme.palette.primary.main, 0.1) : 'transparent',
                    border: `1px solid ${isActive ? alpha(theme.palette.primary.main, 0.3) : 'transparent'}`,
                    '&:hover': { bgcolor: isActive ? alpha(theme.palette.primary.main, 0.12) : alpha(theme.palette.action.hover, 0.5) },
                  }}
                >
                  <Typography
                    variant="body2"
                    fontWeight={700}
                    color={isActive ? 'primary.main' : 'text.primary'}
                    sx={{ lineHeight: 1.3 }}
                  >
                    {mod.label}
                  </Typography>
                  <Stack direction="row" alignItems="center" spacing={0.5} mt={0.25}>
                    <Typography variant="caption" color="text.secondary">
                      {count} {count === 1 ? 'entity' : 'entities'}
                    </Typography>
                    {mod.category && (
                      <Chip
                        label={mod.category.replace(/-/g, ' ')}
                        size="small"
                        sx={{ height: 14, fontSize: '0.55rem', fontWeight: 700, opacity: 0.7 }}
                      />
                    )}
                  </Stack>
                </Box>
              );
            })
          )}
        </Box>
      </Box>

      {/* COLUMN 2: Entity List for selected module */}
      <Box
        sx={{
          width: 260, flexShrink: 0,
          borderRight: `1px solid ${theme.palette.divider}`,
          bgcolor: alpha(theme.palette.background.default, 0.2),
          display: 'flex', flexDirection: 'column', overflowY: 'auto',
        }}
      >
        {/* AMF-007: Derived Access Manifests in the Data schema step */}
        {compiledBlueprintActions.length > 0 && (
          <Box sx={{ p: 1.5, borderBottom: `1px solid ${theme.palette.divider}`, bgcolor: alpha(theme.palette.info.main, 0.04) }}>
            <Typography variant="overline" fontWeight={800} fontSize="0.6rem" color="text.secondary" display="block" sx={{ mb: 0.75 }}>
              ACTION ACCESS MANIFESTS (READ-ONLY)
            </Typography>
            <Stack spacing={0.75}>
              {compiledBlueprintActions.map((entry) => (
                <Paper key={`data-amf-${entry.action}`} variant="outlined" sx={{ p: 1, borderRadius: 1.5 }}>
                  <Typography variant="caption" fontWeight={700} sx={{ fontFamily: 'monospace', display: 'block', mb: 0.5 }}>
                    {entry.action}
                  </Typography>
                  <Stack direction="row" flexWrap="wrap" gap={0.5}>
                    {entry.reads.map((r) => (
                      <Chip key={`ds-r-${r}`} label={`R: ${r}`} size="small" variant="outlined" color="info" clickable={false} sx={{ height: 18, fontSize: '0.62rem', fontFamily: 'monospace' }} />
                    ))}
                    {entry.writes.map((w) => (
                      <Chip key={`ds-w-${w}`} label={`W: ${w}`} size="small" variant="outlined" color="warning" clickable={false} sx={{ height: 18, fontSize: '0.62rem', fontFamily: 'monospace' }} />
                    ))}
                    {entry.reads.length === 0 && entry.writes.length === 0 && (
                      <Chip label="NO ACCESS" size="small" variant="outlined" clickable={false} sx={{ height: 18, fontSize: '0.62rem', fontFamily: 'monospace' }} />
                    )}
                  </Stack>
                </Paper>
              ))}
            </Stack>
          </Box>
        )}
        <Box sx={{ p: 2, pb: 1, borderBottom: `1px solid ${theme.palette.divider}` }}>
          <Typography variant="overline" fontWeight={800} fontSize="0.6rem" color="text.secondary">
            ENTITIES
          </Typography>
          <Tooltip
            title="An entity is a entity representing a core object in your app (like User, Token, or Order). Each entity becomes a database table or smart contract struct."
            placement="right"
            arrow
          >
            <InfoOutlinedIcon sx={{ fontSize: 12, color: 'text.secondary', ml: 0.5, cursor: 'help', verticalAlign: 'middle' }} />
          </Tooltip>
          {selectedModuleId && blueprintModules.find((m) => m.id === selectedModuleId) && (
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.25 }}>
              {blueprintModules.find((m) => m.id === selectedModuleId)?.label}
            </Typography>
          )}
        </Box>

        <Box sx={{ flex: 1, py: 1 }}>
          {currentModuleEntities.length === 0 && selectedModuleId ? (
            <Box sx={{ p: 2 }}>
              <Typography variant="caption" color="text.disabled">
                No entities yet. Add one below.
              </Typography>
            </Box>
          ) : (
            currentModuleEntities.map((ent) => {
              const isActive = selectedEntityId === ent.id;
              return (
                <Box
                  key={ent.id}
                  onClick={() => setSelectedEntityId(ent.id)}
                  sx={{
                    mx: 1, mb: 0.5, px: 1.5, py: 1, borderRadius: 2, cursor: 'pointer',
                    bgcolor: isActive ? alpha(theme.palette.primary.main, 0.1) : 'transparent',
                    border: `1px solid ${isActive ? alpha(theme.palette.primary.main, 0.3) : 'transparent'}`,
                    '&:hover': { bgcolor: isActive ? alpha(theme.palette.primary.main, 0.12) : alpha(theme.palette.action.hover, 0.4) },
                  }}
                >
                  <Stack direction="row" alignItems="center" justifyContent="space-between">
                    <Stack direction="row" alignItems="center" spacing={1}>
                      <StorageIcon sx={{ fontSize: 14, color: isActive ? 'primary.main' : 'text.secondary' }} />
                      <Box>
                        <Typography
                          variant="body2"
                          fontWeight={700}
                          color={isActive ? 'primary.main' : 'text.primary'}
                        >
                          {ent.name}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {ent.fields.length} fields
                          {ent.isCore && (
                            <Chip
                              label="Core"
                              size="small"
                              sx={{ ml: 0.5, height: 14, fontSize: '0.55rem', fontWeight: 700, bgcolor: alpha(theme.palette.success.main, 0.12), color: 'success.main' }}
                            />
                          )}
                        </Typography>
                      </Box>
                    </Stack>
                    {!ent.isCore && (
                      <IconButton
                        size="small"
                        color="error"
                        onClick={(ev) => { ev.stopPropagation(); deleteEntity(selectedModuleId!, ent.id); }}
                        sx={{ opacity: 0, '.MuiBox-root:hover > * > &': { opacity: 1 } }}
                      >
                        <DeleteOutlineIcon sx={{ fontSize: 14 }} />
                      </IconButton>
                    )}
                  </Stack>
                </Box>
              );
            })
          )}
        </Box>

        {selectedModuleId && (
          <Box sx={{ p: 1.5, borderTop: `1px solid ${theme.palette.divider}` }}>
            <Button
              startIcon={<AddIcon />}
              variant="outlined"
              size="small"
              fullWidth
              onClick={() => setAddEntityOpen(true)}
              sx={{ borderRadius: 2, mb: 0.75, fontWeight: 700 }}
            >
              Add More Entities
            </Button>
            <Button
              startIcon={<AddIcon />}
              size="small"
              fullWidth
              onClick={addBlankEntity}
              sx={{ borderRadius: 2, color: 'text.secondary' }}
            >
              Add Custom Entity
            </Button>
          </Box>
        )}
      </Box>

      {/* COLUMN 3: Field Editor */}
      {selectedEntity ? (
        <Box sx={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          {/* Entity Header */}
          <Box
            sx={{
              px: 3, py: 2, borderBottom: `1px solid ${theme.palette.divider}`,
              bgcolor: alpha(theme.palette.background.paper, 0.6), flexShrink: 0,
            }}
          >
            <Stack direction="row" alignItems="center" spacing={2}>
              <TextField
                variant="standard"
                value={selectedEntity.name}
                onChange={(e) => updateEntity(selectedEntityModuleId!, selectedEntity.id, { name: e.target.value })}
                InputProps={{
                  disableUnderline: true,
                  style: { fontSize: '1.3rem', fontWeight: 800 },
                }}
              />
              <Chip
                label={selectedEntity.isCore ? 'Core Entity' : 'Custom Entity'}
                size="small"
                color={selectedEntity.isCore ? 'primary' : 'default'}
                variant="outlined"
              />
            </Stack>
            <TextField
              variant="standard"
              placeholder="Add a description..."
              value={selectedEntity.description || ''}
              onChange={(e) => updateEntity(selectedEntityModuleId!, selectedEntity.id, { description: e.target.value })}
              InputProps={{ disableUnderline: true, style: { fontSize: '0.82rem' } }}
              fullWidth
              sx={{ mt: 0.5 }}
            />
          </Box>

          {/* Fields Table */}
          <Box sx={{ flex: 1, overflow: 'auto', p: 2.5 }}>
            <Stack direction="row" alignItems="center" justifyContent="space-between" mb={1.5}>
              <Typography variant="subtitle2" fontWeight={800}>
                Fields
                <Tooltip title="A field is a single piece of data on this entity (like a name, email address, or token balance). Each field has a type, storage location, and constraints." arrow>
                  <InfoOutlinedIcon sx={{ fontSize: 13, color: 'text.secondary', ml: 0.5, cursor: 'help', verticalAlign: 'middle' }} />
                </Tooltip>
              </Typography>
              <Button startIcon={<AddIcon />} size="small" onClick={addField} sx={{ borderRadius: 2 }}>
                Add Field
              </Button>
            </Stack>
            <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 2 }}>
              <Table size="small">
                <TableHead sx={{ bgcolor: alpha(theme.palette.action.hover, 0.05) }}>
                  <TableRow>
                    <TableCell width="18%">
                      Field Name
                    </TableCell>
                    <TableCell width="14%">
                      Kind
                      <Tooltip title="The thirteen Blueprint kinds: String, Integer, Fixed-point Decimal, Boolean, Timestamp, Identity, Hash, Reference, Enum, Sum Type, List, Map, Optional." arrow>
                        <InfoOutlinedIcon sx={{ fontSize: 11, color: 'text.secondary', ml: 0.5, cursor: 'help', verticalAlign: 'middle' }} />
                      </Tooltip>
                    </TableCell>
                    <TableCell width="12%">
                      Storage
                      <Tooltip title="Database: indexed off-chain store. On-Chain: verified Blockchain record state. IPFS: content-addressed external payload." arrow>
                        <InfoOutlinedIcon sx={{ fontSize: 11, color: 'text.secondary', ml: 0.5, cursor: 'help', verticalAlign: 'middle' }} />
                      </Tooltip>
                    </TableCell>
                    <TableCell width="22%">
                      Constraints
                      <Tooltip title="Req = Required. Unq = Unique (writes a Blueprint index). Priv = Private (writes encrypted class)." arrow>
                        <InfoOutlinedIcon sx={{ fontSize: 11, color: 'text.secondary', ml: 0.5, cursor: 'help', verticalAlign: 'middle' }} />
                      </Tooltip>
                    </TableCell>
                    <TableCell width="10%">Default</TableCell>
                    <TableCell width="10%">Label</TableCell>
                    <TableCell width="8%">Unit / Options</TableCell>
                    <TableCell width="6%"></TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {selectedEntity.fields.map((f) => (
                    <TableRow key={f.id} hover>
                      <TableCell>
                        <TextField
                          size="small" fullWidth value={f.name} variant="standard"
                          onChange={(e) => updateField(f.id, { name: e.target.value })}
                          InputProps={{
                            disableUnderline: true,
                            startAdornment: f.name === 'id'
                              ? <KeyIcon sx={{ fontSize: 14, color: 'warning.main', mr: 0.5 }} />
                              : null,
                            style: { fontWeight: 600 },
                          }}
                        />
                      </TableCell>
                      <TableCell>
                        <Select
                          size="small" fullWidth value={f.type} variant="standard" disableUnderline
                          onChange={(e) => updateField(f.id, {
                            type: e.target.value as DataType,
                            ...(e.target.value === 'decimal' ? { scale: f.scale ?? 2 } : {}),
                          })}
                          MenuProps={OPAQUE_MENU_PROPS as any}
                        >
                          <MenuItem value="string">String</MenuItem>
                          <MenuItem value="int">Integer</MenuItem>
                          <MenuItem value="decimal">Decimal (Fixed-point)</MenuItem>
                          <MenuItem value="boolean">Boolean</MenuItem>
                          <MenuItem value="timestamp">Timestamp</MenuItem>
                          <MenuItem value="identity">Identity</MenuItem>
                          <MenuItem value="hash">Hash</MenuItem>
                          <MenuItem value="reference">Reference</MenuItem>
                          <MenuItem value="enum">Enum</MenuItem>
                          <MenuItem value="sum">Sum Type</MenuItem>
                          <MenuItem value="list">List</MenuItem>
                          <MenuItem value="map">Map</MenuItem>
                          <MenuItem value="optional">Optional</MenuItem>
                        </Select>
                      </TableCell>
                      <TableCell>
                        <Select
                          size="small" fullWidth value={f.storage} variant="standard" disableUnderline
                          onChange={(e) => updateField(f.id, { storage: e.target.value as StorageStrategy })}
                          MenuProps={OPAQUE_MENU_PROPS as any}
                          sx={{ color: f.storage === 'on-chain' ? 'warning.main' : f.storage === 'ipfs' ? 'info.main' : 'text.primary' }}
                        >
                          <MenuItem value="database">Database</MenuItem>
                          <MenuItem value="on-chain">On-Chain</MenuItem>
                          <MenuItem value="ipfs">IPFS</MenuItem>
                        </Select>
                      </TableCell>
                      <TableCell>
                        <Stack direction="row" spacing={0.5}>
                          <Chip
                            label="Req" size="small" clickable
                            onClick={() => updateField(f.id, { required: !f.required })}
                            color={f.required ? "primary" : "default"}
                            variant={f.required ? "filled" : "outlined"}
                          />
                          <Chip
                            label="Unq" size="small" clickable
                            onClick={() => updateField(f.id, { unique: !f.unique })}
                            color={f.unique ? "secondary" : "default"}
                            variant={f.unique ? "filled" : "outlined"}
                          />
                          <Chip
                            label="Priv" size="small" clickable
                            onClick={() => updateField(f.id, { encrypted: !f.encrypted })}
                            color={f.encrypted ? "success" : "default"}
                            variant={f.encrypted ? "filled" : "outlined"}
                          />
                        </Stack>
                      </TableCell>
                      <TableCell>
                        <TextField
                          size="small" fullWidth placeholder="-"
                          value={f.defaultValue || ''}
                          onChange={(e) => updateField(f.id, { defaultValue: e.target.value })}
                        />
                      </TableCell>
                      <TableCell>
                        <TextField
                          size="small" fullWidth placeholder="Label"
                          value={f.label || ''}
                          onChange={(e) => updateField(f.id, { label: e.target.value })}
                        />
                      </TableCell>
                      <TableCell>
                        {f.type === 'decimal' ? (
                          <TextField
                            size="small" fullWidth type="number" label="Scale"
                            inputProps={{ min: 0, max: 30, step: 1 }}
                            value={f.scale ?? 2}
                            onChange={(e) => updateField(f.id, { scale: Math.max(0, Math.min(30, Math.trunc(Number(e.target.value) || 0))) })}
                          />
                        ) : (
                          <TextField
                            size="small" fullWidth placeholder={f.type === 'enum' ? 'A, B, C' : 'Unit'}
                            value={f.type === 'enum' ? (f.optionList || '') : (f.unit || '')}
                            onChange={(e) =>
                              updateField(
                                f.id,
                                f.type === 'enum' ? { optionList: e.target.value } : { unit: e.target.value },
                              )
                            }
                          />
                        )}
                      </TableCell>
                      <TableCell>
                        <IconButton size="small" color="error" onClick={() => deleteField(f.id)}>
                          <DeleteOutlineIcon sx={{ fontSize: 14 }} />
                        </IconButton>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </Box>
        </Box>
      ) : (
        <Box sx={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 1, opacity: 0.5 }}>
          <StorageIcon sx={{ fontSize: 40 }} />
          <Typography variant="body2">Select an entity to edit its fields</Typography>
        </Box>
      )}
    </Box>
  );

  /* ---------------------------------------------------------------- */
  /* Render: GOVERNANCE                                               */
  /* ---------------------------------------------------------------- */
  const renderGovernance = () => (
    <Box sx={{ p: 4, height: '100%', overflowY: 'auto', display: 'flex', justifyContent: 'center' }}>
      <Box sx={{ width: '100%', maxWidth: 1000 }}>
        <Typography variant="h5" fontWeight={800}>Access &amp; Roles</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2, mt: 0.5 }}>
          Define Blueprint roles and capabilities (Create, Read, Update, Delete) with field and row limits.
        </Typography>
        <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" mb={3}>
          {customRoles.map((r) => (
            <Chip key={r} label={r} size="small" color="primary" variant="outlined" sx={{ fontWeight: 700 }} />
          ))}
          <TextField
            size="small"
            placeholder="Add role by name..."
            value={newRoleName}
            onChange={(e) => setNewRoleName(e.target.value)}
            sx={{ width: 180 }}
          />
          <Button
            size="small"
            variant="outlined"
            onClick={() => {
              const trimmed = newRoleName.trim();
              if (trimmed && !customRoles.includes(trimmed)) {
                setCustomRoles((prev) => [...prev, trimmed]);
                setNewRoleName('');
              }
            }}
          >
            Add Role
          </Button>
        </Stack>

        {blueprintModules.length === 0 ? (
          <Box sx={{ textAlign: 'center', py: 10, opacity: 0.5 }}>
            <SecurityIcon sx={{ fontSize: 40, mb: 1 }} />
            <Typography>No entities yet. Add modules in the Blueprint Builder first.</Typography>
          </Box>
        ) : (
          blueprintModules.map((mod) => {
            const modEnts = moduleEntities[mod.id] || [];
            if (!modEnts.length) return null;
            return (
              <Accordion
                key={mod.id}
                defaultExpanded
                variant="outlined"
                sx={{ mb: 1.5, borderRadius: '12px !important', overflow: 'hidden', '&:before': { display: 'none' } }}
              >
                <AccordionSummary expandIcon={<ExpandMoreIcon />} sx={{ bgcolor: alpha(theme.palette.primary.main, 0.04) }}>
                  <Stack direction="row" alignItems="center" spacing={1.5}>
                    <HexagonOutlinedIcon sx={{ fontSize: 16, color: 'primary.main' }} />
                    <Typography variant="subtitle2" fontWeight={800}>{mod.label}</Typography>
                    {mod.category && (
                      <Chip label={mod.category} size="small" variant="outlined" sx={{ fontSize: '0.6rem', height: 16 }} />
                    )}
                    <Typography variant="caption" color="text.secondary">{modEnts.length} {modEnts.length === 1 ? 'entity' : 'entities'}</Typography>
                  </Stack>
                </AccordionSummary>
                <AccordionDetails sx={{ p: 0 }}>
                  <TableContainer>
                    <Table>
                      <TableHead sx={{ bgcolor: alpha(theme.palette.action.hover, 0.05) }}>
                        <TableRow>
                          <TableCell width="25%">ENTITY</TableCell>
                          <TableCell width="20%">CREATE</TableCell>
                          <TableCell width="20%">READ</TableCell>
                          <TableCell width="20%">UPDATE</TableCell>
                          <TableCell width="15%">DELETE</TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {modEnts.map((ent) => (
                          <TableRow key={ent.id}>
                            <TableCell sx={{ fontWeight: 700 }}>{ent.name}</TableCell>
                            {['Create', 'Read', 'Update', 'Delete'].map((action, i) => {
                              const permKey = `cerulea.step2.permissions`;
                              const currentVal =
                                (ent as unknown as { permissions?: Record<string, string> }).permissions?.[action.toLowerCase()] ??
                                (i === 1 ? 'public' : 'owner');
                              return (
                                <TableCell key={action}>
                                  <Select
                                    size="small"
                                    fullWidth
                                    value={currentVal}
                                    onChange={(e) => {
                                      const nextRole = String(e.target.value);
                                      setModuleEntities((prev) => {
                                        const nextMap: Record<string, Entity[]> = {};
                                        for (const [modId, list] of Object.entries(prev)) {
                                          nextMap[modId] = list.map((item) =>
                                            item.id === ent.id
                                              ? ({
                                                  ...item,
                                                  permissions: {
                                                    ...((item as unknown as { permissions?: Record<string, string> }).permissions ?? {}),
                                                    [action.toLowerCase()]: nextRole,
                                                  },
                                                } as typeof item)
                                              : item
                                          );
                                        }
                                        return nextMap;
                                      });
                                      const nextPerms = {
                                        ...(ctxStep2Data?.permissions || {}),
                                        [ent.id]: { ...((ctxStep2Data?.permissions || {})[ent.id] || {}), [action.toLowerCase()]: nextRole },
                                      };
                                      setStudioState({ step2Data: { ...ctxStep2Data, permissions: nextPerms } });
                                      void saveDraftToApi(2, { step2Data: { ...ctxStep2Data, permissions: nextPerms } });
                                    }}
                                    MenuProps={OPAQUE_MENU_PROPS as any}
                                    sx={{ borderRadius: 2 }}
                                  >
                                    {customRoles.map((rName) => (
                                      <MenuItem key={rName} value={rName}>{rName}</MenuItem>
                                    ))}
                                  </Select>
                                </TableCell>
                              );
                            })}
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </TableContainer>
                </AccordionDetails>
              </Accordion>
            );
          })
        )}
      </Box>
    </Box>
  );

  /* ---------------------------------------------------------------- */
  /* Render: BEHAVIOR / LOGIC                                        */
  /* ---------------------------------------------------------------- */

  // Pre-seeded trigger templates per module type
  const TRIGGER_SEEDS: Record<string, Array<{ event: string; action: string; description: string; color: string }>> = {
    'user-auth': [
      { event: 'User.Created', action: 'Send Welcome Email', description: 'Fire when a new user account is created.', color: '#3b82f6' },
      { event: 'User.LoginFailed (3x)', action: 'Lock Account + Alert', description: 'Prevent brute-force by locking after 3 failed attempts.', color: '#ef4444' },
    ],
    'token-erc20': [
      { event: 'Transfer.Completed', action: 'Update Balance Cache', description: 'Keep off-chain balance cache in sync after every transfer.', color: '#8b5cf6' },
      { event: 'Token.Minted', action: 'Emit Notification', description: 'Notify the recipient wallet when tokens are minted to them.', color: '#10b981' },
    ],
    'governance': [
      { event: 'Proposal.Created', action: 'Notify Voters', description: 'Alert all eligible voters when a new proposal is submitted.', color: '#f59e0b' },
      { event: 'Vote.Deadline.Reached', action: 'Finalize Proposal', description: 'Auto-execute the winning outcome when voting ends.', color: '#06b6d4' },
    ],
    '_default': [
      { event: 'Record.Created', action: 'Index for Search', description: 'Update the search index when a new record is added.', color: '#3b82f6' },
      { event: 'Record.Updated', action: 'Write Audit Log', description: 'Track all changes in the audit log for compliance.', color: '#10b981' },
    ],
  };

  const [triggerModeMap, setTriggerModeMap] = useState<Record<string, 'cards' | 'visual' | 'code'>>({});
  const getTriggerMode = (modId: string) => triggerModeMap[modId] || 'cards';
  const setTriggerMode = (modId: string, mode: 'cards' | 'visual' | 'code') =>
    setTriggerModeMap((prev) => ({ ...prev, [modId]: mode }));

  const renderBehavior = () => (
    <Box sx={{ height: '100%', display: 'flex', flexDirection: 'column', overflowY: 'auto' }}>
      {/* Header */}
      <Box sx={{
        px: 4, py: 2.5, borderBottom: `1px solid ${theme.palette.divider}`,
        bgcolor: 'background.paper', flexShrink: 0,
      }}>
        <Stack direction="row" alignItems="flex-start" justifyContent="space-between">
          <Box>
            <Stack direction="row" alignItems="center" spacing={1} mb={0.5}>
              <BoltIcon sx={{ color: 'warning.main', fontSize: 20 }} />
              <Typography variant="h6" fontWeight={800}>Logic &amp; Triggers</Typography>
            </Stack>
            <Typography variant="body2" color="text.secondary">
              Define what happens automatically when events occur in your app. Each trigger connects an event (e.g., "User created") to one or more actions (e.g., "Send email"). Pre-filled triggers are recommended best-practices for your modules.
            </Typography>
          </Box>
          <Tooltip
            title="Triggers fire automatically when entity events occur. Example: when a Payment is Created, run SendEmail and MintNFT. No backend code needed."
            placement="left" arrow
            componentsProps={{ tooltip: { sx: { bgcolor: 'background.paper', color: 'text.primary', border: '1px solid', borderColor: 'divider', boxShadow: '0 8px 32px rgba(0,0,0,0.25)', borderRadius: 2, p: 1.5, maxWidth: 300, fontSize: '0.8rem' } } }}
          >
            <Chip
              label="How triggers work"
              size="small" variant="outlined"
              icon={<AutoFixHighIcon sx={{ fontSize: '0.9rem !important' }} />}
              sx={{ fontWeight: 600, fontSize: '0.72rem', cursor: 'help', flexShrink: 0, mt: 0.5 }}
            />
          </Tooltip>
        </Stack>
      </Box>

      {/* Per-module trigger cards */}
      <Box sx={{ flex: 1, p: 3, overflowY: 'auto' }}>
        {compiledBlueprintActions.length > 0 && (
          <Paper variant="outlined" sx={{ p: 2, mb: 3, borderRadius: 2.5 }}>
            <Typography variant="subtitle2" fontWeight={800} sx={{ mb: 1 }}>
              Blueprint Actions — Derived Access Manifests (Read-Only)
            </Typography>
            <Stack spacing={1}>
              {compiledBlueprintActions.map((entry) => (
                <Paper key={entry.action} variant="outlined" sx={{ p: 1.5, borderRadius: 2 }}>
                  <Stack direction="row" alignItems="center" justifyContent="space-between" flexWrap="wrap" gap={1}>
                    <Stack direction="row" alignItems="center" flexWrap="wrap" gap={0.75}>
                      <Typography variant="body2" fontWeight={700} sx={{ fontFamily: 'monospace' }}>
                        {entry.action}
                      </Typography>
                      {entry.reads.length === 0 && entry.writes.length === 0 && (
                        <Chip label="NO STATE ACCESS" size="small" variant="outlined" sx={{ height: 20, fontSize: '0.68rem', fontFamily: 'monospace' }} />
                      )}
                      {entry.reads.map((r) => (
                        <Chip key={`bp-r-${r}`} label={`READ: ${r}`} size="small" variant="outlined" color="info" clickable={false} sx={{ height: 20, fontSize: '0.68rem', fontFamily: 'monospace' }} />
                      ))}
                      {entry.writes.map((w) => (
                        <Chip key={`bp-w-${w}`} label={`WRITE: ${w}`} size="small" variant="outlined" color="warning" clickable={false} sx={{ height: 20, fontSize: '0.68rem', fontFamily: 'monospace' }} />
                      ))}
                      {(amfFaults[entry.action] || []).map((f, fIdx) => (
                        <Chip key={`bp-f-${fIdx}`} label={`FAULT: ${f}`} size="small" color="error" clickable={false} sx={{ height: 20, fontSize: '0.68rem' }} />
                      ))}
                    </Stack>
                    <Chip label={`CLASS: ${entry.txClass.toUpperCase()}`} size="small" variant="outlined" clickable={false} sx={{ height: 20, fontSize: '0.68rem', fontFamily: 'monospace' }} />
                  </Stack>
                </Paper>
              ))}
            </Stack>
          </Paper>
        )}
        {blueprintModules.length === 0 ? (
          <Box sx={{ textAlign: 'center', py: 12, opacity: 0.5 }}>
            <BoltIcon sx={{ fontSize: 48, mb: 1 }} />
            <Typography>No modules yet. Add modules in the Blueprint Builder first.</Typography>
          </Box>
        ) : (
          <Stack spacing={2.5}>
            {blueprintModules.map((mod) => {
              const mode = getTriggerMode(mod.id);
              const seeds = TRIGGER_SEEDS[mod.id] || TRIGGER_SEEDS['_default'];
              return (
                <Paper
                  key={mod.id}
                  variant="outlined"
                  sx={{ borderRadius: 3, overflow: 'hidden' }}
                >
                  {/* Module header */}
                  <Box sx={{
                    px: 3, py: 2, borderBottom: `1px solid ${theme.palette.divider}`,
                    bgcolor: alpha(theme.palette.primary.main, 0.03),
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  }}>
                    <Stack direction="row" alignItems="center" spacing={1.5}>
                      <HexagonOutlinedIcon sx={{ fontSize: 16, color: 'primary.main' }} />
                      <Typography variant="subtitle2" fontWeight={800}>{mod.label}</Typography>
                      {mod.category && (
                        <Chip label={mod.category} size="small" variant="outlined" sx={{ fontSize: '0.6rem', height: 16 }} />
                      )}
                    </Stack>
                    <Stack direction="row" spacing={0.75}>
                      {(['cards', 'visual'] as const).map((m) => (
                        <Paper
                          key={m}
                          variant="outlined"
                          onClick={() => setTriggerMode(mod.id, m)}
                          sx={{
                            px: 1.5, py: 0.5, borderRadius: 999, cursor: 'pointer',
                            fontWeight: 700, fontSize: '0.7rem',
                            bgcolor: mode === m ? 'primary.main' : 'background.paper',
                            color: mode === m ? 'white' : 'text.secondary',
                            borderColor: mode === m ? 'primary.main' : 'divider',
                            display: 'flex', alignItems: 'center', gap: 0.5,
                          }}
                          elevation={0}
                        >
                          {m === 'cards' && <BoltIcon sx={{ fontSize: 12 }} />}
                          {m === 'visual' && <AccountTreeIcon sx={{ fontSize: 12 }} />}
                          {m === 'cards' ? 'Rules' : 'Visual'}
                        </Paper>
                      ))}
                    </Stack>
                  </Box>

                  {/* Content area */}
                  <Box sx={{ p: mode === 'cards' ? 2.5 : 0 }}>
                    {mode === 'cards' && (
                      <Stack spacing={1.5}>
                        <Typography variant="caption" color="text.secondary" fontWeight={700} sx={{ letterSpacing: 0.5 }}>
                          RECOMMENDED TRIGGERS FOR {mod.label.toUpperCase()}
                        </Typography>
                        <Stack spacing={1}>
                          {seeds.map((t, i) => (
                            <Paper
                              key={i}
                              variant="outlined"
                              sx={{
                                p: 2, borderRadius: 2,
                                borderColor: alpha(t.color, 0.3),
                                bgcolor: alpha(t.color, 0.03),
                              }}
                            >
                              <Stack direction="row" alignItems="flex-start" spacing={2}>
                                {/* Event */}
                                <Box sx={{ flex: 1 }}>
                                  <Typography variant="caption" fontWeight={800} color="text.secondary" sx={{ letterSpacing: 0.5 }}>WHEN</Typography>
                                  <Paper
                                    variant="outlined"
                                    sx={{
                                      mt: 0.5, px: 1.5, py: 0.75, borderRadius: 1.5,
                                      display: 'inline-flex', alignItems: 'center', gap: 0.75,
                                      bgcolor: alpha(t.color, 0.08), borderColor: alpha(t.color, 0.4),
                                    }}
                                    elevation={0}
                                  >
                                    <BoltIcon sx={{ fontSize: 13, color: t.color }} />
                                    <Typography variant="body2" fontWeight={700} sx={{ color: t.color, fontFamily: 'monospace', fontSize: '0.78rem' }}>
                                      {t.event}
                                    </Typography>
                                  </Paper>
                                </Box>

                                {/* Arrow */}
                                <Box sx={{ mt: 2.5, color: 'text.disabled', fontWeight: 900, fontSize: '1.2rem', flexShrink: 0 }}>→</Box>

                                {/* Action */}
                                <Box sx={{ flex: 1 }}>
                                  <Typography variant="caption" fontWeight={800} color="text.secondary" sx={{ letterSpacing: 0.5 }}>THEN</Typography>
                                  <Paper
                                    variant="outlined"
                                    sx={{
                                      mt: 0.5, px: 1.5, py: 0.75, borderRadius: 1.5,
                                      display: 'inline-flex', alignItems: 'center', gap: 0.75,
                                      bgcolor: alpha(theme.palette.success.main, 0.08), borderColor: alpha(theme.palette.success.main, 0.3),
                                    }}
                                    elevation={0}
                                  >
                                    <AutoFixHighIcon sx={{ fontSize: 13, color: 'success.main' }} />
                                    <Typography variant="body2" fontWeight={700} sx={{ color: 'success.main', fontFamily: 'monospace', fontSize: '0.78rem' }}>
                                      {t.action}
                                    </Typography>
                                  </Paper>
                                </Box>

                                {/* Description */}
                                <Box sx={{ flex: 1.5 }}>
                                  <Typography variant="caption" fontWeight={800} color="text.secondary" sx={{ letterSpacing: 0.5 }}>WHY</Typography>
                                  <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, lineHeight: 1.4 }}>{t.description}</Typography>
                                </Box>
                              </Stack>
                              {/* Access Manifest (AMF-007): Read-only derived chips from canonical compiler */}
                              {(() => {
                                const mKey = `${mod.id}:${t.action}`;
                                const manifest = accessManifests[t.action] || accessManifests[mKey] || {
                                  reads: [],
                                  writes: [],
                                  txClass: 'routine' as const,
                                };
                                const faults = amfFaults[t.action] || amfFaults[mKey] || [];
                                return (
                                  <Stack direction="row" alignItems="center" justifyContent="space-between" flexWrap="wrap" gap={1} sx={{ mt: 1.5, pt: 1.25, borderTop: '1px dashed', borderColor: 'divider' }}>
                                    <Stack direction="row" alignItems="center" flexWrap="wrap" gap={0.75}>
                                      <Typography variant="caption" fontWeight={800} color="text.secondary">ACCESS MANIFEST (READ-ONLY):</Typography>
                                      {manifest.reads.length === 0 && manifest.writes.length === 0 && (
                                        <Chip label="NO STATE ACCESS" size="small" variant="outlined" sx={{ height: 20, fontSize: '0.68rem', fontFamily: 'monospace' }} />
                                      )}
                                      {manifest.reads.map((r) => (
                                        <Chip key={`r-${r}`} label={`READ: ${r}`} size="small" variant="outlined" color="info" clickable={false} sx={{ height: 20, fontSize: '0.68rem', fontFamily: 'monospace' }} />
                                      ))}
                                      {manifest.writes.map((w) => (
                                        <Chip key={`w-${w}`} label={`WRITE: ${w}`} size="small" variant="outlined" color="warning" clickable={false} sx={{ height: 20, fontSize: '0.68rem', fontFamily: 'monospace' }} />
                                      ))}
                                      {faults.map((f, fIdx) => (
                                        <Chip key={`f-${fIdx}`} label={`FAULT: ${f}`} size="small" color="error" clickable={false} sx={{ height: 20, fontSize: '0.68rem' }} />
                                      ))}
                                    </Stack>
                                    <Chip
                                      label={
                                        manifest.txClass === 'constitutional'
                                          ? 'CLASS: CONSTITUTIONAL (90%)'
                                          : manifest.txClass === 'structural'
                                          ? 'CLASS: STRUCTURAL (80%)'
                                          : manifest.txClass === 'financial'
                                          ? 'CLASS: FINANCIAL (67%)'
                                          : 'CLASS: ROUTINE (51%)'
                                      }
                                      size="small"
                                      variant="outlined"
                                      color="primary"
                                      clickable={false}
                                      sx={{ height: 22, fontSize: '0.68rem', fontFamily: 'monospace', fontWeight: 700 }}
                                    />
                                  </Stack>
                                );
                              })()}
                            </Paper>
                          ))}
                        </Stack>
                        <Button
                          startIcon={<AddIcon />}
                          variant="outlined"
                          size="small"
                          onClick={() => {
                            setRuleForm({ modId: mod.id, when: '', then: '', why: '', kind: 'invariant', collection: moduleEntities[mod.id]?.[0]?.name ?? '', formal: '', inputs: '[]' });
                            setRuleError(null);
                            setRuleDialogOpen(true);
                          }}
                          sx={{ borderRadius: 2, alignSelf: 'flex-start', mt: 0.5, fontWeight: 700 }}
                        >
                          Add Custom Rule (When, Then, Why)
                        </Button>
                        {customRules.filter((r) => r.modId === mod.id).map((r) => (
                          <Paper key={r.id} variant="outlined" sx={{ p: 1.5, borderRadius: 2 }}>
                            <Typography variant="caption" fontWeight={700} display="block">Rule ID: {r.id} · {r.kind}</Typography>
                            <Typography variant="caption" fontWeight={700} display="block">WHEN: {r.when}</Typography>
                            <Typography variant="caption" color="success.main" fontWeight={700} display="block">THEN: {r.then}</Typography>
                            <Typography variant="caption" color="text.secondary" display="block">WHY: {r.why}</Typography>
                            <Button size="small" color="error" onClick={() => setCustomRules((previous) => previous.filter((entry) => entry.id !== r.id))}>Remove rule</Button>
                          </Paper>
                        ))}
                      </Stack>
                    )}
                    {mode === 'visual' && (
                      <Box sx={{ height: 420 }}>
                        <LogicCanvas
                          initialNodes={logicGraph.nodes}
                          initialEdges={logicGraph.edges}
                          onChange={setLogicGraph}
                        />
                      </Box>
                    )}
                  </Box>
                </Paper>
              );
            })}
          </Stack>
        )}
      </Box>
    </Box>
  );

  /* ---------------------------------------------------------------- */
  /* Render: EXPOSURE                                                 */
  /* ---------------------------------------------------------------- */
  const renderExposure = () => (
    <Box sx={{ p: 4, height: '100%', overflowY: 'auto', display: 'flex', justifyContent: 'center' }}>
      <Box sx={{ width: '100%', maxWidth: 1000 }}>
        <Typography variant="h5" fontWeight={800}>API &amp; Visibility</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 3, mt: 0.5 }}>
          Choose the privacy class (Open, Hash only, Encrypted payload, or External payload) and generated surface endpoint visibility for each collection.
        </Typography>

        {blueprintModules.length === 0 ? (
          <Box sx={{ textAlign: 'center', py: 10, opacity: 0.5 }}>
            <PublicIcon sx={{ fontSize: 40, mb: 1 }} />
            <Typography>No entities yet. Add modules in the Blueprint Builder first.</Typography>
          </Box>
        ) : (
          blueprintModules.map((mod) => {
            const modEnts = moduleEntities[mod.id] || [];
            if (!modEnts.length) return null;
            return (
              <Accordion
                key={mod.id}
                defaultExpanded
                variant="outlined"
                sx={{ mb: 1.5, borderRadius: '12px !important', overflow: 'hidden', '&:before': { display: 'none' } }}
              >
                <AccordionSummary expandIcon={<ExpandMoreIcon />} sx={{ bgcolor: alpha(theme.palette.primary.main, 0.04) }}>
                  <Stack direction="row" alignItems="center" spacing={1.5}>
                    <HexagonOutlinedIcon sx={{ fontSize: 16, color: 'primary.main' }} />
                    <Typography variant="subtitle2" fontWeight={800}>{mod.label}</Typography>
                    {mod.category && (
                      <Chip label={mod.category} size="small" variant="outlined" sx={{ fontSize: '0.6rem', height: 16 }} />
                    )}
                    <Typography variant="caption" color="text.secondary">{modEnts.length} {modEnts.length === 1 ? 'entity' : 'entities'}</Typography>
                  </Stack>
                </AccordionSummary>
                <AccordionDetails sx={{ p: 0 }}>
                  <TableContainer>
                    <Table>
                      <TableHead sx={{ bgcolor: alpha(theme.palette.action.hover, 0.05) }}>
                        <TableRow>
                          <TableCell width="30%">ENTITY</TableCell>
                          <TableCell width="20%" align="center">
                            PRIVACY CLASS
                            <Tooltip title="Open, Hash only, Encrypted payload, or External payload." arrow>
                              <InfoOutlinedIcon sx={{ fontSize: 11, color: 'text.secondary', ml: 0.5, cursor: 'help', verticalAlign: 'middle' }} />
                            </Tooltip>
                          </TableCell>
                          <TableCell width="20%" align="center">
                            API PUBLIC
                            <Tooltip title="Cerulea auto-generates REST and GraphQL endpoints for this entity. Turn off to keep the entity internal-only." arrow>
                              <InfoOutlinedIcon sx={{ fontSize: 11, color: 'text.secondary', ml: 0.5, cursor: 'help', verticalAlign: 'middle' }} />
                            </Tooltip>
                          </TableCell>
                          <TableCell width="30%" align="center">
                            ENCRYPTION
                            <Tooltip title="At-rest encryption: sensitive field values are encrypted in the database. Transparent to your app, adds a layer of security." arrow>
                              <InfoOutlinedIcon sx={{ fontSize: 11, color: 'text.secondary', ml: 0.5, cursor: 'help', verticalAlign: 'middle' }} />
                            </Tooltip>
                          </TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {modEnts.map((ent) => {
                          const pClass: PrivacyClass = ent.privacyClass || 'open';
                          return (
                            <TableRow key={ent.id}>
                              <TableCell sx={{ fontWeight: 700 }}>
                                {ent.name}
                                <Typography variant="caption" color="text.secondary" display="block">
                                  {PRIVACY_CLASS_INFO[pClass].description}
                                </Typography>
                                <FormControlLabel
                                  control={<Switch size="small" checked={ent.personalData === true} onChange={(event) => updateEntity(mod.id, ent.id, { personalData: event.target.checked })} />}
                                  label="Personal data"
                                />
                                {ent.personalData && (
                                  <Stack spacing={1} sx={{ mt: 1, minWidth: 220 }}>
                                    <TextField size="small" label="Processing purpose" value={ent.purpose ?? ''} onChange={(event) => updateEntity(mod.id, ent.id, { purpose: event.target.value })} />
                                    <TextField size="small" type="number" label="Retention days" value={ent.retentionDays ?? ''} onChange={(event) => updateEntity(mod.id, ent.id, { retentionDays: Number(event.target.value) })} />
                                    <TextField size="small" label="Consent rule ID" value={ent.consentTracking ?? ''} onChange={(event) => updateEntity(mod.id, ent.id, { lawfulBasis: 'consent', consentTracking: event.target.value })} />
                                    <TextField size="small" label="Erasure rule" value={ent.erasureRule ?? ''} onChange={(event) => updateEntity(mod.id, ent.id, { erasureRule: event.target.value })} />
                                  </Stack>
                                )}
                                {pClass === 'encrypted_payload' && <TextField size="small" label="Key holder roles (comma separated)" value={(ent.keyHolders ?? []).join(', ')} onChange={(event) => updateEntity(mod.id, ent.id, { keyHolders: event.target.value.split(',').map((value) => value.trim()).filter(Boolean) })} />}
                                {pClass === 'external_payload' && <Stack spacing={1}><TextField size="small" label="Commitment field" value={ent.commitmentField ?? ''} onChange={(event) => updateEntity(mod.id, ent.id, { commitmentField: event.target.value })} /><TextField size="small" label="Locator field" value={ent.locatorField ?? ''} onChange={(event) => updateEntity(mod.id, ent.id, { locatorField: event.target.value })} /></Stack>}
                              </TableCell>
                              <TableCell align="center">
                                <Select
                                  size="small"
                                  value={pClass}
                                  onChange={(e) => updateEntity(mod.id, ent.id, { privacyClass: e.target.value as PrivacyClass })}
                                  sx={{ fontSize: '0.75rem', minWidth: 150 }}
                                >
                                  <MenuItem value="open">Open</MenuItem>
                                  <MenuItem value="hash_only">Hash only</MenuItem>
                                  <MenuItem value="encrypted_payload">Encrypted payload</MenuItem>
                                  <MenuItem value="external_payload">External payload</MenuItem>
                                </Select>
                              </TableCell>
                              <TableCell align="center"><Switch size="small" defaultChecked /></TableCell>
                              <TableCell align="center"><Chip label={PRIVACY_CLASS_INFO[pClass].label} size="small" variant="outlined" /></TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </TableContainer>
                </AccordionDetails>
              </Accordion>
            );
          })
        )}
      </Box>
    </Box>
  );

  /* ---------------------------------------------------------------- */
  /* Main render                                                      */
  /* ---------------------------------------------------------------- */
  return (
    <Box sx={{ width: '100%', flex: 1, bgcolor: 'var(--c-surface)', display: 'flex', flexDirection: 'column', borderRadius: '12px', border: '1px solid var(--c-outline-variant)', overflow: 'hidden' }}>

      {/* Screen 10/11/12: Step 3 Horizontal Tabs Header */}
      <Box
        sx={{
          bgcolor: 'var(--c-surface-lowest)',
          borderBottom: '1px solid var(--c-outline-variant)',
          px: { xs: 2, md: 3 },
          pt: 2,
          display: 'flex',
          flexDirection: 'column',
          gap: 1.5,
        }}
      >
        <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1}>
          <Box>
            <Typography variant="h5" sx={{ fontFamily: '"Red Hat Text", sans-serif', fontWeight: 700 }}>
              Step 3: Data Schema
            </Typography>
            <Typography variant="caption" sx={{ color: 'var(--c-on-surface-variant)' }}>
              {allEntities.length} entities across {blueprintModules.length} modules · Define records, roles, API exposure, logic, and workflows.
            </Typography>
          </Box>
          {phase === 'data' && (
            <Button
              size="small"
              variant="contained"
              startIcon={<AddIcon />}
              onClick={() => setAddEntityOpen(true)}
              sx={{ borderRadius: '8px', fontWeight: 600 }}
            >
              New Custom Entity
            </Button>
          )}
        </Stack>

        <Stack direction="row" spacing={3} flexWrap="wrap" sx={{ borderTop: '1px solid var(--c-outline-variant)', pt: 1 }}>
          {[
            { key: 'data' as const, label: 'Data Model' },
            { key: 'governance' as const, label: 'Access & Roles' },
            { key: 'behavior' as const, label: 'Logic' },
            { key: 'exposure' as const, label: 'API Schema' },
            { key: 'workflows' as const, label: 'Workflows' },
          ].map((t) => {
            const active = phase === t.key;
            return (
              <Box
                key={t.key}
                component="button"
                type="button"
                onClick={() => setPhase(t.key)}
                sx={{
                  background: 'none',
                  border: 'none',
                  borderBottom: active ? '2px solid var(--c-primary)' : '2px solid transparent',
                  pb: 1,
                  px: 0.5,
                  cursor: 'pointer',
                  fontFamily: '"Instrument Sans", sans-serif',
                  fontSize: '0.8125rem',
                  fontWeight: 600,
                  color: active ? 'var(--c-primary)' : 'var(--c-on-surface-variant)',
                  '&:hover': { color: 'var(--c-on-surface)' },
                }}
              >
                {t.label}
              </Box>
            );
          })}
        </Stack>
      </Box>

      {/* MAIN WORKSPACE */}
      <Box sx={{ flex: 1, display: 'flex', overflow: 'hidden', minHeight: 540 }}>
        <Box sx={{ flex: 1, overflow: 'auto', p: phase === 'data' ? 0 : { xs: 2, md: 3 } }}>
          <Fade in={phase === 'data'} mountOnEnter unmountOnExit><Box height="100%">{renderDataLayer()}</Box></Fade>
          <Fade in={phase === 'governance'} mountOnEnter unmountOnExit><Box height="100%">{renderGovernance()}</Box></Fade>
          <Fade in={phase === 'behavior'} mountOnEnter unmountOnExit><Box height="100%">{renderBehavior()}</Box></Fade>
          <Fade in={phase === 'exposure'} mountOnEnter unmountOnExit><Box height="100%">{renderExposure()}</Box></Fade>
          <Fade in={phase === 'workflows'} mountOnEnter unmountOnExit>
            <Box height="100%">
              <WorkflowCanvas workflows={workflows} onChange={setWorkflows} />
            </Box>
          </Fade>
        </Box>
      </Box>

      {/* DOCKED ACTION FOOTER */}
      <Box
        sx={{
          bgcolor: 'var(--c-surface-lowest)',
          borderTop: '1px solid var(--c-outline-variant)',
          px: { xs: 2, md: 3 },
          py: 1.5,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 2,
        }}
      >
        <Stack direction="row" spacing={1} alignItems="center">
          <Button
            size="small"
            variant="outlined"
            startIcon={<ArrowBackIcon />}
            onClick={goPrev || (() => router.back())}
            sx={{ borderRadius: '8px', fontWeight: 600 }}
          >
            Back
          </Button>
          <Tooltip title="Help & Guide">
            <IconButton size="small" color="primary" onClick={() => setIsHelpOpen(true)}>
              <QuestionMarkIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        </Stack>
        <Button
          variant="contained"
          onClick={handleSave}
          endIcon={<ArrowForwardIcon />}
          sx={{ borderRadius: '8px', px: 3, fontWeight: 600 }}
        >
          Save &amp; Next
        </Button>
      </Box>

      {/* ADD MORE ENTITIES DIALOG */}
      <Dialog
        open={addEntityOpen}
        onClose={() => { setAddEntityOpen(false); setEntitySearch(''); }}
        maxWidth="md"
        fullWidth
        PaperProps={{ sx: { borderRadius: 3, height: '75vh' } }}
      >
        <DialogTitle sx={{ pb: 1, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <Box>
            <Typography variant="h6" fontWeight={800}>Add More Entities</Typography>
            <Typography variant="caption" color="text.secondary">
              Browse entities from all modules. Selected entities will be added to{' '}
              <strong>{blueprintModules.find((m) => m.id === selectedModuleId)?.label || 'the current module'}</strong>.
            </Typography>
          </Box>
          <IconButton onClick={() => { setAddEntityOpen(false); setEntitySearch(''); }}>
            <CloseIcon />
          </IconButton>
        </DialogTitle>
        <DialogContent dividers sx={{ display: 'flex', flexDirection: 'column', gap: 2, p: 2 }}>
          <TextField
            placeholder="Search entities by name or module..."
            size="small"
            value={entitySearch}
            onChange={(e) => setEntitySearch(e.target.value)}
            InputProps={{
              startAdornment: <InputAdornment position="start"><SearchIcon sx={{ fontSize: 16 }} /></InputAdornment>,
            }}
            autoFocus
          />
          <Box sx={{ flex: 1, overflowY: 'auto' }}>
            {Object.keys(catalogGroups).length === 0 ? (
              <Box sx={{ textAlign: 'center', py: 4 }}>
                <Typography color="text.secondary">
                  {entitySearch ? 'No matching entities found.' : 'All available entities are already added.'}
                </Typography>
              </Box>
            ) : (
              Object.entries(catalogGroups).map(([groupLabel, entries]) => (
                <Accordion key={groupLabel} defaultExpanded={Object.keys(catalogGroups).length <= 3} disableGutters elevation={0} sx={{ border: `1px solid ${theme.palette.divider}`, borderRadius: '8px !important', mb: 1, '&:before': { display: 'none' } }}>
                  <AccordionSummary expandIcon={<ExpandMoreIcon />} sx={{ minHeight: 44, py: 0 }}>
                    <Typography variant="subtitle2" fontWeight={700}>{groupLabel}</Typography>
                    <Chip label={entries.length} size="small" sx={{ ml: 1, height: 18, fontSize: '0.65rem' }} />
                  </AccordionSummary>
                  <AccordionDetails sx={{ pt: 0, pb: 1 }}>
                    <Stack direction="row" flexWrap="wrap" gap={1}>
                      {entries.map((e) => (
                        <Chip
                          key={`${e.moduleId}-${e.entity.name}`}
                          label={e.entity.name}
                          onClick={() => addEntityFromCatalog(e.entity)}
                          variant="outlined"
                          clickable
                          icon={<AddIcon sx={{ fontSize: '0.9rem !important' }} />}
                          sx={{ fontWeight: 600 }}
                        />
                      ))}
                    </Stack>
                  </AccordionDetails>
                </Accordion>
              ))
            )}
          </Box>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => { setAddEntityOpen(false); setEntitySearch(''); }} sx={{ borderRadius: 999 }}>
            Close
          </Button>
        </DialogActions>
      </Dialog>

      {/* HELP DIALOG */}
      <Dialog open={isHelpOpen} onClose={() => setIsHelpOpen(false)} maxWidth="sm" fullWidth PaperProps={{ sx: { borderRadius: 4 } }}>
        <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', p: 3 }}>
          <Typography variant="h6" fontWeight={800}>
            {phase === 'data' && 'Entities Guide'}
            {phase === 'governance' && 'Access Control Guide'}
            {phase === 'behavior' && 'Logic & Triggers Guide'}
            {phase === 'exposure' && 'API & Visibility Guide'}
          </Typography>
          <IconButton onClick={() => setIsHelpOpen(false)}><CloseIcon /></IconButton>
        </DialogTitle>
        <DialogContent dividers sx={{ p: 4 }}>
          <Typography variant="body1" color="text.secondary" paragraph>
            {phase === 'data' && "Entities are your app's core objects. Each module from your Blueprint has 5+ pre-filled entities with all recommended fields. Click any entity to see and edit its fields. Use 'Add More Entities' to browse the full catalog."}
            {phase === 'governance' && "Set the rules for who can interact with your data. Access Control Rules (ACR) determine who can Create, Read, Update, or Delete records for each entity."}
            {phase === 'behavior' && "Design the logic of your application. Triggers allow you to automate workflows, like sending an email when a user signs up or minting an NFT when a payment is received."}
            {phase === 'exposure' && "Control the interface of your application. Toggle which APIs are generated (GraphQL/REST) and ensure sensitive data is encrypted."}
          </Typography>
          <Box bgcolor={alpha(theme.palette.info.main, 0.1)} p={2} borderRadius={2}>
            <Typography variant="subtitle2" fontWeight={700} gutterBottom>Pro Tip</Typography>
            <Typography variant="body2" fontSize={13}>
              {phase === 'data' && "Core entities (green badge) come from your module presets and are pre-configured. Custom entities (no badge) are entities you created manually."}
              {phase === 'governance' && "Start with 'Owner Only' for critical data to prevent unauthorized access."}
              {phase === 'behavior' && "Rules and visual flows edit the same typed Blueprint entries without any code editor."}
              {phase === 'exposure' && "Always encrypt PII (Personally Identifiable Information) before storing it."}
            </Typography>
          </Box>
        </DialogContent>
      </Dialog>

      {/* STU-059: Add Custom Entity Dialog (privacy class, retention, purpose) */}
      <Dialog open={customEntityDialogOpen} onClose={() => setCustomEntityDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Add Custom Collection</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <Select value={ruleForm.kind} onChange={(e) => setRuleForm((p) => ({ ...p, kind: e.target.value as 'invariant' | 'precondition' }))}>
              <MenuItem value="invariant">Collection invariant</MenuItem>
              <MenuItem value="precondition">Action precondition</MenuItem>
            </Select>
            {ruleForm.kind === 'invariant'
              ? <TextField label="Collection name" fullWidth value={ruleForm.collection} onChange={(e) => setRuleForm((p) => ({ ...p, collection: e.target.value }))} />
              : <TextField label="Typed inputs (JSON array)" fullWidth multiline minRows={2} value={ruleForm.inputs} onChange={(e) => setRuleForm((p) => ({ ...p, inputs: e.target.value }))} />}
            <TextField label="Formal predicate (one typed expression as JSON)" fullWidth multiline minRows={3} value={ruleForm.formal} onChange={(e) => setRuleForm((p) => ({ ...p, formal: e.target.value }))} />
            <TextField
              autoFocus
              label="Collection Name"
              fullWidth
              value={customEntityForm.name}
              onChange={(e) => setCustomEntityForm((p) => ({ ...p, name: e.target.value }))}
            />
            <Select
              fullWidth
              size="small"
              value={customEntityForm.privacyClass}
              onChange={(e) => setCustomEntityForm((p) => ({ ...p, privacyClass: e.target.value as PrivacyClass }))}
            >
              <MenuItem value="open">Open — {PRIVACY_CLASS_INFO.open.description}</MenuItem>
              <MenuItem value="hash_only">Hash only — {PRIVACY_CLASS_INFO.hash_only.description}</MenuItem>
              <MenuItem value="encrypted_payload">Encrypted payload — {PRIVACY_CLASS_INFO.encrypted_payload.description}</MenuItem>
              <MenuItem value="external_payload">External payload — {PRIVACY_CLASS_INFO.external_payload.description}</MenuItem>
            </Select>
            <TextField
              type="number"
              label="Retention Period (days)"
              fullWidth
              value={customEntityForm.retentionDays}
              onChange={(e) => setCustomEntityForm((p) => ({ ...p, retentionDays: Number(e.target.value) }))}
            />
            <TextField
              label="Purpose Declaration"
              fullWidth
              value={customEntityForm.purpose}
              onChange={(e) => setCustomEntityForm((p) => ({ ...p, purpose: e.target.value }))}
            />
            <FormControlLabel
              control={<Switch checked={customEntityForm.personalData} onChange={(e) => setCustomEntityForm((p) => ({ ...p, personalData: e.target.checked }))} />}
              label="Contains personal data"
            />
            {customEntityForm.personalData && (
              <>
                <TextField label="Consent rule ID" fullWidth value={customEntityForm.consentTracking} onChange={(e) => setCustomEntityForm((p) => ({ ...p, consentTracking: e.target.value }))} />
                <TextField label="Erasure rule" fullWidth value={customEntityForm.erasureRule} onChange={(e) => setCustomEntityForm((p) => ({ ...p, erasureRule: e.target.value }))} />
              </>
            )}
            {customEntityForm.privacyClass === 'encrypted_payload' && <TextField label="Key holder roles (comma separated)" fullWidth value={customEntityForm.keyHolders} onChange={(e) => setCustomEntityForm((p) => ({ ...p, keyHolders: e.target.value }))} />}
            {customEntityForm.privacyClass === 'external_payload' && <><TextField label="Commitment field" fullWidth value={customEntityForm.commitmentField} onChange={(e) => setCustomEntityForm((p) => ({ ...p, commitmentField: e.target.value }))} /><TextField label="Locator field" fullWidth value={customEntityForm.locatorField} onChange={(e) => setCustomEntityForm((p) => ({ ...p, locatorField: e.target.value }))} /></>}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCustomEntityDialogOpen(false)}>Cancel</Button>
          <Button variant="contained" disabled={!customEntityForm.name.trim() || (customEntityForm.personalData && (!customEntityForm.purpose.trim() || customEntityForm.retentionDays <= 0 || !customEntityForm.consentTracking.trim() || !customEntityForm.erasureRule.trim())) || (customEntityForm.privacyClass === 'encrypted_payload' && !customEntityForm.keyHolders.trim()) || (customEntityForm.privacyClass === 'external_payload' && (!customEntityForm.commitmentField.trim() || !customEntityForm.locatorField.trim()))} onClick={confirmCreateCustomEntity}>
            Create Collection
          </Button>
        </DialogActions>
      </Dialog>

      {/* STU-065: When, Then, Why Rule Dialog */}
      <Dialog open={ruleDialogOpen} onClose={() => setRuleDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Author Rule (When, Then, Why)</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField
              autoFocus
              label="WHEN (precondition or event)"
              fullWidth
              value={ruleForm.when}
              onChange={(e) => setRuleForm((p) => ({ ...p, when: e.target.value }))}
            />
            <TextField
              label="THEN (action or invariant)"
              fullWidth
              value={ruleForm.then}
              onChange={(e) => setRuleForm((p) => ({ ...p, then: e.target.value }))}
            />
            <TextField
              label="WHY (plain sentence returned on rule failure)"
              fullWidth
              value={ruleForm.why}
              onChange={(e) => setRuleForm((p) => ({ ...p, why: e.target.value }))}
            />
            {ruleError && <Typography color="error" variant="body2">{ruleError}</Typography>}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setRuleDialogOpen(false)}>Cancel</Button>
          <Button
            variant="contained"
            disabled={!ruleForm.when.trim() || !ruleForm.then.trim() || !ruleForm.why.trim() || !ruleForm.formal.trim() || (ruleForm.kind === 'invariant' && !ruleForm.collection.trim())}
            onClick={() => {
              let formal: Record<string, unknown>;
              let inputs: Array<{ name: string; kind: string }> = [];
              try {
                const parsed = JSON.parse(ruleForm.formal);
                if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || Object.keys(parsed).length !== 1) throw new Error('Formal predicate must contain exactly one typed expression.');
                formal = parsed;
                if (ruleForm.kind === 'precondition') {
                  const parsedInputs = JSON.parse(ruleForm.inputs);
                  if (!Array.isArray(parsedInputs) || !parsedInputs.every((input) => input && typeof input.name === 'string' && typeof input.kind === 'string')) throw new Error('Typed inputs must be an array of {name, kind} objects.');
                  inputs = parsedInputs;
                }
              } catch (error) {
                setRuleError(error instanceof Error ? error.message : 'Invalid rule JSON.');
                return;
              }
              setCustomRules((prev) => [
                ...prev,
                { id: `rule_${uid()}`, modId: ruleForm.modId, when: ruleForm.when.trim(), then: ruleForm.then.trim(), why: ruleForm.why.trim(), kind: ruleForm.kind, collection: ruleForm.kind === 'invariant' ? ruleForm.collection.trim() : undefined, formal, inputs },
              ]);
              setRuleDialogOpen(false);
            }}
          >
            Save Rule
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
