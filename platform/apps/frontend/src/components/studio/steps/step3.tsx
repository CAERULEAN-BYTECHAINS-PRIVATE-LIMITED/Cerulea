'use client';

import React, { useEffect, useMemo, useState } from 'react';
import StepGuidance from '@/components/studio/StepGuidance';
import { useStudio } from '@/context/StudioContext';
import { saveBlueprintWithVersion } from '@/lib/project-state';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Chip,
  Dialog,
  DialogContent,
  DialogTitle,
  Divider,
  Fade,
  FormControl,
  FormControlLabel,
  IconButton,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import Grid from '@mui/material/GridLegacy';
import { alpha, styled, useTheme } from '@mui/material/styles';
import { useSearchParams } from 'next/navigation';

import ArrowBackIcon from '@mui/icons-material/KeyboardArrowLeft';
import ArrowForwardIcon from '@mui/icons-material/KeyboardArrowRight';
import AddIcon from '@mui/icons-material/Add';
import CloseIcon from '@mui/icons-material/Close';
import MonetizationOnIcon from '@mui/icons-material/MonetizationOn';
import PaymentIcon from '@mui/icons-material/Payment';
import GavelIcon from '@mui/icons-material/Gavel';
import AccountBalanceIcon from '@mui/icons-material/AccountBalance';
import QuestionMarkIcon from '@mui/icons-material/QuestionMark';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';

import {
  FIXED_SAFETY_LIMITS,
  GOVERNMENT_POSTURE_DEFAULTS,
  solveDcfProfiles,
  type DcfDeclarations,
} from '@/lib/dcf-solver';
import { isDivision, resolveDivisionFromPath, type Division } from '@/lib/division';

const SectionCard = styled(Paper)(() => ({
  padding: 24,
  borderRadius: 12,
  border: '1px solid var(--c-outline-variant)',
  background: 'var(--c-surface-lowest)',
  boxShadow: 'none',
  marginBottom: 20,
}));

const safeNum = (val: string) => {
  const n = Number(val);
  return Number.isNaN(n) ? 0 : n;
};

function exactMinorUnits(amount: number): number {
  if (!Number.isFinite(amount) || amount < 0) throw new Error('Fiat prices must be non-negative finite amounts.');
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(String(amount));
  if (!match) throw new Error('Fiat prices must have at most two decimal places.');
  const minor = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0') || '0');
  if (!Number.isSafeInteger(minor)) throw new Error('Fiat price exceeds the exact integer range.');
  return minor;
}

const COUNTRIES = [
  { code: 'US', label: 'United States' },
  { code: 'GB', label: 'United Kingdom' },
  { code: 'IN', label: 'India' },
  { code: 'DE', label: 'Germany' },
  { code: 'SG', label: 'Singapore' },
  { code: 'AE', label: 'United Arab Emirates' },
  { code: 'JP', label: 'Japan' },
  { code: 'KP', label: 'North Korea (Sanctioned)' },
  { code: 'IR', label: 'Iran (Sanctioned)' },
];

type TabKey = 'rev' | 'pay' | 'comp' | 'gov';

function getActiveDivision(): Division | null {
  if (typeof window === 'undefined') return null;
  const qDiv = new URLSearchParams(window.location.search).get('division');
  if (isDivision(qDiv)) return qDiv;
  const pDiv = resolveDivisionFromPath(window.location.pathname);
  if (pDiv) return pDiv;
  const m = document.cookie.match(/(?:^|;\s*)cerulea_division=([^;]+)/);
  const cDiv = m ? decodeURIComponent(m[1]) : null;
  return isDivision(cDiv) ? cDiv : null;
}

export default function Step3({ goPrev, goNext, projectId: propProjectId }: { goPrev?: () => void; goNext?: () => void; projectId?: string | null }) {
  const theme = useTheme();
  const sp = useSearchParams();
  const resolvedId = propProjectId || sp?.get('project') || null;
  const {
    projectId: ctxProjectId,
    blueprintVersion: ctxBlueprintVersion,
    step3Economics: ctxEconomics,
    setStudioState,
    saveDraftToApi,
  } = useStudio();

  const activeDivision = useMemo(() => getActiveDivision(), []);
  const [activeTab, setActiveTab] = useState<TabKey>('rev');
  const [helpOpen, setHelpOpen] = useState(false);

  // STU-076: Revenue (fiat currencies only)
  const [revenue, setRevenue] = useState({
    billingModel: 'subscription',
    currency: 'USD',
    trialDays: 14,
    meteredRate: 0.05,
    meteredUnit: 'Requests',
    meteredCap: 0,
    tiers: [
      { name: 'Standard', monthly: 29, annual: 290, limit: '10,000 requests/mo' },
      { name: 'Scale', monthly: 99, annual: 990, limit: '100,000 requests/mo' },
    ],
  });

  // STU-077: Payments (fiat only; credentials stored in Cerulea APIs, never browser)
  const [payments, setPayments] = useState({
    fiatProvider: 'Stripe',
    checkoutChoice: 'hosted',
  });

  // STU-078: Compliance (no secret/API key inputs in browser)
  const [compliance, setCompliance] = useState({
    identityProvider: 'Sumsub KYC',
    identityLevel: 'liveness',
    geoBlock: [] as Array<{ code: string; label: string }>,
    gdprConsent: true,
    termsUrl: '',
    privacyUrl: '',
  });

  // STU-079, STU-080: 5-question DCF Profile Solver
  const [dcfDeclarations, setDcfDeclarations] = useState<DcfDeclarations>({
    confirmationVsCertainty: 'balanced',
    organisationsCount: activeDivision === 'govt' ? 'many' : 'few',
    wrongRecordCost: activeDivision === 'govt' ? 'critical' : 'high',
    partitionBehaviour: 'halt-for-safety',
    provabilitySpan: activeDivision === 'govt' ? 'archival' : 'extended',
  });

  const validProfiles = useMemo(() => solveDcfProfiles(dcfDeclarations), [dcfDeclarations]);
  const [selectedProfileId, setSelectedProfileId] = useState<string>('dcf-balanced');
  const chosenProfile = useMemo(
    () => validProfiles.find((p) => p.id === selectedProfileId) || validProfiles[0],
    [validProfiles, selectedProfileId],
  );

  // STU-081: Government posture
  const [govtOrganisations, setGovtOrganisations] = useState<string>(
    'Ministry of Finance, National Audit Office, Central Procurement Authority',
  );
  const [applyGovtPosture, setApplyGovtPosture] = useState<boolean>(activeDivision === 'govt');

  useEffect(() => {
    if (ctxEconomics && typeof ctxEconomics === 'object') {
      const e = ctxEconomics as any;
      if (e.revenue) setRevenue((prev) => ({ ...prev, ...e.revenue }));
      if (e.payments) setPayments((prev) => ({ ...prev, ...e.payments }));
      if (e.compliance) setCompliance((prev) => ({ ...prev, ...e.compliance }));
      if (e.dcfDeclarations) setDcfDeclarations((prev) => ({ ...prev, ...e.dcfDeclarations }));
      if (e.selectedProfileId) setSelectedProfileId(e.selectedProfileId);
    }
  }, [ctxEconomics]);

  // STU-074: Four production tabs (Stitch Screen 13)
  const tabs: Array<{ key: TabKey; label: string; icon: React.ReactNode }> = [
    { key: 'rev', label: 'Revenue (Fiat)', icon: <MonetizationOnIcon fontSize="small" /> },
    { key: 'pay', label: 'Payments', icon: <PaymentIcon fontSize="small" /> },
    { key: 'comp', label: 'Compliance', icon: <GavelIcon fontSize="small" /> },
    { key: 'gov', label: 'Governance & Policies', icon: <AccountBalanceIcon fontSize="small" /> },
  ];

  const persistEconomics = async (markDone: boolean) => {
    const governancePayload = {
      profileId: chosenProfile.id,
      profileName: chosenProfile.name,
      votingPeriodDays: chosenProfile.votingPeriodDays,
      constitutionalDelayBlocks: chosenProfile.constitutionalDelayBlocks,
      custodyIntervalBlocks: chosenProfile.custodyIntervalBlocks,
      classTable: chosenProfile.classTable,
      ...(applyGovtPosture
        ? {
            governmentPosture: {
              ...GOVERNMENT_POSTURE_DEFAULTS,
              organisations: govtOrganisations
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean),
            },
          }
        : {}),
    };

    const payload = {
      revenue,
      payments,
      compliance,
      dcfDeclarations,
      selectedProfileId: chosenProfile.id,
      governance: governancePayload,
    };

    setStudioState({ step3Economics: payload, dcfAnswers: dcfDeclarations as any });

    const pid = resolvedId || ctxProjectId;
    if (!pid) return true;

    try {
      const currentResponse = await fetch(`/api/projects/${encodeURIComponent(pid)}/blueprint`, { cache: 'no-store' });
      if (!currentResponse.ok) throw new Error('The current Blueprint could not be loaded.');
      const current = await currentResponse.json() as { version: number; blueprint: Record<string, any> };
      if (ctxBlueprintVersion > 0 && current.version !== ctxBlueprintVersion) {
        setStudioState({ draftSaveError: `A newer Blueprint version (${current.version}) exists. Reload the project and reapply your changes.` });
        return false;
      }
      const { meteredRate, ...fiatRevenue } = revenue;
      const currentGovernance = current.blueprint.governance ?? {};
      const typedGovernance = Object.fromEntries(
        ['authority', 'quorum', 'process']
          .filter((key) => currentGovernance[key] !== undefined)
          .map((key) => [key, currentGovernance[key]]),
      );
      const exactTiers = revenue.tiers.map(({ name, monthly, annual, limit }) => ({
        name,
        monthlyMinorUnits: exactMinorUnits(monthly),
        annualMinorUnits: exactMinorUnits(annual),
        scale: 2,
        limit,
      }));
      const blueprint = {
        ...current.blueprint,
        economics: {
          ...(current.blueprint.economics ?? {}),
          currency: revenue.currency,
          revenue: { ...fiatRevenue, tiers: exactTiers, meteredRateMinorUnits: exactMinorUnits(meteredRate), meteredRateScale: 2 },
          payments,
        },
        governance: typedGovernance,
      };
      const saved = await saveBlueprintWithVersion({ projectId: pid, blueprint, expectedVersion: current.version });
      if (!saved.ok) {
        setStudioState({ draftSaveError: saved.error ?? 'The Blueprint could not be saved.' });
        return false;
      }
      const savedVersion = saved.version ?? current.version;
      setStudioState({ blueprintVersion: savedVersion, draftSaveError: undefined });

      const stateResponse = await fetch(`/api/projects/${encodeURIComponent(pid)}/build-state`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          policies: payload,
          ...(markDone ? { stepFlags: { economics: true } } : {}),
        }),
      });
      if (!stateResponse.ok) throw new Error(`The Blueprint was saved, but the step marker failed (HTTP ${stateResponse.status}).`);

      if (!await saveDraftToApi(3, { step3Economics: payload, dcfAnswers: dcfDeclarations }, pid, savedVersion)) return false;
      return true;
    } catch (err) {
      setStudioState({ draftSaveError: err instanceof Error ? err.message : 'The Blueprint could not be saved.' });
      return false;
    }
  };

  // STU-082: Debounced autosave
  useEffect(() => {
    const timer = setTimeout(() => {
      void persistEconomics(false);
    }, 800);
    return () => clearTimeout(timer);
  }, [revenue, payments, compliance, dcfDeclarations, selectedProfileId, applyGovtPosture, govtOrganisations]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSaveAndNext = async () => {
    if (await persistEconomics(true)) goNext?.();
  };

  const getHelpContent = () => {
    switch (activeTab) {
      case 'rev':
        return {
          title: 'Revenue',
          text: 'Define how your generated application bills its customers in fiat currency using subscriptions, metered usage, or tiered plans.',
        };
      case 'pay':
        return {
          title: 'Payments',
          text: 'Select the fiat payment provider and checkout flow. Provider credentials are sent to Cerulea APIs for encrypted storage and withheld from the Blueprint.',
        };
      case 'comp':
        return {
          title: 'Compliance',
          text: 'Configure identity verification levels, region blocking, data consent, and legal links for your generated application.',
        };
      case 'gov':
        return {
          title: 'Governance and policies',
          text: 'Answer the five plain-language declarations to choose a bounded Dynamic Consensus Framework profile and class thresholds.',
        };
    }
  };

  const helpContent = getHelpContent();

  return (
    <Box
      sx={{
        width: '100%',
        height: '100%',
        minHeight: 'calc(100vh - 64px)',
        bgcolor: 'var(--c-surface)',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <StepGuidance
        stepKey="step3"
        title="Economics & Governance"
        subtitle="STEP 4 OF 6"
        description="Configure fiat billing, payment checkout, compliance rules, and your Dynamic Consensus Framework governance profile."
        steps={[
          { first: 'Revenue & Payments', next: 'Choose your fiat billing model, tiers, and payment provider.' },
          { first: 'Compliance', next: 'Set identity checks, region blocking, consent, and legal links.' },
          { first: 'Governance and policies', next: 'Answer the five declarations to select a bounded consensus profile.' },
        ]}
        tip="Cerulea operates with no token, no gas, and no wallet. All billing runs in fiat currency."
      />

      {/* Stitch Screen 13 Header + Horizontal Tab Bar */}
      <Box
        sx={{
          bgcolor: 'var(--c-surface-lowest)',
          borderBottom: '1px solid var(--c-outline-variant)',
          px: { xs: 2, md: 4 },
          pt: 2.5,
        }}
      >
        <Box sx={{ maxWidth: 1040, mx: 'auto' }}>
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            justifyContent="space-between"
            alignItems={{ xs: 'flex-start', sm: 'center' }}
            spacing={1.5}
            mb={2}
          >
            <Box>
              <Typography variant="h5" fontWeight={700} sx={{ color: 'var(--c-on-surface)', letterSpacing: '-0.2px' }}>
                Step 4: Economics &amp; Governance
              </Typography>
              <Typography variant="body2" sx={{ color: 'var(--c-on-surface-variant)' }}>
                Fiat-only billing, payment provider routing, compliance controls, and Dynamic Consensus Framework thresholds.
              </Typography>
            </Box>

            <Box
              sx={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 1,
                px: 1.5,
                py: 0.75,
                borderRadius: '9999px',
                border: '1px solid var(--c-outline-variant)',
                bgcolor: applyGovtPosture ? 'rgba(48, 183, 0, 0.1)' : 'var(--c-surface-low)',
              }}
            >
              <Box
                sx={{
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  bgcolor: applyGovtPosture ? '#30B700' : 'var(--c-primary)',
                }}
              />
              <Typography variant="caption" fontWeight={700} sx={{ color: 'var(--c-on-surface)' }}>
                {applyGovtPosture
                  ? 'Government Posture Active'
                  : activeDivision === 'enterprise'
                  ? 'Enterprise Posture'
                  : 'dApps Standard Posture'}
              </Typography>
            </Box>
          </Stack>

          <Box
            role="tablist"
            aria-label="Economics and Governance sections"
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 0.5,
              overflowX: 'auto',
            }}
          >
            {tabs.map((t) => {
              const active = activeTab === t.key;
              return (
                <Button
                  key={t.key}
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(t.key)}
                  startIcon={t.icon}
                  sx={{
                    px: 2,
                    py: 1.25,
                    borderRadius: '8px 8px 0 0',
                    textTransform: 'none',
                    fontWeight: active ? 700 : 600,
                    fontSize: '0.875rem',
                    whiteSpace: 'nowrap',
                    color: active ? 'var(--c-primary)' : 'var(--c-on-surface-variant)',
                    bgcolor: active ? 'var(--c-surface)' : 'transparent',
                    borderBottom: active ? '2px solid var(--c-primary)' : '2px solid transparent',
                    '&:hover': {
                      bgcolor: active ? 'var(--c-surface)' : 'var(--c-surface-low)',
                      color: 'var(--c-on-surface)',
                    },
                  }}
                >
                  {t.label}
                </Button>
              );
            })}
          </Box>
        </Box>
      </Box>

      {/* Main Scrollable Workspace */}
      <Box sx={{ flex: 1, overflowY: 'auto', px: { xs: 2, md: 4 }, py: 3 }}>
        <Fade in key={activeTab} timeout={200}>
          <Box sx={{ maxWidth: 1040, width: '100%', mx: 'auto' }}>
              {activeTab === 'rev' && (
                <Stack spacing={3}>
                  <Box
                    sx={{
                      display: 'grid',
                      gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' },
                      gap: 2.5,
                    }}
                  >
                    <SectionCard sx={{ mb: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                      <Typography variant="h6" fontWeight={700} sx={{ color: 'var(--c-on-surface)' }}>
                        Fiat Fee &amp; Pricing Controls
                      </Typography>

                      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
                        <Box component="label" sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
                          <Typography variant="caption" fontWeight={600} sx={{ color: 'var(--c-on-surface)' }}>
                            Billing Model
                          </Typography>
                          <Box
                            component="select"
                            value={revenue.billingModel}
                            onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                              setRevenue((p) => ({ ...p, billingModel: e.target.value }))
                            }
                            sx={{
                              width: '100%',
                              borderRadius: 1.5,
                              border: '1px solid var(--c-outline-variant)',
                              bgcolor: 'var(--c-surface-lowest)',
                              color: 'var(--c-on-surface)',
                              px: 1.5,
                              py: 1,
                              fontSize: '0.875rem',
                              outline: 'none',
                              '&:focus': { borderColor: 'var(--c-primary)' },
                            }}
                          >
                            <option value="subscription">Subscription</option>
                            <option value="metered">Metered Usage</option>
                            <option value="hybrid">Hybrid (Tier + Overage)</option>
                            <option value="one-time">One-Time Licence</option>
                          </Box>
                        </Box>

                        <Box component="label" sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
                          <Typography variant="caption" fontWeight={600} sx={{ color: 'var(--c-on-surface)' }}>
                            Fiat Currency
                          </Typography>
                          <Box
                            component="select"
                            value={revenue.currency}
                            onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                              setRevenue((p) => ({ ...p, currency: e.target.value }))
                            }
                            sx={{
                              width: '100%',
                              borderRadius: 1.5,
                              border: '1px solid var(--c-outline-variant)',
                              bgcolor: 'var(--c-surface-lowest)',
                              color: 'var(--c-on-surface)',
                              px: 1.5,
                              py: 1,
                              fontSize: '0.875rem',
                              outline: 'none',
                              '&:focus': { borderColor: 'var(--c-primary)' },
                            }}
                          >
                            <option value="USD">USD ($)</option>
                            <option value="EUR">EUR (€)</option>
                            <option value="GBP">GBP (£)</option>
                            <option value="INR">INR (₹)</option>
                            <option value="SGD">SGD (S$)</option>
                            <option value="JPY">JPY (¥)</option>
                          </Box>
                        </Box>
                      </Box>

                      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
                        <Box component="label" sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
                          <Typography variant="caption" fontWeight={600} sx={{ color: 'var(--c-on-surface)' }}>
                            Trial / Grace Period (Days)
                          </Typography>
                          <Box
                            component="input"
                            type="number"
                            value={revenue.trialDays}
                            onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                              setRevenue((p) => ({ ...p, trialDays: safeNum(e.target.value) }))
                            }
                            sx={{
                              width: '100%',
                              borderRadius: 1.5,
                              border: '1px solid var(--c-outline-variant)',
                              bgcolor: 'var(--c-surface-lowest)',
                              color: 'var(--c-on-surface)',
                              px: 1.5,
                              py: 1,
                              fontSize: '0.875rem',
                              fontFamily: 'var(--font-mono, monospace)',
                              outline: 'none',
                              '&:focus': { borderColor: 'var(--c-primary)' },
                            }}
                          />
                        </Box>

                        <Box component="label" sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
                          <Typography variant="caption" fontWeight={600} sx={{ color: 'var(--c-on-surface)' }}>
                            Monthly Cap (0 = Unlimited)
                          </Typography>
                          <Box
                            component="input"
                            type="number"
                            value={revenue.meteredCap}
                            onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                              setRevenue((p) => ({ ...p, meteredCap: safeNum(e.target.value) }))
                            }
                            sx={{
                              width: '100%',
                              borderRadius: 1.5,
                              border: '1px solid var(--c-outline-variant)',
                              bgcolor: 'var(--c-surface-lowest)',
                              color: 'var(--c-on-surface)',
                              px: 1.5,
                              py: 1,
                              fontSize: '0.875rem',
                              fontFamily: 'var(--font-mono, monospace)',
                              outline: 'none',
                              '&:focus': { borderColor: 'var(--c-primary)' },
                            }}
                          />
                        </Box>
                      </Box>

                      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
                        <Box component="label" sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
                          <Typography variant="caption" fontWeight={600} sx={{ color: 'var(--c-on-surface)' }}>
                            Metered Rate (per unit)
                          </Typography>
                          <Box
                            component="input"
                            type="number"
                            step="0.01"
                            value={revenue.meteredRate}
                            disabled={revenue.billingModel === 'subscription'}
                            onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                              setRevenue((p) => ({ ...p, meteredRate: safeNum(e.target.value) }))
                            }
                            sx={{
                              width: '100%',
                              borderRadius: 1.5,
                              border: '1px solid var(--c-outline-variant)',
                              bgcolor: 'var(--c-surface-lowest)',
                              color: 'var(--c-on-surface)',
                              px: 1.5,
                              py: 1,
                              fontSize: '0.875rem',
                              fontFamily: 'var(--font-mono, monospace)',
                              opacity: revenue.billingModel === 'subscription' ? 0.5 : 1,
                              outline: 'none',
                              '&:focus': { borderColor: 'var(--c-primary)' },
                            }}
                          />
                        </Box>

                        <Box component="label" sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
                          <Typography variant="caption" fontWeight={600} sx={{ color: 'var(--c-on-surface)' }}>
                            Metered Unit
                          </Typography>
                          <Box
                            component="input"
                            type="text"
                            value={revenue.meteredUnit}
                            disabled={revenue.billingModel === 'subscription'}
                            onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                              setRevenue((p) => ({ ...p, meteredUnit: e.target.value }))
                            }
                            sx={{
                              width: '100%',
                              borderRadius: 1.5,
                              border: '1px solid var(--c-outline-variant)',
                              bgcolor: 'var(--c-surface-lowest)',
                              color: 'var(--c-on-surface)',
                              px: 1.5,
                              py: 1,
                              fontSize: '0.875rem',
                              opacity: revenue.billingModel === 'subscription' ? 0.5 : 1,
                              outline: 'none',
                              '&:focus': { borderColor: 'var(--c-primary)' },
                            }}
                          />
                        </Box>
                      </Box>
                    </SectionCard>

                    <SectionCard sx={{ mb: 0, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 2 }}>
                      <Box>
                        <Typography variant="h6" fontWeight={700} sx={{ color: 'var(--c-on-surface)', mb: 1 }}>
                          {applyGovtPosture ? 'Government Posture Summary' : 'Fiat Settlement Summary'}
                        </Typography>
                        <Typography variant="body2" sx={{ color: 'var(--c-on-surface-variant)', lineHeight: 1.6 }}>
                          All fees settle in {revenue.currency} with automated receipt generation and audit exports. Cerulea operates with no token, no gas, and no wallet.
                        </Typography>
                      </Box>

                      <Stack spacing={1.5}>
                        <Box
                          sx={{
                            p: 1.75,
                            borderRadius: 2,
                            bgcolor: 'var(--c-surface-low)',
                            border: '1px solid var(--c-outline-variant)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 2,
                          }}
                        >
                          <Typography variant="caption" fontWeight={600} sx={{ color: 'var(--c-on-surface)' }}>
                            Treasury Settlement
                          </Typography>
                          <Typography variant="caption" fontWeight={700} sx={{ fontFamily: 'var(--font-mono, monospace)', color: '#0C4300' }}>
                            {payments.fiatProvider} · {revenue.currency}
                          </Typography>
                        </Box>
                        <Box
                          sx={{
                            p: 1.75,
                            borderRadius: 2,
                            bgcolor: 'var(--c-surface-low)',
                            border: '1px solid var(--c-outline-variant)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 2,
                          }}
                        >
                          <Typography variant="caption" fontWeight={600} sx={{ color: 'var(--c-on-surface)' }}>
                            Active Governance Profile
                          </Typography>
                          <Typography variant="caption" fontWeight={700} sx={{ fontFamily: 'var(--font-mono, monospace)', color: 'var(--c-primary)' }}>
                            {chosenProfile.name}
                          </Typography>
                        </Box>
                      </Stack>
                    </SectionCard>
                  </Box>

                  <SectionCard sx={{ mb: 0 }}>
                    <Stack direction="row" justifyContent="space-between" alignItems="center" mb={2}>
                      <Typography variant="h6" fontWeight={700} sx={{ color: 'var(--c-on-surface)' }}>
                        Customer Pricing Tiers
                      </Typography>
                      <Button
                        size="small"
                        variant="outlined"
                        startIcon={<AddIcon />}
                        onClick={() =>
                          setRevenue((p) => ({
                            ...p,
                            tiers: [...p.tiers, { name: 'New Tier', monthly: 0, annual: 0, limit: '' }],
                          }))
                        }
                        sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600 }}
                      >
                        Add Tier
                      </Button>
                    </Stack>

                    <Box
                      sx={{
                        display: 'grid',
                        gridTemplateColumns: { xs: '1fr', md: 'repeat(3, 1fr)' },
                        gap: 2,
                      }}
                    >
                      {revenue.tiers.map((t, i) => (
                        <Paper
                          key={i}
                          variant="outlined"
                          sx={{
                            p: 2,
                            borderRadius: 2.5,
                            position: 'relative',
                            bgcolor: 'var(--c-surface-low)',
                            borderColor: 'var(--c-outline-variant)',
                          }}
                        >
                          <IconButton
                            size="small"
                            aria-label={`Remove ${t.name}`}
                            sx={{ position: 'absolute', top: 6, right: 6 }}
                            onClick={() => setRevenue((p) => ({ ...p, tiers: p.tiers.filter((_, idx) => idx !== i) }))}
                          >
                            <CloseIcon fontSize="small" />
                          </IconButton>
                          <Stack spacing={1.5}>
                            <Box component="label" sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
                              <Typography variant="caption" fontWeight={600} sx={{ color: 'var(--c-on-surface-variant)' }}>
                                Tier Name
                              </Typography>
                              <Box
                                component="input"
                                type="text"
                                value={t.name}
                                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                                  setRevenue((p) => ({
                                    ...p,
                                    tiers: p.tiers.map((x, idx) => (idx === i ? { ...x, name: e.target.value } : x)),
                                  }))
                                }
                                sx={{
                                  width: '100%',
                                  borderRadius: 1.5,
                                  border: '1px solid var(--c-outline-variant)',
                                  bgcolor: 'var(--c-surface-lowest)',
                                  color: 'var(--c-on-surface)',
                                  px: 1.25,
                                  py: 0.75,
                                  fontSize: '0.875rem',
                                  outline: 'none',
                                }}
                              />
                            </Box>
                            <Box component="label" sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
                              <Typography variant="caption" fontWeight={600} sx={{ color: 'var(--c-on-surface-variant)' }}>
                                Monthly ({revenue.currency})
                              </Typography>
                              <Box
                                component="input"
                                type="number"
                                value={t.monthly}
                                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                                  setRevenue((p) => ({
                                    ...p,
                                    tiers: p.tiers.map((x, idx) => (idx === i ? { ...x, monthly: safeNum(e.target.value) } : x)),
                                  }))
                                }
                                sx={{
                                  width: '100%',
                                  borderRadius: 1.5,
                                  border: '1px solid var(--c-outline-variant)',
                                  bgcolor: 'var(--c-surface-lowest)',
                                  color: 'var(--c-on-surface)',
                                  px: 1.25,
                                  py: 0.75,
                                  fontSize: '0.875rem',
                                  fontFamily: 'var(--font-mono, monospace)',
                                  outline: 'none',
                                }}
                              />
                            </Box>
                            <Box component="label" sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
                              <Typography variant="caption" fontWeight={600} sx={{ color: 'var(--c-on-surface-variant)' }}>
                                Included Limit
                              </Typography>
                              <Box
                                component="input"
                                type="text"
                                value={t.limit}
                                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                                  setRevenue((p) => ({
                                    ...p,
                                    tiers: p.tiers.map((x, idx) => (idx === i ? { ...x, limit: e.target.value } : x)),
                                  }))
                                }
                                sx={{
                                  width: '100%',
                                  borderRadius: 1.5,
                                  border: '1px solid var(--c-outline-variant)',
                                  bgcolor: 'var(--c-surface-lowest)',
                                  color: 'var(--c-on-surface)',
                                  px: 1.25,
                                  py: 0.75,
                                  fontSize: '0.875rem',
                                  outline: 'none',
                                }}
                              />
                            </Box>
                          </Stack>
                        </Paper>
                      ))}
                    </Box>
                  </SectionCard>
                </Stack>
              )}

              {activeTab === 'pay' && (
                <SectionCard sx={{ mb: 0, display: 'flex', flexDirection: 'column', gap: 2.5 }}>
                  <Box>
                    <Typography variant="h6" fontWeight={700} sx={{ color: 'var(--c-on-surface)' }}>
                      Payment Provider &amp; Checkout Settings
                    </Typography>
                    <Typography variant="body2" sx={{ color: 'var(--c-on-surface-variant)', mt: 0.5 }}>
                      Select your fiat payment provider and checkout mode. Provider credentials are stored in Cerulea APIs and never in the browser.
                    </Typography>
                  </Box>

                  <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: 2.5 }}>
                    <Box component="label" sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
                      <Typography variant="caption" fontWeight={600} sx={{ color: 'var(--c-on-surface)' }}>
                        Primary Processor
                      </Typography>
                      <Box
                        component="select"
                        value={payments.fiatProvider}
                        onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                          setPayments((p) => ({ ...p, fiatProvider: e.target.value }))
                        }
                        sx={{
                          width: '100%',
                          borderRadius: 1.5,
                          border: '1px solid var(--c-outline-variant)',
                          bgcolor: 'var(--c-surface-lowest)',
                          color: 'var(--c-on-surface)',
                          px: 1.5,
                          py: 1,
                          fontSize: '0.875rem',
                          outline: 'none',
                        }}
                      >
                        <option value="Stripe">Stripe</option>
                        <option value="PayPal">PayPal</option>
                        <option value="Lemon Squeezy">Lemon Squeezy</option>
                        <option value="Razorpay">Razorpay</option>
                      </Box>
                    </Box>

                    <Box component="label" sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
                      <Typography variant="caption" fontWeight={600} sx={{ color: 'var(--c-on-surface)' }}>
                        Checkout Choice
                      </Typography>
                      <Box
                        component="select"
                        value={payments.checkoutChoice}
                        onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                          setPayments((p) => ({ ...p, checkoutChoice: e.target.value }))
                        }
                        sx={{
                          width: '100%',
                          borderRadius: 1.5,
                          border: '1px solid var(--c-outline-variant)',
                          bgcolor: 'var(--c-surface-lowest)',
                          color: 'var(--c-on-surface)',
                          px: 1.5,
                          py: 1,
                          fontSize: '0.875rem',
                          outline: 'none',
                        }}
                      >
                        <option value="hosted">Hosted Payment Page (Recommended)</option>
                        <option value="invoice">Invoice with 30-Day Terms</option>
                      </Box>
                    </Box>
                  </Box>

                  <Box
                    sx={{
                      p: 2,
                      borderRadius: 2,
                      bgcolor: 'var(--c-surface-low)',
                      border: '1px solid var(--c-outline-variant)',
                    }}
                  >
                    <Typography variant="caption" sx={{ color: 'var(--c-on-surface-variant)' }}>
                      No token, gas, staking, slashing, or wallet controls exist in Cerulea. Settlements run in fiat currency ({revenue.currency}).
                    </Typography>
                  </Box>
                </SectionCard>
              )}

              {activeTab === 'comp' && (
                <SectionCard sx={{ mb: 0, display: 'flex', flexDirection: 'column', gap: 2.5 }}>
                  <Box>
                    <Typography variant="h6" fontWeight={700} sx={{ color: 'var(--c-on-surface)' }}>
                      Compliance &amp; Audit Controls
                    </Typography>
                    <Typography variant="body2" sx={{ color: 'var(--c-on-surface-variant)', mt: 0.5 }}>
                      Configure identity verification, region blocking, data consent, and legal links. Credentials stay in Cerulea APIs.
                    </Typography>
                  </Box>

                  <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: 2.5 }}>
                    <Box component="label" sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
                      <Typography variant="caption" fontWeight={600} sx={{ color: 'var(--c-on-surface)' }}>
                        Identity Check Provider
                      </Typography>
                      <Box
                        component="select"
                        value={compliance.identityProvider}
                        onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                          setCompliance((p) => ({ ...p, identityProvider: e.target.value }))
                        }
                        sx={{
                          width: '100%',
                          borderRadius: 1.5,
                          border: '1px solid var(--c-outline-variant)',
                          bgcolor: 'var(--c-surface-lowest)',
                          color: 'var(--c-on-surface)',
                          px: 1.5,
                          py: 1,
                          fontSize: '0.875rem',
                          outline: 'none',
                        }}
                      >
                        <option value="Sumsub KYC">Sumsub KYC</option>
                        <option value="Chainalysis KYT">Chainalysis KYT</option>
                        <option value="DocuSign">DocuSign</option>
                        <option value="None">None</option>
                      </Box>
                    </Box>

                    <Box component="label" sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
                      <Typography variant="caption" fontWeight={600} sx={{ color: 'var(--c-on-surface)' }}>
                        Verification Level
                      </Typography>
                      <Box
                        component="select"
                        value={compliance.identityLevel}
                        onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                          setCompliance((p) => ({ ...p, identityLevel: e.target.value }))
                        }
                        sx={{
                          width: '100%',
                          borderRadius: 1.5,
                          border: '1px solid var(--c-outline-variant)',
                          bgcolor: 'var(--c-surface-lowest)',
                          color: 'var(--c-on-surface)',
                          px: 1.5,
                          py: 1,
                          fontSize: '0.875rem',
                          outline: 'none',
                        }}
                      >
                        <option value="basic">Basic (Document ID)</option>
                        <option value="liveness">Liveness Check</option>
                        <option value="strict">Strict (Proof of Address)</option>
                      </Box>
                    </Box>
                  </Box>

                  <Box>
                    <Typography variant="caption" fontWeight={600} sx={{ color: 'var(--c-on-surface)', display: 'block', mb: 1 }}>
                      Region Blocking
                    </Typography>
                    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
                      {COUNTRIES.map((c) => {
                        const blocked = compliance.geoBlock.some((g) => g.code === c.code);
                        return (
                          <Button
                            key={c.code}
                            size="small"
                            variant={blocked ? 'contained' : 'outlined'}
                            onClick={() =>
                              setCompliance((p) => ({
                                ...p,
                                geoBlock: blocked ? p.geoBlock.filter((g) => g.code !== c.code) : [...p.geoBlock, c],
                              }))
                            }
                            sx={{
                              borderRadius: '9999px',
                              textTransform: 'none',
                              fontSize: '0.75rem',
                              fontWeight: 600,
                              borderColor: 'var(--c-outline-variant)',
                            }}
                          >
                            {c.label}
                          </Button>
                        );
                      })}
                    </Box>
                  </Box>

                  <FormControlLabel
                    control={
                      <Switch
                        checked={compliance.gdprConsent}
                        onChange={(e) => setCompliance((p) => ({ ...p, gdprConsent: e.target.checked }))}
                      />
                    }
                    label="Enforce Data Consent Tracking & Audit Log Export"
                  />

                  <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: 2.5 }}>
                    <Box component="label" sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
                      <Typography variant="caption" fontWeight={600} sx={{ color: 'var(--c-on-surface)' }}>
                        Terms of Service URL
                      </Typography>
                      <Box
                        component="input"
                        type="text"
                        value={compliance.termsUrl}
                        onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                          setCompliance((p) => ({ ...p, termsUrl: e.target.value }))
                        }
                        sx={{
                          width: '100%',
                          borderRadius: 1.5,
                          border: '1px solid var(--c-outline-variant)',
                          bgcolor: 'var(--c-surface-lowest)',
                          color: 'var(--c-on-surface)',
                          px: 1.5,
                          py: 1,
                          fontSize: '0.875rem',
                          outline: 'none',
                        }}
                      />
                    </Box>
                    <Box component="label" sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
                      <Typography variant="caption" fontWeight={600} sx={{ color: 'var(--c-on-surface)' }}>
                        Privacy Policy URL
                      </Typography>
                      <Box
                        component="input"
                        type="text"
                        value={compliance.privacyUrl}
                        onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                          setCompliance((p) => ({ ...p, privacyUrl: e.target.value }))
                        }
                        sx={{
                          width: '100%',
                          borderRadius: 1.5,
                          border: '1px solid var(--c-outline-variant)',
                          bgcolor: 'var(--c-surface-lowest)',
                          color: 'var(--c-on-surface)',
                          px: 1.5,
                          py: 1,
                          fontSize: '0.875rem',
                          outline: 'none',
                        }}
                      />
                    </Box>
                  </Box>
                </SectionCard>
              )}

              {activeTab === 'gov' && (
                <Stack spacing={3}>
                  {/* 5-Question Governance Profile Solver (STU-079) */}
                  <SectionCard sx={{ mb: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <Stack direction="row" flexWrap="wrap" justifyContent="space-between" alignItems="center" gap={1.5}>
                      <Typography variant="h6" fontWeight={700} sx={{ color: 'var(--c-on-surface)' }}>
                        5-Question Governance Profile Solver
                      </Typography>
                      <Box
                        sx={{
                          px: 1.5,
                          py: 0.5,
                          borderRadius: '9999px',
                          bgcolor: 'var(--c-primary)',
                          color: '#FFFFFF',
                        }}
                      >
                        <Typography variant="caption" fontWeight={700}>
                          Profile: {chosenProfile.name}
                        </Typography>
                      </Box>
                    </Stack>
                    <Typography variant="body2" sx={{ color: 'var(--c-on-surface-variant)' }}>
                      {chosenProfile.summary} Voting period: <strong>{chosenProfile.votingPeriodDays} days</strong> · Constitutional delay:{' '}
                      <strong>{chosenProfile.constitutionalDelayBlocks} blocks</strong>.
                    </Typography>

                    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: 2 }}>
                      <Box component="label" sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
                        <Typography variant="caption" fontWeight={600} sx={{ color: 'var(--c-on-surface)' }}>
                          Instant confirmation vs maximum certainty
                        </Typography>
                        <Box
                          component="select"
                          value={dcfDeclarations.confirmationVsCertainty}
                          onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                            setDcfDeclarations((p) => ({ ...p, confirmationVsCertainty: e.target.value as any }))
                          }
                          sx={{
                            width: '100%',
                            borderRadius: 1.5,
                            border: '1px solid var(--c-outline-variant)',
                            bgcolor: 'var(--c-surface-lowest)',
                            color: 'var(--c-on-surface)',
                            px: 1.5,
                            py: 1,
                            fontSize: '0.875rem',
                            outline: 'none',
                          }}
                        >
                          <option value="instant">Prefer instant confirmation</option>
                          <option value="balanced">Balanced confirmation and certainty</option>
                          <option value="maximum">Prefer maximum certainty</option>
                        </Box>
                      </Box>

                      <Box component="label" sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
                        <Typography variant="caption" fontWeight={600} sx={{ color: 'var(--c-on-surface)' }}>
                          How many organisations run infrastructure
                        </Typography>
                        <Box
                          component="select"
                          value={dcfDeclarations.organisationsCount}
                          onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                            setDcfDeclarations((p) => ({ ...p, organisationsCount: e.target.value as any }))
                          }
                          sx={{
                            width: '100%',
                            borderRadius: 1.5,
                            border: '1px solid var(--c-outline-variant)',
                            bgcolor: 'var(--c-surface-lowest)',
                            color: 'var(--c-on-surface)',
                            px: 1.5,
                            py: 1,
                            fontSize: '0.875rem',
                            outline: 'none',
                          }}
                        >
                          <option value="single">Single organisation</option>
                          <option value="few">A few partner organisations (4–8)</option>
                          <option value="many">Many independent organisations (9+)</option>
                        </Box>
                      </Box>

                      <Box component="label" sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
                        <Typography variant="caption" fontWeight={600} sx={{ color: 'var(--c-on-surface)' }}>
                          Cost of one wrong record
                        </Typography>
                        <Box
                          component="select"
                          value={dcfDeclarations.wrongRecordCost}
                          onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                            setDcfDeclarations((p) => ({ ...p, wrongRecordCost: e.target.value as any }))
                          }
                          sx={{
                            width: '100%',
                            borderRadius: 1.5,
                            border: '1px solid var(--c-outline-variant)',
                            bgcolor: 'var(--c-surface-lowest)',
                            color: 'var(--c-on-surface)',
                            px: 1.5,
                            py: 1,
                            fontSize: '0.875rem',
                            outline: 'none',
                          }}
                        >
                          <option value="low">Low (recoverable operational data)</option>
                          <option value="high">High (financial or contractual impact)</option>
                          <option value="critical">Critical (national or legal registry)</option>
                        </Box>
                      </Box>

                      <Box component="label" sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
                        <Typography variant="caption" fontWeight={600} sx={{ color: 'var(--c-on-surface)' }}>
                          During a network split
                        </Typography>
                        <Box
                          component="select"
                          value={dcfDeclarations.partitionBehaviour}
                          onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                            setDcfDeclarations((p) => ({ ...p, partitionBehaviour: e.target.value as any }))
                          }
                          sx={{
                            width: '100%',
                            borderRadius: 1.5,
                            border: '1px solid var(--c-outline-variant)',
                            bgcolor: 'var(--c-surface-lowest)',
                            color: 'var(--c-on-surface)',
                            px: 1.5,
                            py: 1,
                            fontSize: '0.875rem',
                            outline: 'none',
                          }}
                        >
                          <option value="halt-for-safety">Halt commitment to guarantee safety</option>
                          <option value="keep-serving">Keep serving reads while pausing commits</option>
                        </Box>
                      </Box>

                      <Box component="label" sx={{ display: 'flex', flexDirection: 'column', gap: 0.75, gridColumn: { md: '1 / -1' } }}>
                        <Typography variant="caption" fontWeight={600} sx={{ color: 'var(--c-on-surface)' }}>
                          How long records must remain provable
                        </Typography>
                        <Box
                          component="select"
                          value={dcfDeclarations.provabilitySpan}
                          onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                            setDcfDeclarations((p) => ({ ...p, provabilitySpan: e.target.value as any }))
                          }
                          sx={{
                            width: '100%',
                            borderRadius: 1.5,
                            border: '1px solid var(--c-outline-variant)',
                            bgcolor: 'var(--c-surface-lowest)',
                            color: 'var(--c-on-surface)',
                            px: 1.5,
                            py: 1,
                            fontSize: '0.875rem',
                            outline: 'none',
                          }}
                        >
                          <option value="standard">Standard (1 year)</option>
                          <option value="extended">Extended (5 years)</option>
                          <option value="archival">Archival (10–30 years)</option>
                        </Box>
                      </Box>
                    </Box>
                  </SectionCard>

                  {/* Fixed Safety Limits (STU-079) */}
                  <Box
                    sx={{
                      p: 2,
                      borderRadius: 2.5,
                      bgcolor: 'var(--c-surface-low)',
                      border: '1px solid var(--c-outline-variant)',
                    }}
                  >
                    <Typography variant="caption" fontWeight={700} sx={{ color: 'var(--c-on-surface)', display: 'block', mb: 0.5 }}>
                      Fixed Safety Limits
                    </Typography>
                    {FIXED_SAFETY_LIMITS.map((lim) => (
                      <Typography key={lim} variant="caption" display="block" sx={{ color: 'var(--c-on-surface-variant)' }}>
                        • {lim}
                      </Typography>
                    ))}
                  </Box>

                  {/* 4 Valid Profiles (STU-079) */}
                  <SectionCard sx={{ mb: 0 }}>
                    <Typography variant="h6" fontWeight={700} mb={2} sx={{ color: 'var(--c-on-surface)' }}>
                      Valid Deployment Profiles ({validProfiles.length})
                    </Typography>
                    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: 2 }}>
                      {validProfiles.map((prof) => {
                        const selected = chosenProfile.id === prof.id;
                        return (
                          <Paper
                            key={prof.id}
                            variant="outlined"
                            onClick={() => setSelectedProfileId(prof.id)}
                            sx={{
                              p: 2,
                              borderRadius: 2.5,
                              cursor: 'pointer',
                              borderColor: selected ? 'var(--c-primary)' : 'var(--c-outline-variant)',
                              bgcolor: selected ? 'var(--c-surface-low)' : 'var(--c-surface-lowest)',
                              boxShadow: selected ? '0 0 0 1px var(--c-primary)' : 'none',
                            }}
                          >
                            <Stack direction="row" justifyContent="space-between" alignItems="center" mb={0.5}>
                              <Typography variant="subtitle2" fontWeight={700} sx={{ color: 'var(--c-on-surface)' }}>
                                {prof.name}
                              </Typography>
                              {selected && <CheckCircleIcon color="primary" fontSize="small" />}
                            </Stack>
                            <Typography variant="caption" sx={{ color: 'var(--c-on-surface-variant)', display: 'block', mb: 0.75 }}>
                              {prof.summary}
                            </Typography>
                            <Typography variant="caption" sx={{ color: 'var(--c-on-surface-variant)', display: 'block' }}>
                              <strong>Partition:</strong> {prof.partitionChoice}
                            </Typography>
                            <Typography variant="caption" color="warning.main" sx={{ display: 'block', mt: 0.5 }}>
                              <strong>Trade-off:</strong> {prof.recedesNotice}
                            </Typography>
                          </Paper>
                        );
                      })}
                    </Box>
                  </SectionCard>

                  {/* 4-Class Threshold Table (STU-080) */}
                  <Paper
                    variant="outlined"
                    sx={{
                      borderRadius: 3,
                      overflow: 'hidden',
                      bgcolor: 'var(--c-surface-lowest)',
                      borderColor: 'var(--c-outline-variant)',
                    }}
                  >
                    <Box
                      sx={{
                        px: 3,
                        py: 2,
                        borderBottom: '1px solid var(--c-outline-variant)',
                        display: 'flex',
                        flexWrap: 'wrap',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 1,
                      }}
                    >
                      <Typography variant="h6" fontWeight={700} sx={{ color: 'var(--c-on-surface)' }}>
                        Class Thresholds &amp; Consequences
                      </Typography>
                      <Typography variant="caption" sx={{ color: 'var(--c-on-surface-variant)' }}>
                        Voting period: <strong>{chosenProfile.votingPeriodDays}d</strong> · Delay:{' '}
                        <strong>{chosenProfile.constitutionalDelayBlocks} blocks</strong> · Custody:{' '}
                        <strong>{chosenProfile.custodyIntervalBlocks} blocks</strong>
                      </Typography>
                    </Box>
                    <TableContainer>
                      <Table size="small">
                        <TableHead sx={{ bgcolor: 'var(--c-surface-low)' }}>
                          <TableRow>
                            <TableCell sx={{ fontWeight: 700 }}>Transaction Class</TableCell>
                            <TableCell sx={{ fontWeight: 700 }}>Weight Threshold</TableCell>
                            <TableCell sx={{ fontWeight: 700 }}>Quorum</TableCell>
                            <TableCell sx={{ fontWeight: 700 }}>Release Delay</TableCell>
                          </TableRow>
                        </TableHead>
                        <TableBody>
                          {chosenProfile.classTable.map((row) => (
                            <TableRow key={row.txClass}>
                              <TableCell sx={{ fontWeight: 700 }}>{row.txClass}</TableCell>
                              <TableCell sx={{ fontFamily: 'var(--font-mono, monospace)' }}>{row.thresholdPct}%</TableCell>
                              <TableCell sx={{ fontFamily: 'var(--font-mono, monospace)' }}>{row.quorumPct}%</TableCell>
                              <TableCell>{row.delayBlocks === 0 ? 'None' : `${row.delayBlocks} blocks`}</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </TableContainer>
                  </Paper>

                  {/* Government Posture Panel (STU-081) */}
                  <SectionCard sx={{ mb: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <Stack direction="row" flexWrap="wrap" justifyContent="space-between" alignItems="center" gap={2}>
                      <Box sx={{ maxWidth: 640 }}>
                        <Typography variant="h6" fontWeight={700} sx={{ color: 'var(--c-on-surface)' }}>
                          Government Posture
                        </Typography>
                        <Typography variant="caption" sx={{ color: 'var(--c-on-surface-variant)' }}>
                          Standard defaults for Cerulea for Government: multi-organisation governance, 3,650-day retention (10 years grievance, 30 years legal audit), and residency lock.
                        </Typography>
                      </Box>
                      <FormControlLabel
                        control={
                          <Switch
                            checked={applyGovtPosture}
                            disabled={activeDivision === 'govt'}
                            onChange={(e) => setApplyGovtPosture(e.target.checked)}
                          />
                        }
                        label="Apply Government Posture"
                      />
                    </Stack>
                    {applyGovtPosture && (
                      <Box component="label" sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
                        <Typography variant="caption" fontWeight={600} sx={{ color: 'var(--c-on-surface)' }}>
                          Organisations whose agreement structural changes require (comma-separated)
                        </Typography>
                        <Box
                          component="input"
                          type="text"
                          value={govtOrganisations}
                          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setGovtOrganisations(e.target.value)}
                          sx={{
                            width: '100%',
                            borderRadius: 1.5,
                            border: '1px solid var(--c-outline-variant)',
                            bgcolor: 'var(--c-surface-lowest)',
                            color: 'var(--c-on-surface)',
                            px: 1.5,
                            py: 1,
                            fontSize: '0.875rem',
                            outline: 'none',
                          }}
                        />
                      </Box>
                    )}
                  </SectionCard>
                </Stack>
              )}
          </Box>
        </Fade>
      </Box>

      {/* Docked Stitch Action Footer */}
      <Box
        sx={{
          bgcolor: 'var(--c-surface-lowest)',
          borderTop: '1px solid var(--c-outline-variant)',
          px: { xs: 2, md: 4 },
          py: 1.5,
        }}
      >
        <Box sx={{ maxWidth: 1040, mx: 'auto', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2 }}>
          <Button
            variant="outlined"
            startIcon={<ArrowBackIcon />}
            onClick={goPrev}
            sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600, borderColor: 'var(--c-outline-variant)', color: 'var(--c-on-surface)' }}
          >
            Back
          </Button>
          <Stack direction="row" spacing={1.5} alignItems="center">
            <Button
              variant="outlined"
              startIcon={<QuestionMarkIcon />}
              onClick={() => setHelpOpen(true)}
              sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600, borderColor: 'var(--c-outline-variant)', color: 'var(--c-on-surface)' }}
            >
              Help
            </Button>
            <Button
              variant="contained"
              onClick={handleSaveAndNext}
              endIcon={<ArrowForwardIcon />}
              sx={{ borderRadius: 2, px: 3, textTransform: 'none', fontWeight: 700 }}
            >
              Save &amp; Next
            </Button>
          </Stack>
        </Box>
      </Box>

      <Dialog open={helpOpen} onClose={() => setHelpOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>{helpContent.title}</span>
          <IconButton onClick={() => setHelpOpen(false)}><CloseIcon /></IconButton>
        </DialogTitle>
        <DialogContent dividers>
          <Typography variant="body1" color="text.secondary">
            {helpContent.text}
          </Typography>
        </DialogContent>
      </Dialog>
    </Box>
  );
}
