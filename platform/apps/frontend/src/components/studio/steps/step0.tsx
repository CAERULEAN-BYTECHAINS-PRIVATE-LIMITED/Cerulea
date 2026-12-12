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

type Step0Phase = 'choose-type' | 'dapps-visibility' | 'legacy-question' | 'gallery' | 'details';
type LegacyMode = 'none' | 'connect' | 'port';

/* ---------- Utils ---------- */
function slugify(raw: string) {
  return raw.toLowerCase().normalize('NFKD').replace(/[^\w\s-]+/g, '').trim().replace(/\s+/g, '-').replace(/-+/g, '-').slice(0, 60);
}

/* ---------- Styled Components ---------- */

// 1. The Floating Dock (Now behaves as a static footer item in flex)
const FloatingIsland = styled(Paper)(({ theme }) => ({
  background: theme.palette.mode === 'light' 
    ? 'rgba(255, 255, 255, 0.95)' 
    : 'rgba(20, 20, 23, 0.95)',
  backdropFilter: 'blur(16px) saturate(180%)',
  border: `1px solid ${theme.palette.divider}`,
  boxShadow: '0 20px 40px -8px rgba(0, 0, 0, 0.3)',
  borderRadius: 100,
  padding: '8px 24px',
  display: 'flex',
  alignItems: 'center',
  gap: 16,
  transition: 'all 0.3s ease',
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
  borderRadius: 32,
  background: theme.palette.mode === 'light' ? 'rgba(255,255,255,0.8)' : 'rgba(30,30,35,0.6)',
  backdropFilter: 'blur(12px)',
  border: `2px solid ${selected ? theme.palette.primary.main : 'transparent'}`,
  boxShadow: selected 
    ? `0 0 0 4px ${alpha(theme.palette.primary.main, 0.2)}` 
    : '0 24px 48px -12px rgba(0,0,0,0.1)',
  transition: 'all 0.3s ease',
  '&:hover': {
    transform: 'translateY(-8px)',
    boxShadow: '0 32px 64px -12px rgba(0,0,0,0.15)',
    borderColor: theme.palette.divider,
  }
}));

// 3. Phase 2: Stack Row (Wide, Vertical List)
const StackRow = styled(Paper, { shouldForwardProp: (p) => p !== 'selected' })<{ selected?: boolean }>(({ theme, selected }) => ({
  position: 'relative',
  padding: '20px 24px',
  borderRadius: 16,
  cursor: 'pointer',
  background: selected 
    ? alpha(theme.palette.primary.main, 0.04)
    : (theme.palette.mode === 'light' ? '#fff' : '#18181b'),
  border: `1px solid ${selected ? theme.palette.primary.main : theme.palette.divider}`,
  boxShadow: selected 
    ? `0 0 0 2px ${theme.palette.primary.main}` 
    : '0 2px 4px rgba(0,0,0,0.02)',
  transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
  display: 'flex',
  alignItems: 'center',
  gap: 24,
  '&:hover': {
    borderColor: theme.palette.primary.main,
    transform: 'translateX(4px)',
    boxShadow: '0 4px 12px rgba(0,0,0,0.05)',
  }
}));

// 4. Phase 3: Split Glass Panel
const SplitGlassPanel = styled(Paper)(({ theme }) => ({
  background: theme.palette.mode === 'light' 
    ? 'rgba(255, 255, 255, 0.95)' 
    : 'rgba(20, 20, 23, 0.95)',
  backdropFilter: 'blur(20px) saturate(180%)',
  border: `1px solid ${theme.palette.divider}`,
  boxShadow: '0 32px 64px -16px rgba(0, 0, 0, 0.4)',
  borderRadius: 24,
  overflow: 'hidden',
  display: 'flex',
  flexDirection: 'column',
  width: '100%',
  maxWidth: 1100,
  // FLEXIBLE HEIGHT: It will fill the available space in the flex container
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
  const { projectType, templateId, appMetadata, workspaceId, dcfAnswers, disclosureLevel, setStudioState, saveDraftToApi } = useStudio();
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
  const [entryIntent, setEntryIntent] = React.useState<'browse' | 'compare' | 'describe'>('browse');
  const [describePrompt, setDescribePrompt] = React.useState('');

  // Deep Config (STU-040: no token, decimals, gas, or agreement protocol fields)
  const [dappDetails, setDappDetails] = React.useState({
    network: 'cerulea-public',
  });
  const [chainDetails, setChainDetails] = React.useState({
    blockIntervalMs: 6000, historyRetentionBlocks: 10000, region: 'apac-south', initialValidators: 3,
  });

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
    setPhase('details');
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
          substrate: 'native',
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

  if (disclosureLevel === 'template' && (selectedTemplate || templateId)) {
    return (
      <Box sx={{ p: { xs: 2, md: 4 }, maxWidth: 760, mx: 'auto', width: '100%' }}>
        <Paper variant="outlined" sx={{ p: 4, borderRadius: 4 }}>
          <Typography variant="overline" color="primary" fontWeight={800}>
            LEVEL 1 · TEMPLATE POSTURE QUESTIONS
          </Typography>
          <Typography variant="h5" fontWeight={900} sx={{ mt: 0.5, mb: 1 }}>
            {activeTemplateObj?.title || appMetadata?.appName || 'Configure your template'}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
            Answer these plain-language questions from your template posture. Cerulea builds the underlying system and sends you directly to Deploy.
          </Typography>

          <Stack spacing={2.25}>
            <TextField
              label="What should your application be called?"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setNameDirty(true);
              }}
              fullWidth
            />
            <TextField
              label="Who will use this system?"
              value={templatePostureAnswers.audience}
              onChange={(e) => setTemplatePostureAnswers((p) => ({ ...p, audience: e.target.value }))}
              fullWidth
            />
            <TextField
              select
              label="Who should be able to access records?"
              value={templatePostureAnswers.accessModel}
              onChange={(e) => setTemplatePostureAnswers((p) => ({ ...p, accessModel: e.target.value }))}
              fullWidth
            >
              <MenuItem value="Public read, authenticated write">Public read, authenticated write</MenuItem>
              <MenuItem value="Authenticated accounts">Authenticated accounts only</MenuItem>
              <MenuItem value="Role-restricted internal team">Role-restricted internal team</MenuItem>
            </TextField>
            <TextField
              select
              label="How should users be notified?"
              value={templatePostureAnswers.notifications}
              onChange={(e) => setTemplatePostureAnswers((p) => ({ ...p, notifications: e.target.value }))}
              fullWidth
            >
              <MenuItem value="Email receipts">Email receipts</MenuItem>
              <MenuItem value="In-app alerts only">In-app alerts only</MenuItem>
              <MenuItem value="Email and webhook notifications">Email and webhook notifications</MenuItem>
            </TextField>
            <TextField
              select
              label="How should policy decisions be approved?"
              value={templatePostureAnswers.approvalSpeed}
              onChange={(e) => setTemplatePostureAnswers((p) => ({ ...p, approvalSpeed: e.target.value }))}
              fullWidth
            >
              <MenuItem value="Fast (51% routine)">Fast (51% routine)</MenuItem>
              <MenuItem value="Standard (67% majority)">Standard (67% majority)</MenuItem>
              <MenuItem value="Strict (80% structural)">Strict (80% structural)</MenuItem>
            </TextField>

            <Stack direction="row" justifyContent="flex-end" spacing={1.5} pt={1}>
              <Button
                variant="contained"
                size="large"
                onClick={() => {
                  setStudioState({
                    appMetadata: {
                      ...appMetadata,
                      appName: name.trim() || activeTemplateObj?.title || 'Cerulea App',
                      appDescription: templatePostureAnswers.audience,
                    },
                    dcfAnswers: {
                      ...(dcfAnswers || {}),
                      templatePosture: templatePostureAnswers,
                    },
                  });
                  goNext();
                }}
                sx={{ borderRadius: 999, px: 4, fontWeight: 800 }}
              >
                Build &amp; Go to Deploy
              </Button>
            </Stack>
          </Stack>
        </Paper>
      </Box>
    );
  }

  return (
    // MAIN LAYOUT: Flex Column
    <Box sx={{
      width: '100%',
      position: 'fixed', inset: 0, top: 64,
      overflow: 'hidden',
      bgcolor: 'background.default',
      display: 'flex',
      flexDirection: 'column'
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
                {/* Header */}
                <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 2 }}>
                   <Box>
                      <Typography variant="overline" fontWeight={800} color="primary">
                        STEP 1 OF 6: {dType === 'blockchain' ? 'PRIVATE BLOCKCHAIN' : 'DAPP'}{legacyMode !== 'none' ? ` · LEGACY ${legacyMode.toUpperCase()}` : ''}
                      </Typography>
                      <Typography variant="h4" fontWeight={900}>Choose a Starting Template</Typography>
                      <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                        Templates pre-install relevant modules so you don't start from zero. You can add or remove modules in the next step.
                      </Typography>
                   </Box>
                   <Stack direction="row" alignItems="center" spacing={3}>
                      <Tabs value={categoryFilter} onChange={(_, v) => setCategoryFilter(v)} sx={{ minHeight: 0 }}>
                         {categories.map(c => <Tab key={c} value={c} label={c} sx={{ minHeight: 0, fontWeight: 600 }} />)}
                      </Tabs>
                      <TextField 
                         placeholder="Search..." size="small" value={search} onChange={e => setSearch(e.target.value)}
                         InputProps={{ startAdornment: <SearchIcon sx={{ mr: 1, color: 'text.secondary' }} /> }}
                         sx={{ width: 220 }}
                      />
                   </Stack>
                </Stack>

                {/* Entry by Intent Bar (STU-015 - STU-019) */}
                <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap" mb={2.5}>
                   <Button
                      size="small"
                      variant={entryIntent === 'describe' ? 'contained' : 'outlined'}
                      startIcon={<AutoAwesomeIcon fontSize="small" />}
                      onClick={() => setEntryIntent('describe')}
                      sx={{ borderRadius: 999, fontWeight: 700 }}
                   >
                      Describe it
                   </Button>
                   <Button
                      size="small"
                      variant={entryIntent === 'browse' ? 'contained' : 'outlined'}
                      onClick={() => setEntryIntent('browse')}
                      sx={{ borderRadius: 999, fontWeight: 700 }}
                   >
                      Browse it
                   </Button>
                   <Button
                      size="small"
                      variant={entryIntent === 'compare' ? 'contained' : 'outlined'}
                      startIcon={<CompareArrowsIcon fontSize="small" />}
                      onClick={() => setEntryIntent('compare')}
                      sx={{ borderRadius: 999, fontWeight: 700 }}
                   >
                      Compare ({compareIds.length}/3)
                   </Button>
                   <Button
                      size="small"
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
                          setPhase('details');
                        }
                      }}
                      sx={{ borderRadius: 999, fontWeight: 700 }}
                   >
                      Start fresh
                   </Button>
                </Stack>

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
                   <Paper variant="outlined" sx={{ p: 2.5, mb: 3, borderRadius: 3 }}>
                      <Typography variant="subtitle2" fontWeight={800} mb={1}>
                         Describe what you want to build
                      </Typography>
                      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
                         <TextField
                            fullWidth
                            size="small"
                            placeholder="e.g. supply chain ledger, registry, governance portal..."
                            value={describePrompt}
                            onChange={(e) => setDescribePrompt(e.target.value)}
                         />
                         <Button
                            variant="contained"
                            disabled={!describePrompt.trim() || aiLoading}
                            onClick={handleDescribeSubmit}
                         >
                            {aiLoading ? 'Analyzing...' : 'Propose with Cerulea AI'}
                         </Button>
                      </Stack>
                      {aiError && <Alert severity="error" sx={{ mt: 1.5 }}>{aiError}</Alert>}
                      {aiProposal && (
                        <Box sx={{ mt: 2, p: 2, borderRadius: 2, bgcolor: alpha(theme.palette.primary.main, 0.05) }}>
                          <Typography variant="subtitle2" fontWeight={800} gutterBottom>
                            Cerulea Intelligence Proposal
                          </Typography>
                          <Typography variant="body2" color="text.secondary" mb={1}>
                            <strong>Track:</strong> {aiProposal.track === 'blockchain' ? 'Private Blockchain' : 'dApp'} — {aiProposal.reason}
                          </Typography>
                          <Typography variant="body2" color="text.secondary" mb={1}>
                            <strong>Suggested Template:</strong> {aiProposal.suggestedTemplate}
                          </Typography>
                          <Stack direction="row" spacing={1} flexWrap="wrap" mb={1.5}>
                            {aiProposal.outcomes.map((out) => (
                              <Chip key={out} label={out} size="small" color="primary" variant="outlined" />
                            ))}
                          </Stack>
                          <Button size="small" variant="contained" onClick={() => setEntryIntent('browse')}>
                            Confirm &amp; Review in Gallery
                          </Button>
                        </Box>
                      )}
                   </Paper>
                )}

                {/* STU-017: Area & Network Filters */}
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} mb={2.5}>
                  <FormControl size="small" sx={{ minWidth: 160 }}>
                    <InputLabel>Area</InputLabel>
                    <Select label="Area" value={areaFilter} onChange={(e) => setAreaFilter(e.target.value)}>
                      {areas.map((a) => (
                        <MenuItem key={a} value={a}>{a}</MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                  {activeDivision !== 'govt' && (
                    <FormControl size="small" sx={{ minWidth: 160 }}>
                      <InputLabel>Network</InputLabel>
                      <Select label="Network" value={networkFilter} onChange={(e) => setNetworkFilter(e.target.value as any)}>
                        <MenuItem value="all">All Networks</MenuItem>
                        <MenuItem value="public">Public-Access</MenuItem>
                        <MenuItem value="private">Private Network</MenuItem>
                      </Select>
                    </FormControl>
                  )}
                </Stack>

                {/* STU-017: Compare Mode with Module Matrix (2 or 3 templates) */}
                {entryIntent === 'compare' && (
                   <Paper variant="outlined" sx={{ p: 2.5, mb: 3, borderRadius: 3, overflowX: 'auto' }}>
                      <Typography variant="subtitle2" fontWeight={800} mb={1}>
                         Template Comparison &amp; Module Matrix
                      </Typography>
                      <Typography variant="caption" color="text.secondary" display="block" mb={1.5}>
                         Select 2 or 3 templates from the gallery below to compare them side by side.
                      </Typography>
                      {(() => {
                        const compared =
                          compareIds.length >= 2
                            ? templates.filter((t) => compareIds.includes(t.id))
                            : filteredTemplates.slice(0, 3);
                        const allMods = Array.from(
                          new Set(compared.flatMap((t) => t.preinstalledModules || [])),
                        );
                        if (compared.length < 2) {
                          return <Typography variant="body2" color="text.secondary">At least 2 templates are needed to compare.</Typography>;
                        }
                        return (
                          <Table size="small">
                            <TableHead>
                              <TableRow>
                                <TableCell sx={{ fontWeight: 800 }}>Module / Property</TableCell>
                                {compared.map((t) => (
                                  <TableCell key={t.id} sx={{ fontWeight: 800 }}>
                                    <Stack spacing={0.5}>
                                      <span>{t.title}</span>
                                      <Chip label={t.difficulty || 'Standard'} size="small" sx={{ width: 'fit-content' }} />
                                      <Button
                                        size="small"
                                        variant={selectedTemplate === t.id ? 'contained' : 'outlined'}
                                        disabled={Boolean(t.gated)}
                                        onClick={() => selectTemplate(t)}
                                      >
                                        {t.gated ? 'Gated' : selectedTemplate === t.id ? 'Selected' : 'Select'}
                                      </Button>
                                    </Stack>
                                  </TableCell>
                                ))}
                              </TableRow>
                            </TableHead>
                            <TableBody>
                              {allMods.map((mod) => (
                                <TableRow key={mod}>
                                  <TableCell sx={{ fontFamily: 'monospace', fontSize: '0.78rem' }}>{mod}</TableCell>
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

                {/* STU-017 & STU-021: Two-Column Template Grid with Difficulty Badge & Gate */}
                <Box
                  sx={{
                    display: 'grid',
                    gridTemplateColumns: { xs: '1fr', md: 'repeat(2, 1fr)' },
                    gap: 2,
                    pb: 4,
                  }}
                >
                   {filteredTemplates.map(t => (
                      <StackRow
                         key={t.id}
                         selected={selectedTemplate === t.id}
                         onClick={() => selectTemplate(t)}
                         sx={{
                           opacity: t.gated ? 0.78 : 1,
                           alignItems: 'flex-start',
                         }}
                      >
                         <Box sx={{ width: 42, height: 42, borderRadius: 2.5, bgcolor: alpha(theme.palette.primary.main, 0.1), display:'flex', alignItems:'center', justifyContent:'center', color:'primary.main', flexShrink: 0 }}>
                            {t.gated ? <LockOutlinedIcon /> : <BoltIcon />}
                         </Box>
                         <Box sx={{ flex: 1, minWidth: 0 }}>
                            <Stack direction="row" alignItems="center" spacing={1} flexWrap="wrap" mb={0.5}>
                               <Typography variant="subtitle1" fontWeight={800}>{t.title}</Typography>
                               <Chip label={t.difficulty || 'Standard'} size="small" color={t.difficulty === 'Advanced' ? 'warning' : t.difficulty === 'Starter' ? 'success' : 'default'} sx={{ height: 20, fontSize: '0.65rem', fontWeight: 700 }} />
                               <Chip label={t.area || t.category} size="small" variant="outlined" sx={{ height: 20, fontSize: '0.65rem', fontWeight: 700 }} />
                               {t.gated && (
                                 <Chip label="Gated · Sales Review" size="small" color="warning" sx={{ height: 20, fontSize: '0.65rem', fontWeight: 700 }} />
                               )}
                            </Stack>
                            <Typography variant="body2" color="text.secondary">{t.description}</Typography>
                            <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between" mt={1}>
                               <Stack direction="row" spacing={1}>
                                 {t.tags.slice(0, 3).map(tag => (
                                    <Typography key={tag} variant="caption" sx={{ opacity: 0.6, fontFamily: 'monospace' }}>#{tag}</Typography>
                                 ))}
                               </Stack>
                               <Checkbox
                                 size="small"
                                 checked={compareIds.includes(t.id)}
                                 onClick={(e) => {
                                   e.stopPropagation();
                                   toggleCompareTemplate(t.id);
                                 }}
                                 inputProps={{ 'aria-label': `Compare ${t.title}` }}
                               />
                            </Stack>
                         </Box>
                         {t.gated ? (
                           <LockOutlinedIcon color="warning" fontSize="small" />
                         ) : selectedTemplate === t.id ? (
                           <CheckCircleIcon color="primary" />
                         ) : (
                           <RadioButtonUncheckedIcon color="disabled" />
                         )}
                      </StackRow>
                   ))}
                </Box>
             </Box>
           </Fade>
        )}

        {/* PHASE 3: CONFIGURATION (Split Glass Panel - Fits in content area) */}
        {phase === 'details' && (
           <Fade in mountOnEnter unmountOnExit timeout={400}>
             <Box sx={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', px: 4 }}>
                <Box sx={{ width: '100%', maxWidth: 1100, mb: 2 }}>
                   <Stack direction="row" spacing={1.5} alignItems="center" mb={0.5}>
                     <Typography variant="overline" fontWeight={800} color="primary">STEP 1 OF 6: PROJECT DETAILS</Typography>
                     {/* STU-041: Read-only division badge from the address */}
                     <Chip
                       label={`Division: ${activeDivision === 'govt' ? 'Government' : activeDivision === 'enterprise' ? 'Enterprise' : 'dApps'}`}
                       size="small"
                       variant="outlined"
                       sx={{ fontWeight: 700, fontSize: '0.7rem' }}
                     />
                   </Stack>
                   <Typography variant="h4" fontWeight={900}>Configure Your Project</Typography>
                   <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                     Give your project a name and configure the core parameters for your {dType === 'blockchain' ? 'private Blockchain network' : 'dApp'}.
                   </Typography>
                </Box>

                <SplitGlassPanel elevation={0}>
                   {/* Left: Identity */}
                   <ConfigSection sx={{ borderRight: { md: `1px solid ${theme.palette.divider}` }, bgcolor: alpha(theme.palette.background.default, 0.4) }}>
                      <Stack direction="row" alignItems="center" spacing={2} mb={4}>
                         <DomainIcon color="primary" fontSize="large" />
                         <Box>
                            <Typography variant="h5" fontWeight={800}>Identity</Typography>
                            <Typography variant="caption" color="text.secondary">Naming &amp; Workspace</Typography>
                         </Box>
                      </Stack>
                      
                      <Stack spacing={4}>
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
                           helperText={name.length > 0 && name.trim().length < 3 ? 'Project name must be at least 3 characters.' : 'Three characters or more.'}
                           variant="outlined"
                         />
                         <TextField
                           label="Slug"
                           fullWidth
                           value={slug}
                           onChange={(e) => { setSlug(e.target.value); setSlugDirty(true); }}
                           helperText={`Deployed address: cerulea.studio/${slug || 'your-project'}`}
                         />
                         <Box>
                            <Stack direction="row" alignItems="center" justifyContent="space-between" mb={1}>
                               <InputLabel>Workspace</InputLabel>
                               <Button size="small" onClick={() => {setWsDialogOpen(true); setWsNewName('');}} startIcon={<AddIcon />}>New</Button>
                            </Stack>
                            <Select fullWidth value={wsId} onChange={e => {setWsId(e.target.value); setStudioState({workspaceId: e.target.value});}} displayEmpty MenuProps={OPAQUE_MENU_PROPS as any}>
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
                           placeholder="Describe what this system does (feeds intent reconciliation)..."
                         />
                      </Stack>
                   </ConfigSection>

                   {/* Right: Technical */}
                   <ConfigSection>
                      <Stack direction="row" alignItems="center" spacing={2} mb={4}>
                         {dType === 'dapp' ? <DnsIcon color="secondary" fontSize="large" /> : <BoltIcon color="secondary" fontSize="large" />}
                         <Box>
                            <Typography variant="h5" fontWeight={800}>{dType === 'dapp' ? 'Network Specs' : 'Genesis Params'}</Typography>
                            <Typography variant="caption" color="text.secondary">Technical Configuration</Typography>
                         </Box>
                      </Stack>

                      {dType === 'dapp' 
                         ? <DappDetails value={dappDetails} onChange={setDappDetails} />
                         : <ChainDetails value={chainDetails} onChange={setChainDetails} />
                      }
                   </ConfigSection>
                </SplitGlassPanel>
             </Box>
           </Fade>
        )}

      </Box>

      {/* FOOTER DOCK (Separate Flex Item - Cannot Overlap) */}
      {phase !== 'choose-type' && (
         <Box sx={{ height: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
           <FloatingIsland elevation={4}>
              <Tooltip title="Back">
                <span>
                   <IconButton 
                      onClick={() => setPhase(prev => prev === 'details' ? 'gallery' : 'choose-type')}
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
