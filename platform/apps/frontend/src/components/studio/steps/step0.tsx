'use client';

import * as React from 'react';
import StepGuidance from '@/components/studio/StepGuidance';
import { useStudio } from '@/context/StudioContext';
import { useSession } from 'next-auth/react';
import AuthModal from '@/components/auth/AuthModal';
import {
  Box, Grid, Typography, Stack, Paper, Button, Chip, TextField, Select, MenuItem,
  InputLabel, FormControl, IconButton, Tooltip, Divider,
  Dialog, DialogTitle, DialogContent, DialogActions, Tabs, Tab, Fade
} from '@mui/material';
import { useTheme, styled, alpha } from '@mui/material/styles';

// Icons
import AutoAwesomeMosaicIcon from '@mui/icons-material/AutoAwesomeMosaic';
import LanIcon from '@mui/icons-material/Lan';
import AccountBalanceIcon from '@mui/icons-material/AccountBalance';
import ArrowBackIcon from '@mui/icons-material/KeyboardArrowLeft';
import ArrowForwardIcon from '@mui/icons-material/KeyboardArrowRight';
import AddIcon from '@mui/icons-material/Add';
import SearchIcon from '@mui/icons-material/Search';
import DomainIcon from '@mui/icons-material/Domain';
import DnsIcon from '@mui/icons-material/Dns';
import BoltIcon from '@mui/icons-material/Bolt';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import RadioButtonUncheckedIcon from '@mui/icons-material/RadioButtonUnchecked';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import CompareArrowsIcon from '@mui/icons-material/CompareArrows';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import {
  Alert, Checkbox, FormControlLabel, Switch, Table, TableBody, TableCell, TableHead, TableRow
} from '@mui/material';

/* ---------- Types ---------- */
type Workspace = { id: string; name: string; slug: string; createdAt: string };
type ProjectType = 'dapp' | 'blockchain';

type Template = {
  id: string;
  projectType: ProjectType;
  division?: 'dapps' | 'enterprise' | 'govt' | 'shared';
  title: string;
  description: string;
  category: string;
  area?: string;
  network?: 'public' | 'private';
  difficulty?: 'Starter' | 'Standard' | 'Advanced';
  gated?: boolean;
  icon?: string;
  tags: string[];
  preinstalledModules: string[];
};

type AiProposal = {
  track: 'dapp' | 'blockchain';
  reason: string;
  suggestedTemplate: string;
  outcomes: string[];
};

type Step0Phase = 'choose-type' | 'dapps-visibility' | 'legacy-question' | 'gallery' | 'questions' | 'details';
type LegacyMode = 'none' | 'connect' | 'port';

/* ---------- Utils ---------- */
function slugify(raw: string) {
  return raw.toLowerCase().normalize('NFKD').replace(/[^\w\s-]+/g, '').trim().replace(/\s+/g, '-').replace(/-+/g, '-').slice(0, 60);
}

/* ---------- Styled Components ---------- */

// 1. The Floating Dock (Now behaves as a static footer item in flex)
const FloatingIsland = styled(Paper)(({ theme }) => ({
  background: 'var(--c-surface-lowest)',
  border: '1px solid var(--c-outline-variant)',
  boxShadow: '0 8px 24px -4px rgba(0, 29, 50, 0.12)',
  borderRadius: 9999,
  padding: '8px 24px',
  display: 'flex',
  alignItems: 'center',
  gap: 16,
  transition: 'all 150ms ease-out',
}));

// 2. Phase 1: Portal Card
const PortalCard = styled(Paper, { shouldForwardProp: (p) => p !== 'selected' })<{ selected?: boolean }>(({ theme, selected }) => ({
  height: 360,
  width: '100%',
  maxWidth: 420,
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  cursor: 'pointer',
  position: 'relative',
  borderRadius: 16,
  background: selected ? 'var(--c-surface-low)' : 'var(--c-surface-lowest)',
  border: `2px solid ${selected ? '#004AAD' : 'var(--c-outline-variant)'}`,
  boxShadow: selected
    ? '0 0 0 4px rgba(0, 74, 173, 0.14)'
    : '0 2px 6px rgba(0, 29, 50, 0.04)',
  transition: 'all 150ms ease-out',
  '&:hover': {
    transform: 'translateY(-4px)',
    boxShadow: '0 12px 24px -8px rgba(0, 29, 50, 0.12)',
    borderColor: '#004AAD',
  }
}));

// 3. Phase 2: Stack Row (Wide, Vertical List)
const StackRow = styled(Paper, { shouldForwardProp: (p) => p !== 'selected' })<{ selected?: boolean }>(({ theme, selected }) => ({
  position: 'relative',
  padding: '20px 24px',
  borderRadius: 12,
  cursor: 'pointer',
  background: selected ? 'var(--c-surface-low)' : 'var(--c-surface-lowest)',
  border: `1px solid ${selected ? '#004AAD' : 'var(--c-outline-variant)'}`,
  boxShadow: selected
    ? '0 0 0 2px #004AAD'
    : '0 1px 2px rgba(0, 29, 50, 0.04)',
  transition: 'all 120ms ease-out',
  display: 'flex',
  alignItems: 'center',
  gap: 24,
  '&:hover': {
    borderColor: '#004AAD',
    transform: 'translateX(4px)',
    boxShadow: '0 4px 12px rgba(0, 29, 50, 0.08)',
  }
}));

// 4. Phase 3: Split Surface Panel
const SplitGlassPanel = styled(Paper)(({ theme }) => ({
  background: 'var(--c-surface-lowest)',
  border: '1px solid var(--c-outline-variant)',
  boxShadow: '0 8px 24px -4px rgba(0, 29, 50, 0.1)',
  borderRadius: 16,
  overflow: 'hidden',
  display: 'flex',
  flexDirection: 'column',
  width: '100%',
  maxWidth: 1100,
  flex: 1,
  minHeight: 0,
  [theme.breakpoints.up('md')]: {
    flexDirection: 'row',
  },
  [theme.breakpoints.down('md')]: {
    height: 'auto',
    flex: 'none',
  }
}));

const ConfigSection = styled(Box)(({ theme }) => ({
  flex: 1,
  padding: 40,
  overflowY: 'auto',
  height: '100%',
  '&::-webkit-scrollbar': { width: '6px' },
  '&::-webkit-scrollbar-track': { background: 'transparent' },
  '&::-webkit-scrollbar-thumb': {
    backgroundColor: theme.palette.mode === 'light' ? 'rgba(0,0,0,0.1)' : 'rgba(255,255,255,0.1)',
    borderRadius: '3px',
  },
}));

// Opaque Menu
const OPAQUE_MENU_PROPS = {
  PaperProps: {
    sx: {
      backgroundImage: 'none',
      backgroundColor: (t: any) => t.palette.mode === 'light' ? '#ffffff' : '#1e1e20',
      border: '1px solid',
      borderColor: 'divider',
      boxShadow: '0 8px 32px rgba(0,0,0,0.3)',
    }
  }
};

import {
  type Division,
  getDivisionProjectType,
  isDivision,
  resolveDivisionFromPath,
} from '@/lib/division';

function getClientActiveDivision(): Division | null {
  if (typeof window === 'undefined') return null;
  const qDiv = new URLSearchParams(window.location.search).get('division');
  if (isDivision(qDiv)) return qDiv;
  const pDiv = resolveDivisionFromPath(window.location.pathname);
  if (pDiv) return pDiv;
  const match = document.cookie.match(/(?:^|;\s*)cerulea_division=([^;]+)/);
  const cDiv = match ? decodeURIComponent(match[1]) : null;
  return isDivision(cDiv) ? cDiv : null;
}
export default function Step0({ goNext }: { goNext: () => void }) {
  const theme = useTheme();
  const { projectType, projectId, templateId, appMetadata, workspaceId, dcfAnswers, disclosureLevel, selectedModules = [], setStudioState, saveDraftToApi } = useStudio();
  const createdProjectRef = React.useRef<{ id: string; slug: string; blueprintVersion: number } | null>(null);
  const { data: session } = useSession();

  // State
  const [phase, setPhase] = React.useState<Step0Phase>(projectType ? 'gallery' : 'choose-type');
  const [dType, setDType] = React.useState<ProjectType | null>(projectType);
  const [authModalOpen, setAuthModalOpen] = React.useState(false);
  const [pendingType, setPendingType] = React.useState<ProjectType | null>(null);
  const [legacyMode, setLegacyMode] = React.useState<LegacyMode>('none');
  const [legacyStep, setLegacyStep] = React.useState<'has-legacy' | 'how-to-proceed'>('has-legacy');
  const [templates, setTemplates] = React.useState<Template[]>([]);
  const [loadingTemplates, setLoadingTemplates] = React.useState(false);
  const [workspaces, setWorkspaces] = React.useState<Workspace[]>([]);
  const [selectedTemplate, setSelectedTemplate] = React.useState<string | null>(templateId ?? null);
  const [search, setSearch] = React.useState('');
  const [categoryFilter, setCategoryFilter] = React.useState('All');
  const [areaFilter, setAreaFilter] = React.useState('All');
  const [networkFilter, setNetworkFilter] = React.useState<'all' | 'public' | 'private'>('all');
  const [compareIds, setCompareIds] = React.useState<string[]>([]);
  const [aiProposal, setAiProposal] = React.useState<AiProposal | null>(null);
  const [aiLoading, setAiLoading] = React.useState(false);
  const [aiError, setAiError] = React.useState<string | null>(null);
  const [gatedNotice, setGatedNotice] = React.useState<string | null>(null);
  const [publishSelectedRecords, setPublishSelectedRecords] = React.useState(false);
  const [dappPrivateOption, setDappPrivateOption] = React.useState(false);
  
  // Form State
  const [name, setName] = React.useState(appMetadata?.appName ?? '');
  const [nameDirty, setNameDirty] = React.useState(Boolean(appMetadata?.appName));
  const [slug, setSlug] = React.useState(slugify(appMetadata?.appName ?? ''));
  const [slugDirty, setSlugDirty] = React.useState(false);
  const [description, setDescription] = React.useState(appMetadata?.appDescription ?? '');
  const [descriptionDirty, setDescriptionDirty] = React.useState(Boolean(appMetadata?.appDescription));
  const [wsId, setWsId] = React.useState(workspaceId ?? '');

  // Dialogs
  const [wsDialogOpen, setWsDialogOpen] = React.useState(false);
  const [wsNewName, setWsNewName] = React.useState('');
  const [wsNewKind, setWsNewKind] = React.useState<'personal' | 'team'>('personal');
  const [entryIntent, setEntryIntent] = React.useState<'browse' | 'compare' | 'describe'>('describe');
  const [describePrompt, setDescribePrompt] = React.useState('');
  const [postureAnswers, setPostureAnswers] = React.useState<{
    visibility: 'public_portal' | 'private_org';
    confidential: 'encrypted' | 'public_ref';
    approval: 'two_person' | 'single_admin';
  }>({
    visibility: 'public_portal',
    confidential: 'encrypted',
    approval: 'two_person',
  });

  // Deep Config (STU-040: no token, decimals, gas, or agreement protocol fields)
  const [dappDetails, setDappDetails] = React.useState({
    network: 'cerulea-public',
  });
  const [chainDetails, setChainDetails] = React.useState({
    blockIntervalMs: 6000, historyRetentionBlocks: 10000, region: 'apac-south', initialValidators: 3,
  });
  const [substrate, setSubstrate] = React.useState<'native' | 'wasm' | 'evm'>('native');
  const [moduleSubstrates, setModuleSubstrates] = React.useState<Record<string, 'native' | 'wasm' | 'evm'>>({});

  React.useEffect(() => {
    if (!projectId) return;
    let active = true;
    fetch(`/api/projects/${encodeURIComponent(projectId)}/build-state`, { cache: 'no-store' })
      .then((response) => response.ok ? response.json() : null)
      .then((result) => {
        const saved = result?.buildState?.substrate;
        const target = typeof saved === 'string' ? saved : saved?.target;
        if (active && (target === 'native' || target === 'wasm' || target === 'evm')) setSubstrate(target);
        if (active && saved && typeof saved === 'object' && saved.modules && typeof saved.modules === 'object') {
          const clean: Record<string, 'native' | 'wasm' | 'evm'> = {};
          for (const [k, v] of Object.entries(saved.modules as Record<string, unknown>)) {
            if (v === 'native' || v === 'wasm' || v === 'evm') clean[k] = v;
          }
          setModuleSubstrates(clean);
        }
      })
      .catch(() => {});
    return () => { active = false; };
  }, [projectId]);

  const activeDivision = React.useMemo(() => getClientActiveDivision(), []);

  /* ---- Effects ---- */
  React.useEffect(() => {
    (async () => {
      try {
        const wsQuery = activeDivision ? `?division=${activeDivision}&ensure=1` : '';
        const r = await fetch(`/api/workspaces${wsQuery}`);
        const data = await r.json();
        const list = Array.isArray(data) ? data : Array.isArray(data?.workspaces) ? data.workspaces : [];
        setWorkspaces(list);
        if (!wsId && list.length) { setWsId(list[0].id); setStudioState({ workspaceId: list[0].id }); }
      } catch {}
    })();
  }, [activeDivision]); // eslint-disable-line

  const loadTemplates = React.useCallback(async (ptype: ProjectType) => {
    setLoadingTemplates(true);
    try {
      const divParam = activeDivision ? `&division=${activeDivision}` : '';
      const r = await fetch(`/api/templates?projectType=${ptype}${divParam}`);
      setTemplates(await r.json());
    } finally { setLoadingTemplates(false); }
  }, [activeDivision]);

  React.useEffect(() => {
    if (typeof window !== 'undefined' && activeDivision) {
      if (phase === 'choose-type') {
        if (activeDivision === 'govt') {
          setChainDetails((p) => ({ ...p, blockIntervalMs: 12000, historyRetentionBlocks: 100000, initialValidators: 4 }));
          setStudioState({
            dcfAnswers: {
              participantTrust: 'permissioned',
              finalityTarget: 'archival',
              auditability: 'selective',
              throughputProfile: 'balanced',
              upgradeControl: 'council',
            },
          });
        }
        proceedToGallery(getDivisionProjectType(activeDivision));
        return;
      }
    }
    if (dType && phase === 'gallery' && templates.length === 0) loadTemplates(dType);
  }, [dType, phase, activeDivision]); // eslint-disable-line

  React.useEffect(() => { if (!slugDirty) setSlug(slugify(name)); }, [name, slugDirty]);

  /* ---- Handlers ---- */
  const proceedToGallery = (ptype: ProjectType, lmode: LegacyMode = 'none') => {
    setDType(ptype);
    setStudioState({ projectType: ptype, templateId: null, selectedModules: [], legacyMode: lmode } as any);
    setSelectedTemplate(null);
    setSearch('');
    setPhase('gallery');
    loadTemplates(ptype);
  };

  const chooseDivision = (div: 'dapps' | 'enterprise' | 'govt') => {
    if (div === 'dapps') {
      chooseType('dapp');
      return;
    }
    if (div === 'govt') {
      setChainDetails((p) => ({ ...p, blockIntervalMs: 12000, historyRetentionBlocks: 100000, initialValidators: 4 }));
      setStudioState({
        dcfAnswers: {
          participantTrust: 'permissioned',
          finalityTarget: 'archival',
          auditability: 'selective',
          throughputProfile: 'balanced',
          upgradeControl: 'council',
        },
      });
    }
    chooseType('blockchain');
  };

  const chooseType = (ptype: ProjectType) => {
    // Gate: require login before Blueprint selection
    if (!session) {
      setPendingType(ptype);
      setAuthModalOpen(true);
      return;
    }
    if (ptype === 'blockchain') {
      setDType(ptype);
      setLegacyStep('has-legacy');
      setPhase('legacy-question');
    } else if (activeDivision === 'dapps' || !activeDivision) {
      setDType('dapp');
      setPhase('dapps-visibility');
    } else {
      proceedToGallery(ptype);
    }
  };

  const handleDappsVisibilityChoice = (visibility: 'public' | 'private') => {
    const isOperator = session?.user?.role === 'operator';
    const dappsPlan = session?.user?.divisionPlans?.dapps || session?.user?.plan || 'free';
    const hasPublicPlan = isOperator || ['public_dapps', 'private_dapps', 'private_dapps_pro', 'pro'].includes(dappsPlan);
    const hasPrivatePlan = isOperator || ['private_dapps', 'private_dapps_pro', 'pro'].includes(dappsPlan);

    if (visibility === 'public' && !hasPublicPlan) {
      window.location.href = '/pricing?division=dapps';
      return;
    }
    if (visibility === 'private' && !hasPrivatePlan) {
      window.location.href = '/pricing?division=dapps';
      return;
    }
    setDappPrivateOption(visibility === 'private');
    setDappDetails({ network: visibility === 'private' ? 'cerulea-private' : 'cerulea-public' });
    proceedToGallery('dapp');
  };

  const handleLegacyChoice = (hasLegacy: boolean) => {
    if (!hasLegacy) {
      setLegacyMode('none');
      proceedToGallery('blockchain', 'none');
    } else {
      setLegacyStep('how-to-proceed');
    }
  };

  const handleLegacyProceed = (mode: 'connect' | 'port') => {
    setLegacyMode(mode);
    proceedToGallery('blockchain', mode);
  };

  const selectTemplate = (tpl: Template | null) => {
    if (tpl?.gated) {
      setGatedNotice(`"${tpl.title}" is held behind a sales conversation and cannot be opened until the gate is lifted.`);
      return;
    }
    setGatedNotice(null);
    const id = tpl?.id ?? null;
    setSelectedTemplate(id);

    // STU-039: Changing the template refills only untouched fields; typed name & summary stay.
    if (tpl) {
      if (!nameDirty) setName(tpl.title);
      if (!slugDirty) setSlug(slugify(tpl.title));
      if (!descriptionDirty) setDescription(tpl.description);
    }
  };

  const toggleCompareTemplate = (id: string) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 3) return [...prev.slice(1), id];
      return [...prev, id];
    });
  };

  const handleDescribeSubmit = async () => {
    if (!describePrompt.trim()) return;
    setAiLoading(true);
    setAiError(null);
    try {
      const div = activeDivision ?? (dType === 'dapp' ? 'dapps' : 'enterprise');
      const res = await fetch('/api/ceruleai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: describePrompt.trim(), division: div }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.proposal) {
        setAiProposal(data.proposal as AiProposal);
        if (activeDivision !== 'govt' && (data.proposal.track === 'dapp' || data.proposal.track === 'blockchain')) {
          setDType(data.proposal.track);
        }
        const matched =
          templates.find((t) => t.id === data.proposal.suggestedTemplate && !t.gated) ||
          filteredTemplates.find((t) => !t.gated) ||
          templates.find((t) => !t.gated);
        if (matched) selectTemplate(matched);
      } else {
        setAiError(data?.error?.message || data?.message || 'Unable to generate proposal right now.');
      }
      if (!name) setName(describePrompt.trim().slice(0, 32));
      setDescription(describePrompt.trim());
    } catch {
      setAiError('Cerulea Intelligence request failed.');
    } finally {
      setAiLoading(false);
    }
  };

  const onConfirmTemplate = () => {
    if (!selectedTemplate) return;
    setStudioState({ templateId: selectedTemplate });
    setPhase('questions');
  };

  const onInitialize = async () => {
    if (!dType || !name || name.trim().length < 3 || !slug) return;

    let modulesToLoad: string[] = [];
    if (selectedTemplate && selectedTemplate !== 'scratch') {
      const template = templates.find((item) => item.id === selectedTemplate);
      if (template) modulesToLoad = template.preinstalledModules || [];
    }

    const payload: any = {
      name,
      slug,
      description,
      division: activeDivision ?? (dType === 'dapp' ? 'dapps' : 'enterprise'),
      projectType: activeDivision === 'govt' ? 'blockchain' : dType,
      templateId: selectedTemplate ?? null,
      workspaceId: wsId || null,
      publishSelectedRecords: activeDivision === 'enterprise' ? publishSelectedRecords : false,
      details:
        dType === 'dapp'
          ? { dapp: { ...dappDetails, network: dappPrivateOption ? 'cerulea-private' : 'cerulea-public' } }
          : { blockchain: chainDetails },
      blueprint: {
        schemaVersion: '1.0.0',
        meta: {
          name,
          summary: description,
          owner: name,
          version: { schema: { major: 1, minor: 0, patch: 0 }, revision: 1 },
        },
        types: [], collections: [], identities: [], permissions: [], rules: [], actions: [],
        workflows: [], events: [], views: [], integrations: [], governance: {},
        outcomes: [], modules: modulesToLoad.map((id) => ({ id })), links: [],
      },
    };

    try {
      let project = createdProjectRef.current;
      if (!project) {
        const res = await fetch('/api/projects', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
        if (!res.ok) {
          const failure = await res.json().catch(() => null);
          throw new Error(failure?.error?.fix ?? failure?.error?.message ?? `Project creation failed (HTTP ${res.status}).`);
        }
        project = (await res.json() as { project: { id: string; slug: string; blueprintVersion: number } }).project;
        createdProjectRef.current = project;
      }
      const targetRpcUrl =
        dType === 'dapp' && typeof dappDetails.network === 'string' && dappDetails.network.startsWith('http')
          ? dappDetails.network
          : undefined;
      const chainConfig = dType === 'blockchain' ? chainDetails : undefined;

      setStudioState({
        projectId: project.id,
        slug: project.slug,
        blueprintVersion: project.blueprintVersion,
        projectType: dType,
        templateId: selectedTemplate ?? null,
        selectedModules: modulesToLoad,
        step1Graph: null,
        targetRpcUrl,
        chainConfig: chainConfig ?? {},
        appMetadata: { appName: name, appDescription: description },
      });

      // STU-042: Write foundation into buildState, write Blueprint name/summary, and mark step done
      const stateSave = await fetch(`/api/projects/${encodeURIComponent(project.id)}/build-state`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          foundation: {
            division: activeDivision ?? (dType === 'dapp' ? 'dapps' : 'enterprise'),
            projectType: dType,
            templateId: selectedTemplate ?? null,
            legacyMode,
            publishSelectedRecords: activeDivision === 'enterprise' ? publishSelectedRecords : false,
            dappPrivateOption: dType === 'dapp' ? dappPrivateOption : false,
            chainDetails: dType === 'blockchain' ? chainDetails : undefined,
          },
          stepFlags: { foundation: true },
          substrate: { target: substrate, modules: moduleSubstrates },
        }),
      });
      if (!stateSave.ok) throw new Error('The project foundation could not be saved.');

      if (!await saveDraftToApi(
        0,
        {
          selectedModules: modulesToLoad,
          targetRpcUrl,
          chainConfig,
          dcfAnswers,
        },
        project.id,
        project.blueprintVersion,
      )) throw new Error('The project draft could not be saved.');

      goNext();
    } catch (e) {
      console.error(e);
      setStudioState({ draftSaveError: e instanceof Error ? e.message : 'The project could not be saved.' });
    }
  };

  const createWorkspace = async () => {
    if (!wsNewName.trim()) return;
    try {
      const divQuery = activeDivision ? `?division=${activeDivision}` : '';
      const res = await fetch(`/api/workspaces${divQuery}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name: wsNewName.trim(),
          kind: wsNewKind,
          ...(activeDivision ? { application: activeDivision } : {}),
        }),
      });
      if (!res.ok) throw new Error();
      const ws = await res.json();
      setWorkspaces((w) => [ws, ...w]);
      setWsId(ws.id);
    } catch { alert('Create failed'); } finally { setWsDialogOpen(false); }
  };

  const categories = React.useMemo(() => {
    const cats = new Set(templates.map(t => t.category));
    return ['All', ...Array.from(cats)];
  }, [templates]);

  const areas = React.useMemo(() => {
    const set = new Set(templates.map((t) => t.area || t.category).filter(Boolean));
    return ['All', ...Array.from(set)];
  }, [templates]);

  const filteredTemplates = React.useMemo(() => {
    let arr = templates;
    if (categoryFilter !== 'All') {
       arr = arr.filter(t => t.category === categoryFilter);
    }
    if (areaFilter !== 'All') {
       arr = arr.filter((t) => (t.area || t.category) === areaFilter);
    }
    if (networkFilter !== 'all') {
       arr = arr.filter((t) => (t.network || (t.projectType === 'dapp' ? 'public' : 'private')) === networkFilter);
    }
    if (search.trim()) {
      arr = arr.filter(t => `${t.title} ${t.description} ${t.tags.join(' ')}`.toLowerCase().includes(search.toLowerCase()));
    }
    return arr;
  }, [templates, search, categoryFilter]);

  const [templatePostureAnswers, setTemplatePostureAnswers] = React.useState({
    audience: 'External customers and team',
    accessModel: 'Authenticated accounts',
    notifications: 'Email receipts',
    approvalSpeed: 'Standard (67% majority)',
  });
  const activeTemplateObj = React.useMemo(
    () => templates.find((t) => t.id === (selectedTemplate || templateId)),
    [templates, selectedTemplate, templateId],
  );

  return (
    // MAIN LAYOUT: Flex Column inside StudioShell
    <Box sx={{
      width: '100%',
      flex: 1,
      bgcolor: 'var(--c-surface)',
      display: 'flex',
      flexDirection: 'column',
    }}>

      <StepGuidance
        stepKey="step0"
        title="Choose Your Project Type"
        subtitle="STEP 1 OF 7"
        description="This is where your project begins. Select whether you're building a decentralized application (dApp) or deploying a Private Blockchain network."
        steps={[
          { first: 'Pick a project type', next: 'Select "dApp" for public blockchain applications or "Private Blockchain" for enterprise deployments.' },
          { first: 'Browse templates', next: 'Choose a starting template that matches your use case (DEX, NFT Marketplace, Governance, etc.).' },
          { first: 'Configure basics', next: 'Enter your project name and set up foundational parameters like block interval, retention, and validator count.' },
        ]}
        tip="Not sure which to pick? dApp is for consumer-facing products. Private Blockchain is for internal enterprise systems with custom governance."
      />

      {/* Auth gate modal appears after choose-type if user is not logged in */}
      <AuthModal
        open={authModalOpen}
        title="Sign in to continue"
        subtitle="Create a free account or sign in to start building your project."
        onSuccess={() => {
          setAuthModalOpen(false);
          if (pendingType === 'blockchain') {
            setDType('blockchain');
            setLegacyStep('has-legacy');
            setPhase('legacy-question');
          } else if (pendingType) {
            proceedToGallery(pendingType);
          }
        }}
        onClose={() => setAuthModalOpen(false)}
      />
      
      {/* Background Ambience */}
      <Box sx={{ position: 'absolute', inset: 0, opacity: 0.4, zIndex: -1, 
         backgroundImage: theme.palette.mode === 'light' 
           ? 'radial-gradient(#ccc 1px, transparent 1px)' 
           : 'radial-gradient(#333 1px, transparent 1px)', 
         backgroundSize: '32px 32px',
         maskImage: 'radial-gradient(ellipse at center, black 40%, transparent 100%)'
      }} />

      {/* CONTENT AREA: Takes available space, scrolls if needed */}
      <Box sx={{ 
        flex: 1, 
        width: '100%', 
        overflowY: 'auto', 
        overflowX: 'hidden',
        display: 'flex', 
        flexDirection: 'column', 
        alignItems: 'center',
        pt: 4, 
        pb: 2 
      }}>
        
        {/* PHASE 1: CHOOSE TYPE (outside a division: dApp and Private Blockchain only, STU-035) */}
        {phase === 'choose-type' && (
           <Fade in mountOnEnter unmountOnExit timeout={400}>
             <Stack spacing={5} alignItems="center" justifyContent="center" sx={{ width: '100%', maxWidth: 920, px: 4, my: 'auto' }}>
                <Stack spacing={1} textAlign="center">
                   <Typography variant="overline" fontWeight={800} color="primary" sx={{ letterSpacing: 1 }}>STEP 1 OF 6: FOUNDATION</Typography>
                   <Typography variant="h3" fontWeight={900} sx={{ letterSpacing: -1 }}>What are you building?</Typography>
                   <Typography variant="h6" color="text.secondary" fontWeight={400}>Choose a decentralised application or a private Blockchain network. No wallet setup is required.</Typography>
                </Stack>

                <Stack direction={{ xs: 'column', md: 'row' }} spacing={3} width="100%" justifyContent="center">
                   <PortalCard onClick={() => chooseType('dapp')} sx={{ maxWidth: 380 }}>
                      <Box sx={{ p: 2.5, mb: 2.5, borderRadius: '50%', bgcolor: alpha(theme.palette.primary.main, 0.1), color: 'primary.main' }}><AutoAwesomeMosaicIcon sx={{ fontSize: 52 }} /></Box>
                      <Typography variant="h5" fontWeight={800} gutterBottom>dApp</Typography>
                      <Typography variant="body2" color="text.secondary" align="center" sx={{ px: 2.5 }}>
                        An application running on the Cerulea public-access chain or a private option, powered by the 12-section Blueprint interpreter and Access Manifests.
                      </Typography>
                      <Typography variant="caption" color="text.secondary" sx={{ mt: 2, opacity: 0.7 }}>e.g. Registry portal, Document notary, Supply tracker</Typography>
                   </PortalCard>

                   <PortalCard onClick={() => chooseType('blockchain')} sx={{ maxWidth: 380 }}>
                      <Box sx={{ p: 2.5, mb: 2.5, borderRadius: '50%', bgcolor: alpha(theme.palette.secondary.main, 0.1), color: 'secondary.main' }}><LanIcon sx={{ fontSize: 52 }} /></Box>
                      <Typography variant="h5" fontWeight={800} gutterBottom>Private Blockchain</Typography>
                      <Typography variant="body2" color="text.secondary" align="center" sx={{ px: 2.5 }}>
                        A dedicated private Blockchain network governed by the Dynamic Consensus Framework with organisation roles and custody proofs.
                      </Typography>
                      <Typography variant="caption" color="text.secondary" sx={{ mt: 2, opacity: 0.7 }}>e.g. Consortium ledger, Enterprise settlement, Asset custody</Typography>
                   </PortalCard>
                </Stack>
             </Stack>
           </Fade>
        )}

        {/* PHASE 1.2: DAPPS VISIBILITY (STU-036) */}
        {phase === 'dapps-visibility' && (
           <Fade in mountOnEnter unmountOnExit timeout={400}>
             <Stack spacing={5} alignItems="center" justifyContent="center" sx={{ width: '100%', maxWidth: 920, px: 4, my: 'auto' }}>
                <Stack spacing={1} textAlign="center">
                   <Typography variant="overline" fontWeight={800} color="primary" sx={{ letterSpacing: 1 }}>STEP 1 OF 6: DAPPS VISIBILITY</Typography>
                   <Typography variant="h3" fontWeight={900} sx={{ letterSpacing: -1 }}>Choose Network Visibility</Typography>
                   <Typography variant="h6" color="text.secondary" fontWeight={400}>Select whether your decentralised application runs on the public-access chain or a private network.</Typography>
                </Stack>

                <Stack direction={{ xs: 'column', md: 'row' }} spacing={3} width="100%" justifyContent="center">
                   <PortalCard onClick={() => handleDappsVisibilityChoice('public')} sx={{ maxWidth: 380 }}>
                      <Chip label="Requires Public Dapps ($40/mo)" size="small" color="primary" sx={{ mb: 2, fontWeight: 700 }} />
                      <Typography variant="h5" fontWeight={800} gutterBottom>Public</Typography>
                      <Typography variant="body2" color="text.secondary" align="center" sx={{ px: 2.5 }}>
                        Deploys onto the Cerulea public-access chain where anyone can read records and submit actions through the relayer.
                      </Typography>
                   </PortalCard>

                   <PortalCard onClick={() => handleDappsVisibilityChoice('private')} sx={{ maxWidth: 380 }}>
                      <Chip label="Requires Private Dapps ($30/mo) or Pro ($60/mo)" size="small" color="secondary" sx={{ mb: 2, fontWeight: 700 }} />
                      <Typography variant="h5" fontWeight={800} gutterBottom>Private</Typography>
                      <Typography variant="body2" color="text.secondary" align="center" sx={{ px: 2.5 }}>
                        Deploys onto an isolated private network with controlled participant access and dedicated storage.
                      </Typography>
                   </PortalCard>
                </Stack>

                <Button variant="text" onClick={() => setPhase('choose-type')} startIcon={<ArrowBackIcon />}>
                  Back
                </Button>
             </Stack>
           </Fade>
        )}

        {/* PHASE 1.5: LEGACY QUESTION (only for Private Blockchain) */}
        {phase === 'legacy-question' && (
           <Fade in mountOnEnter unmountOnExit timeout={400}>
             <Stack spacing={6} alignItems="center" justifyContent="center" sx={{ width: '100%', maxWidth: 760, px: 4, my: 'auto' }}>
                <Stack spacing={1} textAlign="center">
                   <Typography variant="overline" fontWeight={800} color="primary" sx={{ letterSpacing: 1 }}>STEP 1 OF 6: PRIVATE BLOCKCHAIN</Typography>
                   {legacyStep === 'has-legacy' ? (
                     <>
                       <Typography variant="h3" fontWeight={900} sx={{ letterSpacing: -1 }}>Existing Systems?</Typography>
                       <Typography variant="h6" color="text.secondary" fontWeight={400}>
                         Do you have an existing legacy system you want to integrate or migrate?
                       </Typography>
                     </>
                   ) : (
                     <>
                       <Typography variant="h3" fontWeight={900} sx={{ letterSpacing: -1 }}>Integration Strategy</Typography>
                       <Typography variant="h6" color="text.secondary" fontWeight={400}>
                         How would you like to proceed with your legacy system?
                       </Typography>
                     </>
                   )}
                </Stack>

                {legacyStep === 'has-legacy' ? (
                  <Stack direction={{ xs: 'column', md: 'row' }} spacing={3} width="100%" justifyContent="center">
                     <PortalCard onClick={() => handleLegacyChoice(true)} sx={{ height: 280, maxWidth: 340 }}>
                        <Box sx={{ p: 3, mb: 2, borderRadius: '50%', bgcolor: alpha(theme.palette.warning.main, 0.1), color: 'warning.main' }}>
                           <DnsIcon sx={{ fontSize: 48 }} />
                        </Box>
                        <Typography variant="h5" fontWeight={800} gutterBottom>Yes, I have one</Typography>
                        <Typography variant="body2" color="text.secondary" align="center" sx={{ px: 3 }}>I want to integrate with or migrate from an existing system (ERP, CRM, database, etc.)</Typography>
                     </PortalCard>

                     <PortalCard onClick={() => handleLegacyChoice(false)} sx={{ height: 280, maxWidth: 340 }}>
                        <Box sx={{ p: 3, mb: 2, borderRadius: '50%', bgcolor: alpha(theme.palette.success.main, 0.1), color: 'success.main' }}>
                           <BoltIcon sx={{ fontSize: 48 }} />
                        </Box>
                        <Typography variant="h5" fontWeight={800} gutterBottom>No, starting fresh</Typography>
                        <Typography variant="body2" color="text.secondary" align="center" sx={{ px: 3 }}>Building everything on blockchain from scratch, no legacy systems to deal with.</Typography>
                     </PortalCard>
                  </Stack>
                ) : (
                  <Stack direction={{ xs: 'column', md: 'row' }} spacing={3} width="100%" justifyContent="center">
                     <PortalCard onClick={() => handleLegacyProceed('connect')} sx={{ height: 320, maxWidth: 340 }}>
                        <Box sx={{ p: 3, mb: 2, borderRadius: '50%', bgcolor: alpha(theme.palette.primary.main, 0.1), color: 'primary.main' }}>
                           <DnsIcon sx={{ fontSize: 48 }} />
                        </Box>
                        <Typography variant="h5" fontWeight={800} gutterBottom>Connect</Typography>
                        <Typography variant="body2" color="text.secondary" align="center" sx={{ px: 3 }}>
                           Keep your existing system running and connect it to a private Blockchain layer for auditability, record verification, or governance.
                        </Typography>
                        <Typography variant="caption" color="text.secondary" sx={{ mt: 1, opacity: 0.7 }}>Connects alongside your existing database</Typography>
                     </PortalCard>

                     <PortalCard onClick={() => handleLegacyProceed('port')} sx={{ height: 320, maxWidth: 340 }}>
                        <Box sx={{ p: 3, mb: 2, borderRadius: '50%', bgcolor: alpha(theme.palette.secondary.main, 0.1), color: 'secondary.main' }}>
                           <LanIcon sx={{ fontSize: 48 }} />
                        </Box>
                        <Typography variant="h5" fontWeight={800} gutterBottom>Full port</Typography>
                        <Typography variant="body2" color="text.secondary" align="center" sx={{ px: 3 }}>
                           Move your data and business logic from the legacy system onto the new private Blockchain.
                        </Typography>
                        <Typography variant="caption" color="text.secondary" sx={{ mt: 1, opacity: 0.7 }}>Full replacement on Cerulea</Typography>
                     </PortalCard>
                  </Stack>
                )}

                {legacyStep === 'how-to-proceed' ? (
                  <Button variant="text" onClick={() => setLegacyStep('has-legacy')} startIcon={<ArrowBackIcon />}>
                    Back
                  </Button>
                ) : (
                  <Button variant="text" onClick={() => setPhase('choose-type')} startIcon={<ArrowBackIcon />}>
                    Back
                  </Button>
                )}
             </Stack>
           </Fade>
        )}

        {/* PHASE 2: GALLERY (Vertical Stack of Wide Cards) */}
        {phase === 'gallery' && (
           <Fade in mountOnEnter unmountOnExit timeout={400}>
             <Box sx={{ width: '100%', maxWidth: 900, px: 4 }}>
                {/* Header (Screen 5: New Project Doors vs Screen 6: Template Gallery) */}
                <Stack direction={{ xs: 'column', md: 'row' }} alignItems={{ md: 'flex-end' }} justifyContent="space-between" spacing={2} sx={{ mb: 3 }}>
                   <Box>
                      <Typography variant="overline" sx={{ fontWeight: 600, color: 'var(--c-primary)', letterSpacing: '0.4px' }}>
                        {entryIntent === 'describe' ? 'New Project' : 'Browse Templates'}
                      </Typography>
                      <Typography variant="h4" sx={{ fontFamily: '"Red Hat Text", sans-serif', fontWeight: 700 }}>
                        {entryIntent === 'describe' ? 'How would you like to start?' : 'Template Gallery'}
                      </Typography>
                      <Typography variant="body2" sx={{ color: 'var(--c-on-surface-variant)', mt: 0.5 }}>
                        {entryIntent === 'describe'
                          ? 'Pick one of the three entry doors below. You can switch paths or adjust any recommendation before creating your project.'
                          : 'Filter by category, area, or network posture. Select up to 3 templates to compare side by side.'}
                      </Typography>
                   </Box>
                   {(entryIntent === 'browse' || entryIntent === 'compare') && (
                     <Stack direction="row" alignItems="center" spacing={1.5}>
                       <Typography variant="body2" sx={{ color: 'var(--c-on-surface-variant)', fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}>
                         Showing {filteredTemplates.length} of {templates.length} templates
                       </Typography>
                       <Button
                         size="small"
                         variant="outlined"
                         onClick={() => setEntryIntent('describe')}
                         sx={{ borderRadius: '8px', fontWeight: 600 }}
                       >
                         Back to Doors
                       </Button>
                     </Stack>
                   )}
                </Stack>

                {/* Stitch Screen 5: Three-Door Chooser (Describe it / Browse it / Start fresh) */}
                <Box
                  sx={{
                    display: 'grid',
                    gridTemplateColumns: { xs: '1fr', md: 'repeat(3, 1fr)' },
                    gap: 2,
                    mb: 2.5,
                  }}
                >
                  {/* Door 1: Describe it */}
                  <Paper
                    variant="outlined"
                    onClick={() => setEntryIntent('describe')}
                    sx={{
                      p: 2.5,
                      borderRadius: '12px',
                      cursor: 'pointer',
                      bgcolor: entryIntent === 'describe' ? 'var(--c-surface-low)' : 'var(--c-surface-lowest)',
                      border: entryIntent === 'describe' ? '2px solid #004AAD' : '1px solid var(--c-outline-variant)',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      gap: 1.5,
                      transition: 'border-color 120ms ease-out',
                      '&:hover': { borderColor: '#004AAD' },
                    }}
                  >
                    <Box>
                      <Stack direction="row" justifyContent="space-between" alignItems="center" mb={1.25}>
                        <Box
                          sx={{
                            width: 36,
                            height: 36,
                            borderRadius: '8px',
                            bgcolor: entryIntent === 'describe' ? '#004AAD' : 'var(--c-surface-container)',
                            color: entryIntent === 'describe' ? '#FFFFFF' : 'var(--c-primary)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          <AutoAwesomeIcon sx={{ fontSize: 18 }} />
                        </Box>
                        {entryIntent === 'describe' && (
                          <Chip label="Selected" size="small" color="primary" sx={{ height: 22, fontSize: '0.6875rem' }} />
                        )}
                      </Stack>
                      <Typography variant="subtitle1" sx={{ fontFamily: '"Red Hat Text", sans-serif', fontWeight: 700 }}>
                        Describe it
                      </Typography>
                      <Typography variant="body2" sx={{ color: 'var(--c-on-surface-variant)', mt: 0.5, fontSize: '0.8125rem' }}>
                        Write what you need in plain language and let Cerulea propose the right track, template, and outcomes.
                      </Typography>
                    </Box>
                  </Paper>

                  {/* Door 2: Browse it */}
                  <Paper
                    variant="outlined"
                    onClick={() => setEntryIntent('browse')}
                    sx={{
                      p: 2.5,
                      borderRadius: '12px',
                      cursor: 'pointer',
                      bgcolor: entryIntent === 'browse' || entryIntent === 'compare' ? 'var(--c-surface-low)' : 'var(--c-surface-lowest)',
                      border: entryIntent === 'browse' || entryIntent === 'compare' ? '2px solid #004AAD' : '1px solid var(--c-outline-variant)',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      gap: 1.5,
                      transition: 'border-color 120ms ease-out',
                      '&:hover': { borderColor: '#004AAD' },
                    }}
                  >
                    <Box>
                      <Stack direction="row" justifyContent="space-between" alignItems="center" mb={1.25}>
                        <Box
                          sx={{
                            width: 36,
                            height: 36,
                            borderRadius: '8px',
                            bgcolor: entryIntent === 'browse' || entryIntent === 'compare' ? '#004AAD' : 'var(--c-surface-container)',
                            color: entryIntent === 'browse' || entryIntent === 'compare' ? '#FFFFFF' : 'var(--c-primary)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          <AutoAwesomeMosaicIcon sx={{ fontSize: 18 }} />
                        </Box>
                        {(entryIntent === 'browse' || entryIntent === 'compare') && (
                          <Chip label="Selected" size="small" color="primary" sx={{ height: 22, fontSize: '0.6875rem' }} />
                        )}
                      </Stack>
                      <Typography variant="subtitle1" sx={{ fontFamily: '"Red Hat Text", sans-serif', fontWeight: 700 }}>
                        Browse it
                      </Typography>
                      <Typography variant="body2" sx={{ color: 'var(--c-on-surface-variant)', mt: 0.5, fontSize: '0.8125rem' }}>
                        Search verified templates by industry, difficulty, and network type, and compare them side by side.
                      </Typography>
                    </Box>
                    <Stack direction="row" justifyContent="space-between" alignItems="center">
                      <Button
                        size="small"
                        variant={entryIntent === 'compare' ? 'contained' : 'text'}
                        startIcon={<CompareArrowsIcon fontSize="small" />}
                        onClick={(e) => {
                          e.stopPropagation();
                          setEntryIntent((prev) => (prev === 'compare' ? 'browse' : 'compare'));
                        }}
                        sx={{ px: 1, fontSize: '0.75rem', fontWeight: 600 }}
                      >
                        Compare ({compareIds.length}/3)
                      </Button>
                    </Stack>
                  </Paper>

                  {/* Door 3: Start fresh */}
                  <Paper
                    variant="outlined"
                    onClick={() => {
                      const candidates = templates.filter((t) => !t.gated && (t.preinstalledModules?.length ?? 0) > 0);
                      const smallest =
                        [...(candidates.length ? candidates : templates.filter((t) => !t.gated))].sort(
                          (a, b) => (a.preinstalledModules?.length ?? 0) - (b.preinstalledModules?.length ?? 0),
                        )[0] || templates[0];
                      if (smallest) {
                        selectTemplate(smallest);
                        setStudioState({ templateId: smallest.id });
                      } else {
                        setStudioState({ templateId: null, selectedModules: [] });
                      }
                      setPhase('details');
                    }}
                    sx={{
                      p: 2.5,
                      borderRadius: '12px',
                      cursor: 'pointer',
                      bgcolor: 'var(--c-surface-lowest)',
                      border: '1px solid var(--c-outline-variant)',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      gap: 1.5,
                      transition: 'border-color 120ms ease-out',
                      '&:hover': { borderColor: '#004AAD' },
                    }}
                  >
                    <Box>
                      <Stack direction="row" justifyContent="space-between" alignItems="center" mb={1.25}>
                        <Box
                          sx={{
                            width: 36,
                            height: 36,
                            borderRadius: '8px',
                            bgcolor: 'var(--c-surface-container)',
                            color: 'var(--c-on-surface-variant)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          <AddIcon sx={{ fontSize: 18 }} />
                        </Box>
                      </Stack>
                      <Typography variant="subtitle1" sx={{ fontFamily: '"Red Hat Text", sans-serif', fontWeight: 700 }}>
                        Start fresh
                      </Typography>
                      <Typography variant="body2" sx={{ color: 'var(--c-on-surface-variant)', mt: 0.5, fontSize: '0.8125rem' }}>
                        Open a blank Studio workspace at Step 1 (Foundation) and configure every setting yourself.
                      </Typography>
                    </Box>
                    <Typography variant="caption" sx={{ color: 'var(--c-primary)', fontWeight: 600 }}>
                      Go to Foundation details →
                    </Typography>
                  </Paper>
                </Box>

                {/* STU-019: Derived Track & Division Network Options (never shown for Government) */}
                {activeDivision !== 'govt' && (
                  <Paper variant="outlined" sx={{ p: 2, mb: 2.5, borderRadius: 2.5 }}>
                    <Stack direction={{ xs: 'column', sm: 'row' }} alignItems={{ sm: 'center' }} justifyContent="space-between" spacing={2}>
                      <Box>
                        <Typography variant="caption" fontWeight={800} color="primary">
                          DERIVED TECHNICAL TRACK: {dType === 'blockchain' ? 'PRIVATE BLOCKCHAIN' : 'DECENTRALISED APPLICATION'}
                        </Typography>
                        <Typography variant="body2" color="text.secondary">
                          {aiProposal?.reason ||
                            (activeDivision === 'enterprise'
                              ? 'Enterprise defaults to a private Blockchain network with an option to publish selected records.'
                              : 'Dapps defaults to the public-access chain with an option to run on a private network.')}
                        </Typography>
                      </Box>
                      {activeDivision === 'enterprise' ? (
                        <FormControlLabel
                          control={
                            <Switch
                              checked={publishSelectedRecords}
                              onChange={(e) => setPublishSelectedRecords(e.target.checked)}
                            />
                          }
                          label="Publish selected records"
                        />
                      ) : (
                        <FormControlLabel
                          control={
                            <Switch
                              checked={dappPrivateOption}
                              onChange={(e) => setDappPrivateOption(e.target.checked)}
                            />
                          }
                          label="Private network option"
                        />
                      )}
                    </Stack>
                  </Paper>
                )}

                {gatedNotice && (
                  <Alert severity="warning" onClose={() => setGatedNotice(null)} sx={{ mb: 2.5 }}>
                    {gatedNotice}
                  </Alert>
                )}

                {entryIntent === 'describe' && (
                  <Box
                    sx={{
                      display: 'grid',
                      gridTemplateColumns: { xs: '1fr', lg: '5fr 7fr' },
                      gap: 3,
                      mb: 3,
                      alignItems: 'start',
                    }}
                  >
                    {/* Left (5 cols): Describe your application */}
                    <Paper
                      variant="outlined"
                      sx={{
                        p: 3,
                        borderRadius: '12px',
                        bgcolor: 'var(--c-surface-lowest)',
                        borderColor: 'var(--c-outline-variant)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 2,
                      }}
                    >
                      <Typography variant="subtitle1" sx={{ fontFamily: '"Red Hat Text", sans-serif', fontWeight: 700 }}>
                        Describe your application
                      </Typography>
                      <TextField
                        fullWidth
                        multiline
                        rows={5}
                        label="What should it do and who uses it?"
                        placeholder="e.g. We need a municipal building permit portal where contractors upload plans, city inspectors record sign-offs, and residents verify permit status..."
                        value={describePrompt}
                        onChange={(e) => setDescribePrompt(e.target.value)}
                      />
                      <Button
                        variant="contained"
                        size="large"
                        startIcon={<AutoAwesomeIcon />}
                        disabled={!describePrompt.trim() || aiLoading}
                        onClick={handleDescribeSubmit}
                        sx={{ borderRadius: '8px', fontWeight: 600 }}
                      >
                        {aiLoading ? 'Analyzing...' : 'Analyze & Propose'}
                      </Button>
                      {aiError && <Alert severity="error">{aiError}</Alert>}
                    </Paper>

                    {/* Right (7 cols): Proposed Studio Setup */}
                    <Paper
                      variant="outlined"
                      sx={{
                        p: 3,
                        borderRadius: '12px',
                        bgcolor: 'var(--c-surface-lowest)',
                        borderColor: 'var(--c-outline-variant)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 2,
                      }}
                    >
                      <Stack direction="row" justifyContent="space-between" alignItems="center">
                        <Typography variant="subtitle1" sx={{ fontFamily: '"Red Hat Text", sans-serif', fontWeight: 700 }}>
                          Proposed Studio Setup
                        </Typography>
                        <Chip
                          label={aiProposal ? 'Ready to confirm' : 'Awaiting description'}
                          size="small"
                          color={aiProposal ? 'success' : 'default'}
                          sx={{ fontWeight: 600 }}
                        />
                      </Stack>

                      {aiProposal ? (
                        <>
                          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
                            <Box sx={{ p: 2, borderRadius: '8px', bgcolor: 'var(--c-surface-low)', border: '1px solid var(--c-outline-variant)' }}>
                              <Typography variant="caption" sx={{ color: 'var(--c-on-surface-variant)', fontWeight: 600 }}>
                                Proposed Track
                              </Typography>
                              <Typography variant="subtitle2" sx={{ fontFamily: '"Red Hat Text", sans-serif', fontWeight: 700, mt: 0.25, color: 'var(--c-primary)' }}>
                                {aiProposal.track === 'blockchain' ? 'Private Blockchain' : 'dApp'}
                              </Typography>
                              <Typography variant="caption" sx={{ color: 'var(--c-on-surface-variant)', display: 'block', mt: 0.5 }}>
                                {aiProposal.reason}
                              </Typography>
                            </Box>
                            <Box sx={{ p: 2, borderRadius: '8px', bgcolor: 'var(--c-surface-low)', border: '1px solid var(--c-outline-variant)' }}>
                              <Typography variant="caption" sx={{ color: 'var(--c-on-surface-variant)', fontWeight: 600 }}>
                                Proposed Template
                              </Typography>
                              <Typography variant="subtitle2" sx={{ fontFamily: '"Red Hat Text", sans-serif', fontWeight: 700, mt: 0.25 }}>
                                {aiProposal.suggestedTemplate}
                              </Typography>
                            </Box>
                          </Box>

                          <Box>
                            <Typography variant="caption" sx={{ fontWeight: 600, color: 'var(--c-on-surface-variant)', display: 'block', mb: 1 }}>
                              Proposed Outcomes
                            </Typography>
                            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                              {aiProposal.outcomes.map((out) => (
                                <Chip key={out} label={out} size="small" color="primary" variant="outlined" />
                              ))}
                            </Stack>
                          </Box>

                          <Stack
                            direction="row"
                            justifyContent="flex-end"
                            spacing={1.5}
                            sx={{ pt: 2, borderTop: '1px solid var(--c-outline-variant)' }}
                          >
                            <Button variant="outlined" onClick={() => setEntryIntent('browse')} sx={{ borderRadius: '8px', fontWeight: 600 }}>
                              Switch Template
                            </Button>
                            <Button variant="contained" onClick={() => setEntryIntent('browse')} sx={{ borderRadius: '8px', fontWeight: 600 }}>
                              Confirm &amp; Review in Gallery
                            </Button>
                          </Stack>
                        </>
                      ) : (
                        <Box sx={{ p: 3, borderRadius: '8px', bgcolor: 'var(--c-surface-low)', border: '1px dashed var(--c-outline-variant)' }}>
                          <Typography variant="body2" sx={{ color: 'var(--c-on-surface-variant)' }}>
                            Describe your application on the left and click <strong>Analyze &amp; Propose</strong>. Cerulea AI will recommend the best track, starting template, and outcomes here.
                          </Typography>
                        </Box>
                      )}
                    </Paper>
                  </Box>
                )}

                {(entryIntent === 'browse' || entryIntent === 'compare') && (
                  <Stack spacing={3} pb={4}>
                    {/* Screen 6: Search + Filters + Category Pills */}
                    <Paper
                      variant="outlined"
                      sx={{
                        p: 2.5,
                        borderRadius: '12px',
                        bgcolor: 'var(--c-surface-lowest)',
                        borderColor: 'var(--c-outline-variant)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 2,
                      }}
                    >
                      <Box
                        sx={{
                          display: 'grid',
                          gridTemplateColumns: { xs: '1fr', md: '6fr 3fr 3fr' },
                          gap: 2,
                        }}
                      >
                        <TextField
                          placeholder="Search templates (e.g., permits, supply chain, royalty)..."
                          size="small"
                          fullWidth
                          value={search}
                          onChange={(e) => setSearch(e.target.value)}
                          InputProps={{ startAdornment: <SearchIcon sx={{ mr: 1, color: 'var(--c-on-surface-variant)' }} /> }}
                        />
                        <FormControl size="small" fullWidth>
                          <InputLabel>Area</InputLabel>
                          <Select label="Area" value={areaFilter} onChange={(e) => setAreaFilter(e.target.value)}>
                            {areas.map((a) => (
                              <MenuItem key={a} value={a}>{a === 'All' ? 'All Areas' : a}</MenuItem>
                            ))}
                          </Select>
                        </FormControl>
                        {activeDivision !== 'govt' && (
                          <FormControl size="small" fullWidth>
                            <InputLabel>Network</InputLabel>
                            <Select label="Network" value={networkFilter} onChange={(e) => setNetworkFilter(e.target.value as any)}>
                              <MenuItem value="all">All Networks</MenuItem>
                              <MenuItem value="public">Public dApp</MenuItem>
                              <MenuItem value="private">Private Blockchain</MenuItem>
                            </Select>
                          </FormControl>
                        )}
                      </Box>

                      <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                        {categories.map((c) => {
                          const active = categoryFilter === c;
                          return (
                            <Button
                              key={c}
                              size="small"
                              onClick={() => setCategoryFilter(c)}
                              sx={{
                                px: 1.75,
                                py: 0.5,
                                borderRadius: '9999px',
                                fontSize: '0.75rem',
                                fontWeight: 600,
                                bgcolor: active ? 'var(--c-primary)' : 'var(--c-surface-container)',
                                color: active ? 'var(--c-on-primary)' : 'var(--c-on-surface)',
                                '&:hover': {
                                  bgcolor: active ? 'var(--c-primary)' : 'var(--c-surface-high)',
                                },
                              }}
                            >
                              {c === 'All' ? 'All Categories' : c}
                            </Button>
                          );
                        })}
                      </Stack>
                    </Paper>

                    {/* Screen 6: Two-Column Template Grid */}
                    <Box
                      sx={{
                        display: 'grid',
                        gridTemplateColumns: { xs: '1fr', md: 'repeat(2, 1fr)' },
                        gap: 3,
                        alignItems: 'stretch',
                      }}
                    >
                      {filteredTemplates.map((t) => {
                        const isSelected = selectedTemplate === t.id;
                        const diffLabel = t.difficulty || 'Standard';
                        const diffColors =
                          diffLabel === 'Starter'
                            ? { bg: '#145D00', fg: '#FFFFFF' }
                            : diffLabel === 'Advanced'
                            ? { bg: '#FFDAD6', fg: '#93000A' }
                            : { bg: '#FFCF20', fg: '#231A00' };
                        const netLabel =
                          t.projectType === 'blockchain' ? 'Private Blockchain' : 'Public dApp';

                        return (
                          <Paper
                            key={t.id}
                            variant="outlined"
                            onClick={() => selectTemplate(t)}
                            sx={{
                              p: 3,
                              borderRadius: '12px',
                              bgcolor: 'var(--c-surface-lowest)',
                              border: isSelected ? '2px solid var(--c-primary)' : '1px solid var(--c-outline-variant)',
                              display: 'flex',
                              flexDirection: 'column',
                              justifyContent: 'space-between',
                              gap: 2.5,
                              cursor: 'pointer',
                              opacity: t.gated ? 0.85 : 1,
                              transition: 'border-color 120ms ease-out',
                              '&:hover': { borderColor: 'var(--c-primary)' },
                            }}
                          >
                            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
                              <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1}>
                                <Stack direction="row" spacing={0.75} alignItems="center" flexWrap="wrap">
                                  <Box
                                    component="span"
                                    sx={{
                                      px: 1.25,
                                      py: 0.35,
                                      borderRadius: '9999px',
                                      bgcolor: diffColors.bg,
                                      color: diffColors.fg,
                                      fontSize: '0.6875rem',
                                      fontWeight: 600,
                                    }}
                                  >
                                    {diffLabel}
                                  </Box>
                                  <Box
                                    component="span"
                                    sx={{
                                      px: 1.25,
                                      py: 0.35,
                                      borderRadius: '6px',
                                      bgcolor: 'var(--c-surface-container)',
                                      color: 'var(--c-on-surface)',
                                      fontSize: '0.6875rem',
                                      fontWeight: 600,
                                    }}
                                  >
                                    {netLabel}
                                  </Box>
                                  {t.gated && (
                                    <Chip
                                      icon={<LockOutlinedIcon sx={{ fontSize: 13 }} />}
                                      label="Sales-Gated"
                                      size="small"
                                      sx={{ height: 22, fontSize: '0.6875rem', fontWeight: 600 }}
                                    />
                                  )}
                                </Stack>

                                <Stack
                                  direction="row"
                                  spacing={0.5}
                                  alignItems="center"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    toggleCompareTemplate(t.id);
                                  }}
                                >
                                  <Checkbox
                                    size="small"
                                    checked={compareIds.includes(t.id)}
                                    sx={{ p: 0.25 }}
                                    inputProps={{ 'aria-label': `Compare ${t.title}` }}
                                  />
                                  <Typography variant="caption" sx={{ fontWeight: 600 }}>Compare</Typography>
                                </Stack>
                              </Stack>

                              <Typography variant="h6" sx={{ fontFamily: '"Red Hat Text", sans-serif', fontWeight: 600 }}>
                                {t.title}
                              </Typography>
                              <Typography variant="body2" sx={{ color: 'var(--c-on-surface-variant)', lineHeight: 1.55 }}>
                                {t.description}
                              </Typography>
                            </Box>

                            <Stack
                              direction="row"
                              justifyContent="space-between"
                              alignItems="center"
                              sx={{ pt: 2, borderTop: '1px solid var(--c-outline-variant)' }}
                            >
                              <Typography variant="caption" sx={{ color: 'var(--c-on-surface-variant)' }}>
                                {(t.preinstalledModules || []).length} modules · {t.area || t.category}
                              </Typography>
                              {!t.gated ? (
                                <Button
                                  size="small"
                                  variant="contained"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    selectTemplate(t);
                                    setStudioState({ templateId: t.id });
                                    setPhase('questions');
                                  }}
                                  sx={{ borderRadius: '8px', fontWeight: 600, px: 2 }}
                                >
                                  Use Template
                                </Button>
                              ) : (
                                <Button
                                  size="small"
                                  variant="outlined"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    selectTemplate(t);
                                  }}
                                  sx={{ borderRadius: '8px', fontWeight: 600 }}
                                >
                                  Request Access
                                </Button>
                              )}
                            </Stack>
                          </Paper>
                        );
                      })}
                    </Box>

                    {/* Screen 6: Side-by-Side Comparison Matrix */}
                    {(entryIntent === 'compare' || compareIds.length >= 2) && (
                      <Paper
                        variant="outlined"
                        sx={{
                          p: 3,
                          borderRadius: '12px',
                          bgcolor: 'var(--c-surface-lowest)',
                          borderColor: 'var(--c-outline-variant)',
                          overflowX: 'auto',
                        }}
                      >
                        <Stack direction="row" justifyContent="space-between" alignItems="center" mb={2}>
                          <Typography variant="subtitle1" sx={{ fontFamily: '"Red Hat Text", sans-serif', fontWeight: 700 }}>
                            Side-by-Side Comparison ({compareIds.length} Selected)
                          </Typography>
                          <Typography variant="caption" sx={{ color: 'var(--c-primary)', fontWeight: 600 }}>
                            Select 2–3 templates above
                          </Typography>
                        </Stack>
                        {(() => {
                          const compared =
                            compareIds.length >= 2
                              ? templates.filter((t) => compareIds.includes(t.id))
                              : filteredTemplates.slice(0, 3);
                          const allMods = Array.from(
                            new Set(compared.flatMap((t) => t.preinstalledModules || [])),
                          );
                          if (compared.length < 2) {
                            return <Typography variant="body2" sx={{ color: 'var(--c-on-surface-variant)' }}>Select at least 2 templates to compare.</Typography>;
                          }
                          return (
                            <Table size="small">
                              <TableHead>
                                <TableRow>
                                  <TableCell sx={{ fontWeight: 600, color: 'var(--c-on-surface-variant)' }}>Attribute / Module</TableCell>
                                  {compared.map((t) => (
                                    <TableCell key={t.id} sx={{ fontFamily: '"Red Hat Text", sans-serif', fontWeight: 700 }}>
                                      {t.title}
                                    </TableCell>
                                  ))}
                                </TableRow>
                              </TableHead>
                              <TableBody>
                                <TableRow>
                                  <TableCell sx={{ fontWeight: 600 }}>Difficulty</TableCell>
                                  {compared.map((t) => (
                                    <TableCell key={t.id}>{t.difficulty || 'Standard'}</TableCell>
                                  ))}
                                </TableRow>
                                <TableRow>
                                  <TableCell sx={{ fontWeight: 600 }}>Network Posture</TableCell>
                                  {compared.map((t) => (
                                    <TableCell key={t.id}>{t.projectType === 'blockchain' ? 'Private Blockchain' : 'Public dApp'}</TableCell>
                                  ))}
                                </TableRow>
                                {allMods.map((mod) => (
                                  <TableRow key={mod}>
                                    <TableCell sx={{ fontFamily: '"Source Code Pro", monospace', fontSize: '0.78rem' }}>{mod}</TableCell>
                                    {compared.map((t) => (
                                      <TableCell key={t.id}>
                                        {(t.preinstalledModules || []).includes(mod) ? 'Included' : '—'}
                                      </TableCell>
                                    ))}
                                  </TableRow>
                                ))}
                              </TableBody>
                            </Table>
                          );
                        })()}
                      </Paper>
                    )}
                  </Stack>
                )}
             </Box>
           </Fade>
        )}

        {/* SCREEN 7: LEVEL 1 PLAIN-QUESTION FLOW (After template selection) */}
        {phase === 'questions' && (
          <Fade in mountOnEnter unmountOnExit timeout={300}>
            <Box sx={{ width: '100%', maxWidth: 820, px: { xs: 2, md: 4 }, pb: 4 }}>
              <Stack
                direction={{ xs: 'column', sm: 'row' }}
                alignItems={{ sm: 'center' }}
                justifyContent="space-between"
                spacing={1.5}
                sx={{
                  pb: 2,
                  mb: 3,
                  borderBottom: '1px solid var(--c-outline-variant)',
                }}
              >
                <Stack direction="row" alignItems="center" spacing={1.5}>
                  <Typography variant="h5" sx={{ fontFamily: '"Red Hat Text", sans-serif', fontWeight: 700 }}>
                    Quick Posture Questions
                  </Typography>
                  <Chip
                    label="Template Mode"
                    size="small"
                    sx={{
                      bgcolor: '#145D00',
                      color: '#FFFFFF',
                      fontWeight: 600,
                      fontSize: '0.7rem',
                    }}
                  />
                </Stack>
              </Stack>

              <Typography variant="body1" sx={{ color: 'var(--c-on-surface-variant)', mb: 3 }}>
                Answer three everyday questions about how your team works. When you finish, we configure your workspace automatically.
              </Typography>

              <Stack spacing={3}>
                {/* Question 1 */}
                <Paper
                  component="fieldset"
                  variant="outlined"
                  sx={{
                    p: 3,
                    borderRadius: '12px',
                    bgcolor: 'var(--c-surface-lowest)',
                    borderColor: 'var(--c-outline-variant)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 1.5,
                  }}
                >
                  <Typography component="legend" variant="subtitle1" sx={{ fontFamily: '"Red Hat Text", sans-serif', fontWeight: 600, px: 0.5 }}>
                    1. Who should be able to view your records?
                  </Typography>
                  {[
                    {
                      value: 'public_portal' as const,
                      title: 'Public verification portal + staff workspace',
                      desc: 'Anyone can check if a record is valid; only staff can edit or upload files.',
                    },
                    {
                      value: 'private_org' as const,
                      title: 'Only invited staff and partner organizations',
                      desc: 'All records stay private inside your approved workspace members.',
                    },
                  ].map((opt) => {
                    const selected = postureAnswers.visibility === opt.value;
                    return (
                      <Box
                        key={opt.value}
                        onClick={() => setPostureAnswers((p) => ({ ...p, visibility: opt.value }))}
                        sx={{
                          p: 2,
                          borderRadius: '8px',
                          cursor: 'pointer',
                          bgcolor: selected ? 'var(--c-surface-low)' : 'transparent',
                          border: selected ? '1px solid #004AAD' : '1px solid var(--c-outline-variant)',
                          display: 'flex',
                          alignItems: 'flex-start',
                          gap: 1.5,
                        }}
                      >
                        <input
                          type="radio"
                          name="posture-q1"
                          checked={selected}
                          onChange={() => setPostureAnswers((p) => ({ ...p, visibility: opt.value }))}
                          style={{ marginTop: 4 }}
                        />
                        <Box>
                          <Typography variant="subtitle2" fontWeight={600}>{opt.title}</Typography>
                          <Typography variant="body2" sx={{ color: 'var(--c-on-surface-variant)', fontSize: '0.8125rem' }}>
                            {opt.desc}
                          </Typography>
                        </Box>
                      </Box>
                    );
                  })}
                </Paper>

                {/* Question 2 */}
                <Paper
                  component="fieldset"
                  variant="outlined"
                  sx={{
                    p: 3,
                    borderRadius: '12px',
                    bgcolor: 'var(--c-surface-lowest)',
                    borderColor: 'var(--c-outline-variant)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 1.5,
                  }}
                >
                  <Typography component="legend" variant="subtitle1" sx={{ fontFamily: '"Red Hat Text", sans-serif', fontWeight: 600, px: 0.5 }}>
                    2. Do records include personal or confidential documents?
                  </Typography>
                  {[
                    {
                      value: 'encrypted' as const,
                      title: 'Yes, keep files private and encrypted',
                      desc: 'Uploaded files and applicant details are encrypted and hidden from public view.',
                    },
                    {
                      value: 'public_ref' as const,
                      title: 'No, standard public reference data',
                      desc: 'Only non-sensitive reference numbers and status dates are stored.',
                    },
                  ].map((opt) => {
                    const selected = postureAnswers.confidential === opt.value;
                    return (
                      <Box
                        key={opt.value}
                        onClick={() => setPostureAnswers((p) => ({ ...p, confidential: opt.value }))}
                        sx={{
                          p: 2,
                          borderRadius: '8px',
                          cursor: 'pointer',
                          bgcolor: selected ? 'var(--c-surface-low)' : 'transparent',
                          border: selected ? '1px solid #004AAD' : '1px solid var(--c-outline-variant)',
                          display: 'flex',
                          alignItems: 'flex-start',
                          gap: 1.5,
                        }}
                      >
                        <input
                          type="radio"
                          name="posture-q2"
                          checked={selected}
                          onChange={() => setPostureAnswers((p) => ({ ...p, confidential: opt.value }))}
                          style={{ marginTop: 4 }}
                        />
                        <Box>
                          <Typography variant="subtitle2" fontWeight={600}>{opt.title}</Typography>
                          <Typography variant="body2" sx={{ color: 'var(--c-on-surface-variant)', fontSize: '0.8125rem' }}>
                            {opt.desc}
                          </Typography>
                        </Box>
                      </Box>
                    );
                  })}
                </Paper>

                {/* Question 3 */}
                <Paper
                  component="fieldset"
                  variant="outlined"
                  sx={{
                    p: 3,
                    borderRadius: '12px',
                    bgcolor: 'var(--c-surface-lowest)',
                    borderColor: 'var(--c-outline-variant)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 1.5,
                  }}
                >
                  <Typography component="legend" variant="subtitle1" sx={{ fontFamily: '"Red Hat Text", sans-serif', fontWeight: 600, px: 0.5 }}>
                    3. How should important changes be approved?
                  </Typography>
                  {[
                    {
                      value: 'two_person' as const,
                      title: 'Require two-person or department sign-off',
                      desc: 'Prevents accidental approvals by requiring a second reviewer.',
                    },
                    {
                      value: 'single_admin' as const,
                      title: 'Single administrator approval',
                      desc: 'Fastest workflow for small teams with one designated lead.',
                    },
                  ].map((opt) => {
                    const selected = postureAnswers.approval === opt.value;
                    return (
                      <Box
                        key={opt.value}
                        onClick={() => setPostureAnswers((p) => ({ ...p, approval: opt.value }))}
                        sx={{
                          p: 2,
                          borderRadius: '8px',
                          cursor: 'pointer',
                          bgcolor: selected ? 'var(--c-surface-low)' : 'transparent',
                          border: selected ? '1px solid #004AAD' : '1px solid var(--c-outline-variant)',
                          display: 'flex',
                          alignItems: 'flex-start',
                          gap: 1.5,
                        }}
                      >
                        <input
                          type="radio"
                          name="posture-q3"
                          checked={selected}
                          onChange={() => setPostureAnswers((p) => ({ ...p, approval: opt.value }))}
                          style={{ marginTop: 4 }}
                        />
                        <Box>
                          <Typography variant="subtitle2" fontWeight={600}>{opt.title}</Typography>
                          <Typography variant="body2" sx={{ color: 'var(--c-on-surface-variant)', fontSize: '0.8125rem' }}>
                            {opt.desc}
                          </Typography>
                        </Box>
                      </Box>
                    );
                  })}
                </Paper>
              </Stack>

              <Stack
                direction="row"
                justifyContent="space-between"
                alignItems="center"
                sx={{ mt: 4, pt: 2.5, borderTop: '1px solid var(--c-outline-variant)' }}
              >
                <Button
                  variant="outlined"
                  onClick={() => setPhase('gallery')}
                  sx={{ borderRadius: '8px', fontWeight: 600 }}
                >
                  Back to Templates
                </Button>
                <Button
                  variant="contained"
                  endIcon={<ArrowForwardIcon />}
                  onClick={() => {
                    setStudioState({
                      dcfAnswers: {
                        participantTrust: postureAnswers.visibility === 'private_org' ? 'permissioned' : 'consortium',
                        auditability: postureAnswers.confidential === 'encrypted' ? 'selective' : 'public',
                        upgradeControl: postureAnswers.approval === 'two_person' ? 'council' : 'admin',
                        finalityTarget: 'fast',
                        throughputProfile: 'balanced',
                      },
                    });
                    setPhase('details');
                  }}
                  sx={{ borderRadius: '8px', fontWeight: 600 }}
                >
                  Continue to Project Setup
                </Button>
              </Stack>
            </Box>
          </Fade>
        )}

        {/* SCREEN 8: STEP 1 — FOUNDATION (Project Details & Network Properties) */}
        {phase === 'details' && (
           <Fade in mountOnEnter unmountOnExit timeout={300}>
             <Box sx={{ width: '100%', maxWidth: 1100, px: { xs: 2, md: 4 }, pb: 4, display: 'flex', flexDirection: 'column', gap: 3 }}>
                <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap">
                  <Typography variant="h4" sx={{ fontFamily: '"Red Hat Text", sans-serif', fontWeight: 700 }}>
                    Step 1: Foundation
                  </Typography>
                  <Chip
                    label={activeDivision === 'govt' ? 'Government Division' : activeDivision === 'enterprise' ? 'Enterprise Division' : 'dApps Division'}
                    size="small"
                    sx={{
                      bgcolor: activeDivision === 'govt' ? '#145D00' : activeDivision === 'enterprise' ? '#FFCF20' : '#004AAD',
                      color: activeDivision === 'enterprise' ? '#231A00' : '#FFFFFF',
                      fontWeight: 600,
                      fontSize: '0.7rem',
                    }}
                  />
                </Stack>

                {/* 1. Visibility & Port Mode */}
                <Box>
                  <Typography variant="subtitle1" sx={{ fontFamily: '"Red Hat Text", sans-serif', fontWeight: 700, mb: 0.5 }}>
                    1. Visibility &amp; Port Mode
                  </Typography>
                  <Typography variant="body2" sx={{ color: 'var(--c-on-surface-variant)', mb: 2 }}>
                    Choose who can read your ledger and whether to connect to an existing network or provision a dedicated chain.
                  </Typography>
                  <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: 2 }}>
                    <Paper
                      variant="outlined"
                      onClick={() => {
                        setLegacyMode('connect');
                        setDappPrivateOption(false);
                      }}
                      sx={{
                        p: 2.5,
                        borderRadius: '12px',
                        cursor: 'pointer',
                        bgcolor: legacyMode !== 'port' ? 'var(--c-surface-low)' : 'var(--c-surface-lowest)',
                        border: legacyMode !== 'port' ? '2px solid var(--c-primary)' : '1px solid var(--c-outline-variant)',
                      }}
                    >
                      <Stack direction="row" justifyContent="space-between" alignItems="center" mb={0.75}>
                        <Typography variant="subtitle2" sx={{ fontFamily: '"Red Hat Text", sans-serif', fontWeight: 700 }}>
                          Connect
                        </Typography>
                        {legacyMode !== 'port' && <CheckCircleIcon color="primary" fontSize="small" />}
                      </Stack>
                      <Typography variant="body2" sx={{ color: 'var(--c-on-surface-variant)', fontSize: '0.8125rem' }}>
                        Attach your application to an existing public or consortium network without managing validators.
                      </Typography>
                    </Paper>

                    <Paper
                      variant="outlined"
                      onClick={() => {
                        setLegacyMode('port');
                        setDappPrivateOption(true);
                      }}
                      sx={{
                        p: 2.5,
                        borderRadius: '12px',
                        cursor: 'pointer',
                        bgcolor: legacyMode === 'port' ? 'var(--c-surface-low)' : 'var(--c-surface-lowest)',
                        border: legacyMode === 'port' ? '2px solid var(--c-primary)' : '1px solid var(--c-outline-variant)',
                      }}
                    >
                      <Stack direction="row" justifyContent="space-between" alignItems="center" mb={0.75}>
                        <Typography variant="subtitle2" sx={{ fontFamily: '"Red Hat Text", sans-serif', fontWeight: 700 }}>
                          Full Port
                        </Typography>
                        {legacyMode === 'port' && <CheckCircleIcon color="primary" fontSize="small" />}
                      </Stack>
                      <Typography variant="body2" sx={{ color: 'var(--c-on-surface-variant)', fontSize: '0.8125rem' }}>
                        Provision a sovereign private blockchain with custom block timing, retention, and validator quorum.
                      </Typography>
                    </Paper>
                  </Box>
                </Box>

                {/* 12-column split: Project Details (7 cols) + Network Properties (5 cols) */}
                <Box
                  sx={{
                    display: 'grid',
                    gridTemplateColumns: { xs: '1fr', lg: '7fr 5fr' },
                    gap: 3,
                    alignItems: 'start',
                  }}
                >
                  {/* 2. Project Details (7 cols) */}
                  <Paper
                    variant="outlined"
                    sx={{
                      p: 3,
                      borderRadius: '12px',
                      bgcolor: 'var(--c-surface-lowest)',
                      borderColor: 'var(--c-outline-variant)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 2.5,
                    }}
                  >
                    <Typography variant="subtitle1" sx={{ fontFamily: '"Red Hat Text", sans-serif', fontWeight: 700 }}>
                      2. Project Details
                    </Typography>
                    <TextField
                      label="Project Name"
                      fullWidth
                      value={name}
                      onChange={(e) => {
                        setName(e.target.value);
                        setNameDirty(true);
                        if (!slugDirty) setSlug(slugify(e.target.value));
                      }}
                      error={name.length > 0 && name.trim().length < 3}
                      helperText={name.length > 0 && name.trim().length < 3 ? 'Project name must be at least 3 characters.' : 'Human-readable name displayed across Studio and portals.'}
                    />
                    <TextField
                      label="Project Slug"
                      fullWidth
                      value={slug}
                      onChange={(e) => { setSlug(e.target.value); setSlugDirty(true); }}
                      helperText={`Deployed address: cerulea.studio/${slug || 'your-project'}`}
                      InputProps={{ sx: { fontFamily: '"Source Code Pro", monospace' } }}
                    />
                    <Box>
                      <Stack direction="row" alignItems="center" justifyContent="space-between" mb={0.75}>
                        <InputLabel sx={{ fontSize: '0.8125rem', fontWeight: 600 }}>Workspace</InputLabel>
                        <Button size="small" onClick={() => { setWsDialogOpen(true); setWsNewName(''); }} startIcon={<AddIcon />}>
                          New workspace
                        </Button>
                      </Stack>
                      <Select fullWidth size="small" value={wsId} onChange={e => { setWsId(e.target.value); setStudioState({ workspaceId: e.target.value }); }} displayEmpty MenuProps={OPAQUE_MENU_PROPS as any}>
                        <MenuItem value="">Personal Workspace</MenuItem>
                        {workspaces.map(w => <MenuItem key={w.id} value={w.id}>{w.name}</MenuItem>)}
                      </Select>
                    </Box>
                    <TextField
                      label="Description"
                      multiline
                      rows={3}
                      fullWidth
                      value={description}
                      onChange={(e) => { setDescription(e.target.value); setDescriptionDirty(true); }}
                      placeholder="Plain summary included in your Deployment Manifest and audit exports..."
                    />
                  </Paper>

                  {/* 3. Network Properties (5 cols) */}
                  <Paper
                    variant="outlined"
                    sx={{
                      p: 3,
                      borderRadius: '12px',
                      bgcolor: 'var(--c-surface-container)',
                      borderColor: 'var(--c-outline-variant)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 2.5,
                    }}
                  >
                    <Stack direction="row" justifyContent="space-between" alignItems="center">
                      <Typography variant="subtitle1" sx={{ fontFamily: '"Red Hat Text", sans-serif', fontWeight: 700 }}>
                        3. Network Properties
                      </Typography>
                      <DnsIcon sx={{ color: 'var(--c-primary)', fontSize: 20 }} />
                    </Stack>

                    {dType === 'dapp'
                      ? <DappDetails value={dappDetails} onChange={setDappDetails} />
                      : <ChainDetails value={chainDetails} onChange={setChainDetails} />
                    }

                    <FormControl fullWidth size="small">
                      <InputLabel id="execution-substrate-label">Execution target</InputLabel>
                      <Select
                        labelId="execution-substrate-label"
                        label="Execution target"
                        value={substrate}
                        onChange={(event) => setSubstrate(event.target.value as 'native' | 'wasm' | 'evm')}
                        MenuProps={OPAQUE_MENU_PROPS as any}
                      >
                        <MenuItem value="native">Native runtime</MenuItem>
                        <MenuItem value="wasm">WebAssembly</MenuItem>
                        <MenuItem value="evm">EVM</MenuItem>
                      </Select>
                    </FormControl>

                    {selectedModules.length > 0 && (
                      <Box sx={{ mt: 2 }}>
                        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1 }}>
                          Advanced: Per-module execution substrate overrides (BLP-031)
                        </Typography>
                        <Stack spacing={1}>
                          {selectedModules.map((modId) => (
                            <FormControl key={modId} fullWidth size="small">
                              <InputLabel id={`module-substrate-${modId}`}>{modId}</InputLabel>
                              <Select
                                labelId={`module-substrate-${modId}`}
                                label={modId}
                                value={moduleSubstrates[modId] ?? 'inherit'}
                                onChange={(event) => {
                                  const val = event.target.value as 'inherit' | 'native' | 'wasm' | 'evm';
                                  setModuleSubstrates((prev) => {
                                    const next = { ...prev };
                                    if (val === 'inherit') delete next[modId];
                                    else next[modId] = val;
                                    return next;
                                  });
                                }}
                                MenuProps={OPAQUE_MENU_PROPS as any}
                              >
                                <MenuItem value="inherit">Inherit project target ({substrate})</MenuItem>
                                <MenuItem value="native">Native runtime</MenuItem>
                                <MenuItem value="wasm">WebAssembly</MenuItem>
                                <MenuItem value="evm">EVM</MenuItem>
                              </Select>
                            </FormControl>
                          ))}
                        </Stack>
                      </Box>
                    )}
                  </Paper>
                </Box>
             </Box>
           </Fade>
        )}

      </Box>

      {/* FOOTER DOCK (Separate Flex Item - Cannot Overlap) */}
      {phase !== 'choose-type' && phase !== 'questions' && (
         <Box sx={{ height: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
           <FloatingIsland elevation={4}>
              <Tooltip title="Back">
                <span>
                   <IconButton
                      onClick={() => setPhase(prev => prev === 'details' ? (selectedTemplate ? 'questions' : 'gallery') : 'choose-type')}
                      sx={{ border: '1px solid', borderColor: 'divider' }}
                   >
                      <ArrowBackIcon />
                   </IconButton>
                </span>
              </Tooltip>

              <Divider orientation="vertical" flexItem sx={{ height: 20, my: 'auto' }} />

              {phase === 'gallery' && (
                 <Button variant="contained" disabled={!selectedTemplate} onClick={onConfirmTemplate} endIcon={<ArrowForwardIcon />} sx={{ borderRadius: 100, px: 3, fontWeight: 700 }}>
                    Configure
                 </Button>
              )}

              {phase === 'details' && (
                 <Button variant="contained" disabled={!name || name.trim().length < 3 || !slug} onClick={onInitialize} color="primary" sx={{ borderRadius: 100, px: 4, fontWeight: 700 }}>
                    Initialize Project
                 </Button>
              )}
           </FloatingIsland>
         </Box>
      )}

      {/* --- Dialogs --- */}
      <Dialog open={wsDialogOpen} onClose={() => setWsDialogOpen(false)} PaperProps={{ sx: { borderRadius: 3, p: 1 } }}>
         <DialogTitle>New Workspace</DialogTitle>
         <DialogContent>
            <Stack spacing={2} sx={{ mt: 1, minWidth: 300 }}>
              <TextField autoFocus label="Name" fullWidth value={wsNewName} onChange={e => setWsNewName(e.target.value)} />
              <FormControl fullWidth size="small">
                <InputLabel>Workspace Type</InputLabel>
                <Select
                  label="Workspace Type"
                  value={wsNewKind}
                  onChange={(e) => setWsNewKind(e.target.value as 'personal' | 'team')}
                >
                  <MenuItem value="personal">Personal</MenuItem>
                  <MenuItem value="team">Team</MenuItem>
                </Select>
              </FormControl>
            </Stack>
         </DialogContent>
         <DialogActions>
            <Button onClick={() => setWsDialogOpen(false)}>Cancel</Button>
            <Button variant="contained" onClick={createWorkspace}>Create</Button>
         </DialogActions>
      </Dialog>
    </Box>
  );
}

/* ---------------- Sub-Forms ---------------- */
function DappDetails({ value, onChange }: { value: any, onChange: (v: any) => void }) {
   const [privateChains, setPrivateChains] = React.useState<Array<{ id: string; name: string; rpcUrl: string }>>([]);
   React.useEffect(() => {
      fetch('/api/projects')
         .then((r) => (r.ok ? r.json() : null))
         .then((data) => {
            const list = Array.isArray(data?.projects) ? data.projects : [];
            const found: Array<{ id: string; name: string; rpcUrl: string }> = [];
            for (const p of list) {
               if (p.projectType === 'blockchain') {
                  let state: any = {};
                  let blueprint: any = p.blueprint || {};
                  try { if (p.buildStateJson) state = JSON.parse(p.buildStateJson); } catch {}
                  try { if (p.blueprintJson) blueprint = JSON.parse(p.blueprintJson); } catch {}
                  const rpcUrl = state.chainDeployment
                     ? state.chainDeployment.status === 'active' ? state.chainDeployment.rpcUrl : null
                     : blueprint.rpcUrl;
                  if (typeof rpcUrl === 'string' && rpcUrl) {
                     found.push({ id: p.id, name: p.name, rpcUrl });
                  }
               }
            }
            setPrivateChains(found);
         })
         .catch(() => {});
   }, []);

   return (
      <Stack spacing={4}>
         <FormControl fullWidth>
            <InputLabel>Target Network</InputLabel>
            <Select value={value.network} label="Target Network" onChange={e => onChange({...value, network: e.target.value})} MenuProps={OPAQUE_MENU_PROPS as any}>
               <MenuItem value="cerulea-public">Cerulea Public-Access Chain</MenuItem>
               {privateChains.map((c) => (
                  <MenuItem key={c.id} value={c.rpcUrl}>
                     Private Chain: {c.name} ({c.rpcUrl})
                  </MenuItem>
               ))}
            </Select>
         </FormControl>
      </Stack>
   );
}

function ChainDetails({ value, onChange }: { value: any; onChange: (v: any) => void }) {
   const blockInterval = Number(value.blockIntervalMs ?? 6000);
   const blockIntervalOut = blockInterval < 500 || blockInterval > 30000;

   const retention = Number(value.historyRetentionBlocks ?? 10000);
   const retentionOut = retention < 256 || retention > 10000000;

   const validators = Number(value.initialValidators ?? 4);
   const validatorsOut = validators < 4 || validators > 200;

   return (
      <Stack spacing={3}>
         <Box>
            <TextField
              type="number"
              label="Block Interval (ms)"
              fullWidth
              value={value.blockIntervalMs ?? 6000}
              onChange={(e) => onChange({ ...value, blockIntervalMs: Number(e.target.value) })}
              error={blockIntervalOut}
            />
            <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.5 }}>
              Sets how often a new block is authored (bounds: 500 – 30,000 ms). Without a valid interval, authoring cadence stalls or floods the network.
            </Typography>
            {blockIntervalOut && (
              <Stack direction="row" spacing={1} alignItems="center" mt={0.5}>
                <Typography variant="caption" color="error">Value is outside 500 – 30,000 ms.</Typography>
                <Button size="small" onClick={() => onChange({ ...value, blockIntervalMs: Math.min(30000, Math.max(500, blockInterval || 6000)) })}>
                  Fix to bounds
                </Button>
              </Stack>
            )}
         </Box>

         <Box>
            <TextField
              type="number"
              label="History Retention (blocks)"
              fullWidth
              value={value.historyRetentionBlocks ?? 10000}
              onChange={(e) => onChange({ ...value, historyRetentionBlocks: Number(e.target.value) })}
              error={retentionOut}
            />
            <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.5 }}>
              Sets how many blocks of state history nodes keep (bounds: 256 – 10,000,000). Without enough retention, custody challenges and historical proofs fail.
            </Typography>
            {retentionOut && (
              <Stack direction="row" spacing={1} alignItems="center" mt={0.5}>
                <Typography variant="caption" color="error">Value is outside 256 – 10,000,000 blocks.</Typography>
                <Button size="small" onClick={() => onChange({ ...value, historyRetentionBlocks: Math.min(10000000, Math.max(256, retention || 10000)) })}>
                  Fix to bounds
                </Button>
              </Stack>
            )}
         </Box>

         <Box>
            <TextField
              type="number"
              label="Validator Count"
              fullWidth
              value={value.initialValidators ?? 4}
              onChange={(e) => onChange({ ...value, initialValidators: Number(e.target.value) })}
              error={validatorsOut}
            />
            <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.5 }}>
              Sets the number of validators participating in the Dynamic Consensus Framework (bounds: 4 – 200). Fewer than four validators breaks Byzantine fault tolerance.
            </Typography>
            {validatorsOut && (
              <Stack direction="row" spacing={1} alignItems="center" mt={0.5}>
                <Typography variant="caption" color="error">Value is outside 4 – 200 validators.</Typography>
                <Button size="small" onClick={() => onChange({ ...value, initialValidators: Math.min(200, Math.max(4, validators || 4)) })}>
                  Fix to bounds
                </Button>
              </Stack>
            )}
         </Box>

         <FormControl fullWidth>
            <InputLabel>Region</InputLabel>
            <Select
              value={value.region || 'apac-south'}
              label="Region"
              onChange={e => onChange({ ...value, region: e.target.value })}
              MenuProps={OPAQUE_MENU_PROPS as any}
            >
               <MenuItem value="apac-south">APAC South</MenuItem>
               <MenuItem value="us-east">US East</MenuItem>
               <MenuItem value="eu-west">EU West</MenuItem>
            </Select>
         </FormControl>
      </Stack>
   );
}
