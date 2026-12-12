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

const FloatingIsland = styled(Paper)(({ theme }) => ({
  background: theme.palette.mode === 'light' ? 'rgba(255, 255, 255, 0.95)' : 'rgba(20, 20, 23, 0.95)',
  backdropFilter: 'blur(16px)',
  border: `1px solid ${theme.palette.divider}`,
  boxShadow: '0 20px 40px -8px rgba(0, 0, 0, 0.3)',
  borderRadius: 100,
  padding: '8px 24px',
  display: 'flex',
  alignItems: 'center',
  gap: 16,
  zIndex: 1000,
  pointerEvents: 'auto',
}));

const StepPill = styled(Paper)(({ theme }) => ({
  background: theme.palette.mode === 'light' ? 'rgba(255, 255, 255, 0.9)' : 'rgba(20, 20, 23, 0.9)',
  backdropFilter: 'blur(10px)',
  border: `1px solid ${theme.palette.divider}`,
  borderRadius: 100,
  padding: '8px 20px',
  display: 'flex',
  alignItems: 'center',
  gap: 12,
  boxShadow: '0 4px 12px rgba(0,0,0,0.1)',
  pointerEvents: 'auto',
}));

const PhaseSidebar = styled(Box)(({ theme }) => ({
  width: 260,
  height: '100%',
  borderRight: `1px solid ${theme.palette.divider}`,
  display: 'flex',
  flexDirection: 'column',
  background: theme.palette.mode === 'light' ? 'rgba(255,255,255,0.5)' : 'rgba(10,10,12,0.5)',
  backdropFilter: 'blur(20px)',
  paddingTop: 80,
}));

const PhaseItem = styled(Box, { shouldForwardProp: (p) => p !== 'active' })<{ active?: boolean }>(({ theme, active }) => ({
  padding: '16px 24px',
  cursor: 'pointer',
  display: 'flex',
  alignItems: 'center',
  gap: 16,
  borderLeft: `3px solid ${active ? theme.palette.primary.main : 'transparent'}`,
  background: active ? alpha(theme.palette.primary.main, 0.05) : 'transparent',
  color: active ? theme.palette.primary.main : theme.palette.text.secondary,
  transition: 'all 0.2s ease',
  '&:hover': {
    background: active ? alpha(theme.palette.primary.main, 0.08) : alpha(theme.palette.action.hover, 0.5),
    color: active ? theme.palette.primary.main : theme.palette.text.primary,
  },
}));

const Workspace = styled(Box)({
  flex: 1,
  height: '100%',
  position: 'relative',
  overflow: 'auto',
  display: 'flex',
  flexDirection: 'column',
  paddingTop: 80,
  paddingBottom: 100,
  paddingLeft: 40,
  paddingRight: 40,
});

const SectionCard = styled(Paper)(({ theme }) => ({
  padding: 28,
  borderRadius: 20,
  border: `1px solid ${theme.palette.divider}`,
  background: theme.palette.mode === 'light' ? 'rgba(255,255,255,0.7)' : 'rgba(20,20,24,0.7)',
  backdropFilter: 'blur(12px)',
  marginBottom: 20,
}));

const safeNum = (val: string) => {
  const n = Number(val);
  return Number.isNaN(n) ? 0 : n;
};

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

  // STU-074: Four production tabs
  const tabs: Array<{ key: TabKey; label: string; icon: React.ReactNode }> = [
    { key: 'rev', label: 'Revenue', icon: <MonetizationOnIcon fontSize="small" /> },
    { key: 'pay', label: 'Payments', icon: <PaymentIcon fontSize="small" /> },
    { key: 'comp', label: 'Compliance', icon: <GavelIcon fontSize="small" /> },
    { key: 'gov', label: 'Governance and policies', icon: <AccountBalanceIcon fontSize="small" /> },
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
      const blueprint = {
        ...current.blueprint,
        economics: {
          ...(current.blueprint.economics ?? {}),
          currency: revenue.currency,
          revenue: { ...fiatRevenue, meteredRateMinorUnits: Math.round(meteredRate * 100), meteredRateScale: 2 },
          payments,
        },
        governance: { ...(current.blueprint.governance ?? {}), ...governancePayload, compliance, dcfDeclarations },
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
    <Box sx={{ width: '100%', position: 'fixed', inset: 0, top: 64, bgcolor: 'background.default', display: 'flex', flexDirection: 'column' }}>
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

      <Box sx={{ position: 'absolute', top: 24, left: '50%', transform: 'translateX(-50%)', zIndex: 10, pointerEvents: 'none' }}>
        <StepPill>
          <Typography variant="overline" fontWeight={800} color="primary" sx={{ letterSpacing: 1, lineHeight: 1 }}>STEP 4 OF 6</Typography>
          <Divider orientation="vertical" flexItem sx={{ height: 14, my: 'auto', opacity: 0.5 }} />
          <Typography variant="subtitle2" fontWeight={700}>Economics</Typography>
        </StepPill>
      </Box>

      <Box sx={{ flex: 1, display: 'flex', overflow: 'hidden' }}>
        <PhaseSidebar>
          <Box sx={{ px: 2.5, pb: 2 }}>
            <Typography variant="overline" fontWeight={800} color="text.disabled" fontSize="0.6rem">STEP 4 OF 6</Typography>
            <Typography variant="subtitle1" fontWeight={800}>Economics</Typography>
            <Typography variant="caption" color="text.secondary">Fiat billing, compliance, and governance.</Typography>
          </Box>
          <Stack spacing={0.5} sx={{ px: 1.5 }}>
            {tabs.map((t) => (
              <PhaseItem key={t.key} active={activeTab === t.key} onClick={() => setActiveTab(t.key)}>
                {t.icon}
                <Typography variant="subtitle2" fontWeight={700}>{t.label}</Typography>
              </PhaseItem>
            ))}
          </Stack>
        </PhaseSidebar>

        <Workspace>
          <Fade in key={activeTab} timeout={250}>
            <Box sx={{ maxWidth: 1040, width: '100%', mx: 'auto' }}>
              {activeTab === 'rev' && (
                <Stack spacing={3}>
                  <Box>
                    <Typography variant="h4" fontWeight={900}>Revenue</Typography>
                    <Typography variant="body2" color="text.secondary">
                      Configure fiat billing models, currency, trial period, metering, and customer tiers.
                    </Typography>
                  </Box>
                  <SectionCard>
                    <Grid container spacing={3}>
                      <Grid xs={12} md={4}>
                        <FormControl fullWidth>
                          <InputLabel>Billing Model</InputLabel>
                          <Select
                            value={revenue.billingModel}
                            label="Billing Model"
                            onChange={(e) => setRevenue((p) => ({ ...p, billingModel: e.target.value }))}
                          >
                            <MenuItem value="subscription">Subscription</MenuItem>
                            <MenuItem value="metered">Metered Usage</MenuItem>
                            <MenuItem value="hybrid">Hybrid (Tier + Overage)</MenuItem>
                            <MenuItem value="one-time">One-Time Licence</MenuItem>
                          </Select>
                        </FormControl>
                      </Grid>
                      <Grid xs={12} md={4}>
                        <FormControl fullWidth>
                          <InputLabel>Fiat Currency</InputLabel>
                          <Select
                            value={revenue.currency}
                            label="Fiat Currency"
                            onChange={(e) => setRevenue((p) => ({ ...p, currency: e.target.value }))}
                          >
                            <MenuItem value="USD">USD ($)</MenuItem>
                            <MenuItem value="EUR">EUR (€)</MenuItem>
                            <MenuItem value="GBP">GBP (£)</MenuItem>
                            <MenuItem value="INR">INR (₹)</MenuItem>
                            <MenuItem value="SGD">SGD (S$)</MenuItem>
                            <MenuItem value="JPY">JPY (¥)</MenuItem>
                          </Select>
                        </FormControl>
                      </Grid>
                      <Grid xs={12} md={4}>
                        <TextField
                          type="number"
                          label="Trial Period (Days)"
                          fullWidth
                          value={revenue.trialDays}
                          onChange={(e) => setRevenue((p) => ({ ...p, trialDays: safeNum(e.target.value) }))}
                        />
                      </Grid>
                      <Grid xs={12} md={4}>
                        <TextField
                          type="number"
                          label="Metered Rate (per unit)"
                          fullWidth
                          value={revenue.meteredRate}
                          onChange={(e) => setRevenue((p) => ({ ...p, meteredRate: safeNum(e.target.value) }))}
                          disabled={revenue.billingModel === 'subscription'}
                        />
                      </Grid>
                      <Grid xs={12} md={4}>
                        <TextField
                          label="Metered Unit"
                          fullWidth
                          value={revenue.meteredUnit}
                          onChange={(e) => setRevenue((p) => ({ ...p, meteredUnit: e.target.value }))}
                          disabled={revenue.billingModel === 'subscription'}
                        />
                      </Grid>
                      <Grid xs={12} md={4}>
                        <TextField
                          type="number"
                          label="Monthly Cap (0 = Unlimited)"
                          fullWidth
                          value={revenue.meteredCap}
                          onChange={(e) => setRevenue((p) => ({ ...p, meteredCap: safeNum(e.target.value) }))}
                        />
                      </Grid>
                    </Grid>
                  </SectionCard>

                  <SectionCard>
                    <Stack direction="row" justifyContent="space-between" alignItems="center" mb={2}>
                      <Typography variant="h6" fontWeight={800}>Customer Pricing Tiers</Typography>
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
                      >
                        Add Tier
                      </Button>
                    </Stack>
                    <Grid container spacing={2}>
                      {revenue.tiers.map((t, i) => (
                        <Grid xs={12} md={4} key={i}>
                          <Paper variant="outlined" sx={{ p: 2, borderRadius: 3, position: 'relative' }}>
                            <IconButton
                              size="small"
                              sx={{ position: 'absolute', top: 6, right: 6 }}
                              onClick={() => setRevenue((p) => ({ ...p, tiers: p.tiers.filter((_, idx) => idx !== i) }))}
                            >
                              <CloseIcon fontSize="small" />
                            </IconButton>
                            <Stack spacing={1.5}>
                              <TextField
                                size="small"
                                label="Tier Name"
                                value={t.name}
                                onChange={(e) =>
                                  setRevenue((p) => ({
                                    ...p,
                                    tiers: p.tiers.map((x, idx) => (idx === i ? { ...x, name: e.target.value } : x)),
                                  }))
                                }
                              />
                              <TextField
                                size="small"
                                type="number"
                                label={`Monthly (${revenue.currency})`}
                                value={t.monthly}
                                onChange={(e) =>
                                  setRevenue((p) => ({
                                    ...p,
                                    tiers: p.tiers.map((x, idx) => (idx === i ? { ...x, monthly: safeNum(e.target.value) } : x)),
                                  }))
                                }
                              />
                              <TextField
                                size="small"
                                label="Included Limit"
                                value={t.limit}
                                onChange={(e) =>
                                  setRevenue((p) => ({
                                    ...p,
                                    tiers: p.tiers.map((x, idx) => (idx === i ? { ...x, limit: e.target.value } : x)),
                                  }))
                                }
                              />
                            </Stack>
                          </Paper>
                        </Grid>
                      ))}
                    </Grid>
                  </SectionCard>
                </Stack>
              )}

              {activeTab === 'pay' && (
                <Stack spacing={3}>
                  <Box>
                    <Typography variant="h4" fontWeight={900}>Payments</Typography>
                    <Typography variant="body2" color="text.secondary">
                      Select your fiat payment provider and checkout mode. Provider credentials are stored in Cerulea APIs and never in the browser.
                    </Typography>
                  </Box>
                  <Alert severity="info">
                    No token, gas, staking, slashing, or wallet controls exist in Cerulea. Settlements run in fiat currency.
                  </Alert>
                  <SectionCard>
                    <Grid container spacing={3}>
                      <Grid xs={12} md={6}>
                        <FormControl fullWidth>
                          <InputLabel>Fiat Payment Provider</InputLabel>
                          <Select
                            value={payments.fiatProvider}
                            label="Fiat Payment Provider"
                            onChange={(e) => setPayments((p) => ({ ...p, fiatProvider: e.target.value }))}
                          >
                            <MenuItem value="Stripe">Stripe</MenuItem>
                            <MenuItem value="PayPal">PayPal</MenuItem>
                            <MenuItem value="Lemon Squeezy">Lemon Squeezy</MenuItem>
                            <MenuItem value="Razorpay">Razorpay</MenuItem>
                          </Select>
                        </FormControl>
                      </Grid>
                      <Grid xs={12} md={6}>
                        <FormControl fullWidth>
                          <InputLabel>Checkout Choice</InputLabel>
                          <Select
                            value={payments.checkoutChoice}
                            label="Checkout Choice"
                            onChange={(e) => setPayments((p) => ({ ...p, checkoutChoice: e.target.value }))}
                          >
                            <MenuItem value="hosted">Hosted Payment Page (Recommended)</MenuItem>
                            <MenuItem value="invoice">Invoice with 30-Day Terms</MenuItem>
                          </Select>
                        </FormControl>
                      </Grid>
                    </Grid>
                  </SectionCard>
                </Stack>
              )}

              {activeTab === 'comp' && (
                <Stack spacing={3}>
                  <Box>
                    <Typography variant="h4" fontWeight={900}>Compliance</Typography>
                    <Typography variant="body2" color="text.secondary">
                      Configure identity verification, region blocking, data consent, and legal links. Credentials stay in Cerulea APIs.
                    </Typography>
                  </Box>
                  <SectionCard>
                    <Grid container spacing={3}>
                      <Grid xs={12} md={6}>
                        <FormControl fullWidth>
                          <InputLabel>Identity Check Provider</InputLabel>
                          <Select
                            value={compliance.identityProvider}
                            label="Identity Check Provider"
                            onChange={(e) => setCompliance((p) => ({ ...p, identityProvider: e.target.value }))}
                          >
                            <MenuItem value="Sumsub KYC">Sumsub KYC</MenuItem>
                            <MenuItem value="Chainalysis KYT">Chainalysis KYT</MenuItem>
                            <MenuItem value="DocuSign">DocuSign</MenuItem>
                            <MenuItem value="None">None</MenuItem>
                          </Select>
                        </FormControl>
                      </Grid>
                      <Grid xs={12} md={6}>
                        <FormControl fullWidth>
                          <InputLabel>Verification Level</InputLabel>
                          <Select
                            value={compliance.identityLevel}
                            label="Verification Level"
                            onChange={(e) => setCompliance((p) => ({ ...p, identityLevel: e.target.value }))}
                          >
                            <MenuItem value="basic">Basic (Document ID)</MenuItem>
                            <MenuItem value="liveness">Liveness Check</MenuItem>
                            <MenuItem value="strict">Strict (Proof of Address)</MenuItem>
                          </Select>
                        </FormControl>
                      </Grid>
                      <Grid xs={12}>
                        <Autocomplete
                          multiple
                          options={COUNTRIES}
                          getOptionLabel={(option) => option.label}
                          value={compliance.geoBlock}
                          onChange={(_, val) => setCompliance((p) => ({ ...p, geoBlock: val }))}
                          renderInput={(params) => <TextField {...params} label="Region Blocking" placeholder="Select countries" />}
                        />
                      </Grid>
                      <Grid xs={12}>
                        <FormControlLabel
                          control={
                            <Switch
                              checked={compliance.gdprConsent}
                              onChange={(e) => setCompliance((p) => ({ ...p, gdprConsent: e.target.checked }))}
                            />
                          }
                          label="Enforce Data Consent Tracking"
                        />
                      </Grid>
                      <Grid xs={12} md={6}>
                        <TextField
                          label="Terms of Service URL"
                          fullWidth
                          value={compliance.termsUrl}
                          onChange={(e) => setCompliance((p) => ({ ...p, termsUrl: e.target.value }))}
                        />
                      </Grid>
                      <Grid xs={12} md={6}>
                        <TextField
                          label="Privacy Policy URL"
                          fullWidth
                          value={compliance.privacyUrl}
                          onChange={(e) => setCompliance((p) => ({ ...p, privacyUrl: e.target.value }))}
                        />
                      </Grid>
                    </Grid>
                  </SectionCard>
                </Stack>
              )}

              {activeTab === 'gov' && (
                <Stack spacing={3}>
                  <Box>
                    <Typography variant="h4" fontWeight={900}>Governance and policies</Typography>
                    <Typography variant="body2" color="text.secondary">
                      Answer the five plain-language questions to generate valid Dynamic Consensus Framework profiles within fixed safety limits.
                    </Typography>
                  </Box>

                  {/* 5 Plain-Language Questions (STU-079) */}
                  <SectionCard>
                    <Typography variant="h6" fontWeight={800} mb={2}>1. Five Declarations</Typography>
                    <Grid container spacing={2.5}>
                      <Grid xs={12} md={6}>
                        <FormControl fullWidth size="small">
                          <InputLabel>Instant confirmation vs maximum certainty</InputLabel>
                          <Select
                            label="Instant confirmation vs maximum certainty"
                            value={dcfDeclarations.confirmationVsCertainty}
                            onChange={(e) => setDcfDeclarations((p) => ({ ...p, confirmationVsCertainty: e.target.value as any }))}
                          >
                            <MenuItem value="instant">Prefer instant confirmation</MenuItem>
                            <MenuItem value="balanced">Balanced confirmation and certainty</MenuItem>
                            <MenuItem value="maximum">Prefer maximum certainty</MenuItem>
                          </Select>
                        </FormControl>
                      </Grid>
                      <Grid xs={12} md={6}>
                        <FormControl fullWidth size="small">
                          <InputLabel>How many organisations run infrastructure</InputLabel>
                          <Select
                            label="How many organisations run infrastructure"
                            value={dcfDeclarations.organisationsCount}
                            onChange={(e) => setDcfDeclarations((p) => ({ ...p, organisationsCount: e.target.value as any }))}
                          >
                            <MenuItem value="single">Single organisation</MenuItem>
                            <MenuItem value="few">A few partner organisations (4–8)</MenuItem>
                            <MenuItem value="many">Many independent organisations (9+)</MenuItem>
                          </Select>
                        </FormControl>
                      </Grid>
                      <Grid xs={12} md={6}>
                        <FormControl fullWidth size="small">
                          <InputLabel>Cost of one wrong record</InputLabel>
                          <Select
                            label="Cost of one wrong record"
                            value={dcfDeclarations.wrongRecordCost}
                            onChange={(e) => setDcfDeclarations((p) => ({ ...p, wrongRecordCost: e.target.value as any }))}
                          >
                            <MenuItem value="low">Low (recoverable operational data)</MenuItem>
                            <MenuItem value="high">High (financial or contractual impact)</MenuItem>
                            <MenuItem value="critical">Critical (national or legal registry)</MenuItem>
                          </Select>
                        </FormControl>
                      </Grid>
                      <Grid xs={12} md={6}>
                        <FormControl fullWidth size="small">
                          <InputLabel>During a network split</InputLabel>
                          <Select
                            label="During a network split"
                            value={dcfDeclarations.partitionBehaviour}
                            onChange={(e) => setDcfDeclarations((p) => ({ ...p, partitionBehaviour: e.target.value as any }))}
                          >
                            <MenuItem value="halt-for-safety">Halt commitment to guarantee safety</MenuItem>
                            <MenuItem value="keep-serving">Keep serving reads while pausing commits</MenuItem>
                          </Select>
                        </FormControl>
                      </Grid>
                      <Grid xs={12} md={6}>
                        <FormControl fullWidth size="small">
                          <InputLabel>How long records must remain provable</InputLabel>
                          <Select
                            label="How long records must remain provable"
                            value={dcfDeclarations.provabilitySpan}
                            onChange={(e) => setDcfDeclarations((p) => ({ ...p, provabilitySpan: e.target.value as any }))}
                          >
                            <MenuItem value="standard">Standard (1 year)</MenuItem>
                            <MenuItem value="extended">Extended (5 years)</MenuItem>
                            <MenuItem value="archival">Archival (10–30 years)</MenuItem>
                          </Select>
                        </FormControl>
                      </Grid>
                    </Grid>
                  </SectionCard>

                  {/* Fixed Safety Limits + What Recedes (STU-079) */}
                  <Alert severity="info">
                    <Typography variant="subtitle2" fontWeight={800} gutterBottom>Fixed Safety Limits</Typography>
                    {FIXED_SAFETY_LIMITS.map((lim) => (
                      <Typography key={lim} variant="caption" display="block">• {lim}</Typography>
                    ))}
                  </Alert>

                  {/* 4 Valid Profiles (STU-079) */}
                  <SectionCard>
                    <Typography variant="h6" fontWeight={800} mb={2}>2. Valid Deployment Profiles ({validProfiles.length})</Typography>
                    <Grid container spacing={2}>
                      {validProfiles.map((prof) => {
                        const selected = chosenProfile.id === prof.id;
                        return (
                          <Grid xs={12} md={6} key={prof.id}>
                            <Paper
                              variant="outlined"
                              onClick={() => setSelectedProfileId(prof.id)}
                              sx={{
                                p: 2,
                                borderRadius: 3,
                                cursor: 'pointer',
                                borderColor: selected ? 'primary.main' : 'divider',
                                bgcolor: selected ? alpha(theme.palette.primary.main, 0.05) : 'transparent',
                              }}
                            >
                              <Stack direction="row" justifyContent="space-between" alignItems="center" mb={0.5}>
                                <Typography variant="subtitle1" fontWeight={800}>{prof.name}</Typography>
                                {selected && <CheckCircleIcon color="primary" fontSize="small" />}
                              </Stack>
                              <Typography variant="body2" color="text.secondary" mb={1}>{prof.summary}</Typography>
                              <Typography variant="caption" color="text.secondary" display="block">
                                <strong>Partition:</strong> {prof.partitionChoice}
                              </Typography>
                              <Typography variant="caption" color="warning.main" display="block" mt={0.5}>
                                <strong>Trade-off:</strong> {prof.recedesNotice}
                              </Typography>
                            </Paper>
                          </Grid>
                        );
                      })}
                    </Grid>
                  </SectionCard>

                  {/* 4 Class Thresholds (STU-080) */}
                  <SectionCard>
                    <Typography variant="h6" fontWeight={800} mb={1}>3. Class Thresholds &amp; Consequences</Typography>
                    <Typography variant="body2" color="text.secondary" mb={2}>
                      Voting period: <strong>{chosenProfile.votingPeriodDays} days</strong> · Constitutional delay: <strong>{chosenProfile.constitutionalDelayBlocks} blocks</strong> · Custody interval: <strong>{chosenProfile.custodyIntervalBlocks} blocks</strong>
                    </Typography>
                    <TableContainer component={Paper} variant="outlined">
                      <Table size="small">
                        <TableHead>
                          <TableRow>
                            <TableCell>Transaction Class</TableCell>
                            <TableCell>Weight Threshold</TableCell>
                            <TableCell>Quorum</TableCell>
                            <TableCell>Release Delay</TableCell>
                          </TableRow>
                        </TableHead>
                        <TableBody>
                          {chosenProfile.classTable.map((row) => (
                            <TableRow key={row.txClass}>
                              <TableCell sx={{ fontWeight: 700 }}>{row.txClass}</TableCell>
                              <TableCell>{row.thresholdPct}%</TableCell>
                              <TableCell>{row.quorumPct}%</TableCell>
                              <TableCell>{row.delayBlocks === 0 ? 'None' : `${row.delayBlocks} blocks`}</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </TableContainer>
                  </SectionCard>

                  {/* Government Posture Panel (STU-081) */}
                  <SectionCard>
                    <Stack direction="row" justifyContent="space-between" alignItems="center" mb={1.5}>
                      <Box>
                        <Typography variant="h6" fontWeight={800}>4. Government Posture</Typography>
                        <Typography variant="caption" color="text.secondary">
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
                      <TextField
                        fullWidth
                        size="small"
                        label="Organisations whose agreement structural changes require (comma-separated)"
                        value={govtOrganisations}
                        onChange={(e) => setGovtOrganisations(e.target.value)}
                      />
                    )}
                  </SectionCard>
                </Stack>
              )}
            </Box>
          </Fade>
        </Workspace>
      </Box>

      <Box sx={{ position: 'absolute', bottom: 32, left: '50%', transform: 'translateX(-50%)', zIndex: 100 }}>
        <FloatingIsland elevation={6}>
          <IconButton onClick={goPrev} size="small" sx={{ border: '1px solid', borderColor: 'divider' }}>
            <ArrowBackIcon />
          </IconButton>
          <Divider orientation="vertical" flexItem sx={{ height: 20, my: 'auto' }} />
          <IconButton size="small" color="primary" onClick={() => setHelpOpen(true)}>
            <QuestionMarkIcon fontSize="small" />
          </IconButton>
          <Divider orientation="vertical" flexItem sx={{ height: 20, my: 'auto' }} />
          <Button variant="contained" onClick={handleSaveAndNext} endIcon={<ArrowForwardIcon />} sx={{ borderRadius: 100, px: 3, fontWeight: 700 }}>
            Save &amp; Next
          </Button>
        </FloatingIsland>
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
