'use client';

import React, { useEffect, useMemo, useState } from "react";
import StepGuidance from '@/components/studio/StepGuidance';
import { useStudio } from '@/context/StudioContext';
import {
  Box, Button, Divider, IconButton, Stack, Typography, TextField,
  Select, MenuItem, Chip, Checkbox, FormControlLabel, Switch, Paper, 
  Tooltip, Fade,  FormControl, InputLabel, Slider, Autocomplete,
  Table, TableBody, TableCell, TableContainer, TableHead, TableRow,
  Dialog, DialogTitle, DialogContent
} from "@mui/material";
import Grid from '@mui/material/GridLegacy';
import { useTheme, styled, alpha } from "@mui/material/styles";
import { useRouter, useSearchParams } from "next/navigation";

// Icons
import ArrowBackIcon from "@mui/icons-material/KeyboardArrowLeft";
import ArrowForwardIcon from "@mui/icons-material/KeyboardArrowRight";
import AddIcon from "@mui/icons-material/Add";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import MonetizationOnIcon from "@mui/icons-material/MonetizationOn";
import TokenIcon from "@mui/icons-material/Token";
import AccountBalanceIcon from "@mui/icons-material/AccountBalance";
import GavelIcon from "@mui/icons-material/Gavel";
import AccountBalanceWalletIcon from "@mui/icons-material/AccountBalanceWallet";
import VerifiedUserIcon from "@mui/icons-material/VerifiedUser";
import ShowChartIcon from "@mui/icons-material/ShowChart";
import PieChartIcon from "@mui/icons-material/PieChart";
import ReceiptLongIcon from "@mui/icons-material/ReceiptLong";
import QuestionMarkIcon from '@mui/icons-material/QuestionMark';
import CloseIcon from '@mui/icons-material/Close';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';

/* ------------------ Styled Components ------------------ */

// 1. Navigation Dock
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

// 2. Step Indicator Pill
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

// 3. The Left Sidebar (Navigation)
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

// 4. Sidebar Item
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
  }
}));

// 5. Main Workspace
const Workspace = styled(Box)(({ theme }) => ({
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
}));

// 6. Section Card
const SectionCard = styled(Paper)(({ theme }) => ({
  padding: 32,
  borderRadius: 24,
  border: `1px solid ${theme.palette.divider}`,
  background: theme.palette.mode === 'light' ? 'rgba(255,255,255,0.6)' : 'rgba(20,20,24,0.6)',
  backdropFilter: 'blur(12px)',
  marginBottom: 24,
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

/* ------------------ Domain Helpers ------------------ */
function safeNum(x: any, fallback = 0) {
  const n = Number(x);
  return Number.isFinite(n) ? n : fallback;
}

// Country list for Compliance
const COUNTRIES = [
  { code: 'US', label: 'United States' }, { code: 'CN', label: 'China' },
  { code: 'RU', label: 'Russia' }, { code: 'KP', label: 'North Korea' },
  { code: 'GB', label: 'United Kingdom' }, { code: 'CA', label: 'Canada' },
  { code: 'DE', label: 'Germany' }, { code: 'FR', label: 'France' },
];

/* ------------------ Component ------------------ */
export default function Step3({ goPrev, goNext, projectId }: { goPrev?: () => void; goNext?: () => void; projectId: string | null }) {
  const theme = useTheme();
  const router = useRouter();
  const sp = useSearchParams();
  const {
    projectId: ctxProjectId,
    projectType: ctxProjectType,
    selectedModules: ctxModules,
    dcfAnswers: ctxDcfAnswers,
    setStudioState,
    saveDraftToApi,
  } = useStudio();

  // Resolution
  const [resolvedId, setResolvedId] = useState<string | null>(projectId || ctxProjectId || null);
  useEffect(() => {
    if (!resolvedId) {
       setResolvedId(sp?.get('projectId') || ctxProjectId || null);
    }
  }, [projectId, sp, resolvedId, ctxProjectId]);

  // State
  const [projectType, setProjectType] = useState<"dapp" | "blockchain">("dapp");
  const [activeTab, setActiveTab] = useState("rev");
  const [isHelpOpen, setIsHelpOpen] = useState(false);

  // --- DAPP DATA ---
  const [dappRevenue, setDappRevenue] = useState({
    modes: [] as string[], currency: 'USD',
    billingModel: "hybrid", trialDays: 14,
    meteredRate: 0.05, meteredUnit: 'request', meteredCap: 0,
    tiers: [
       { name: 'Starter', monthly: 0, annual: 0, limit: '1k req/mo' },
       { name: 'Pro', monthly: 29, annual: 290, limit: '100k req/mo' }
    ]
  });
  const [dappAssets, setDappAssets] = useState({
    erc20: { name: "Governance Token", symbol: "GOV", supply: 10000000, mintable: true, burnable: true, blacklist: false },
    nft: { 
       name: "Membership Pass", symbol: "PASS", supply: 5000, price: 0.1, 
       metadataStorage: "ipfs", soulbound: false, royaltyEnforcement: "standard", reveal: false 
    }
  });
  const [dappFees, setDappFees] = useState({
    platformFee: 2.5, referralFee: 1.0,
    minPayout: 50, payoutSchedule: 'weekly', chargebackMode: 'manual',
    splits: [{ label: 'Treasury', address: '', pct: 90 }, { label: 'Dev Fund', address: '', pct: 10 }]
  });
  const [dappPayments, setDappPayments] = useState({
    fiatEnabled: true, cryptoEnabled: true,
    fiatProvider: 'Stripe', cryptoTokens: ['USDC', 'ETH'],
    treasury: '', settlementTime: 'T+2',
    checkoutTheme: 'dark', successUrl: '', cancelUrl: ''
  });
  const [dappCompliance, setDappCompliance] = useState({
    kycProvider: 'Sumsub', kycLevel: 'basic',
    geoBlock: [] as any[], gdprCompliant: true,
    apiKey: '', termsUrl: '', privacyUrl: ''
  });

  // --- CHAIN DATA ---
  const [chainToken, setChainToken] = useState({
    name: "Network Token", symbol: "NET", supply: 100000000,
    dist: { validators: 40, treasury: 30, community: 30 },
    inflation: 5, vestingCliff: 12, vestingDuration: 48,
    model: 'inflationary'
  });
  const [chainFees, setChainFees] = useState({
    baseFee: 10, dynamic: true, burnPct: 50, priorityTip: true,
    blockGasLimit: 30000000, elasticity: 2, targetBlockFullness: 50,
    feeRecipient: 'validator'
  });
  const [dcfAnswers, setDcfAnswers] = useState({
    participantTrust: 'permissioned',
    finalityTarget: 'fast',
    auditability: 'public-proof',
    throughputProfile: 'balanced',
    upgradeControl: 'supermajority',
  });
  const [chainGov, setChainGov] = useState({
    model: 'token', quorum: 4, passThreshold: 66,
    votingPeriod: 5, emergencyDao: '', vetoEnabled: true,
    timelockDelay: 48, proposalThreshold: 10000, cancelThreshold: 50000
  });

  // Module Detection
  const [hasErc20, setHasErc20] = useState(false);
  const [hasNft, setHasNft] = useState(false);

  useEffect(() => {
    if (ctxProjectType) setProjectType(ctxProjectType);
    if (ctxDcfAnswers && Object.keys(ctxDcfAnswers).length > 0) {
      setDcfAnswers((prev) => ({ ...prev, ...ctxDcfAnswers }));
    }
    if (ctxModules?.length) {
       const joined = ctxModules.join(',').toLowerCase();
       setHasErc20(joined.includes('erc20') || joined.includes('token'));
       setHasNft(joined.includes('nft') || joined.includes('erc721'));
    } else {
       setHasErc20(true);
       setHasNft(true);
    }
  }, [ctxProjectType, ctxModules, ctxDcfAnswers]);

  // Tabs (STU-074, STU-075: fiat Revenue, Payments, Compliance, and Governance; no token/gas/splits)
  const tabs = useMemo(() => {
    if (projectType === 'dapp') {
       return [
          { key: 'rev', label: 'Revenue', icon: <MonetizationOnIcon fontSize="small" /> },
          { key: 'pay', label: 'Payments', icon: <AccountBalanceWalletIcon fontSize="small" /> },
          { key: 'comp', label: 'Compliance', icon: <GavelIcon fontSize="small" /> },
       ];
    } else {
       return [
          { key: 'dcf', label: 'DCF Profile Solver', icon: <VerifiedUserIcon fontSize="small" /> },
          { key: 'gov', label: 'Governance', icon: <AccountBalanceIcon fontSize="small" /> },
          { key: 'comp', label: 'Compliance', icon: <GavelIcon fontSize="small" /> },
       ];
    }
  }, [projectType]);

  useEffect(() => {
     if (!tabs.find(t => t.key === activeTab)) setActiveTab(tabs[0]?.key || 'rev');
  }, [tabs, activeTab]);

  const handleSave = async () => {
     const payload = { dcfAnswers };
     setStudioState({ step3Economics: payload, dcfAnswers });
     try {
       const pid = resolvedId || ctxProjectId;
       if (pid) {
         await fetch(`/api/projects/${pid}/build-state`, {
           method: 'PUT',
           headers: { 'Content-Type': 'application/json' },
           body: JSON.stringify({ policies: payload }),
         }).catch(() => null);
         await saveDraftToApi(3, { step3Economics: payload, dcfAnswers }, pid);
       }
     } catch { /* non-fatal */ }
     if (goNext) goNext();
  };

  /* --- HELP CONTENT --- */
  const getHelpContent = () => {
    if (projectType === 'dapp') {
      switch(activeTab) {
        case 'rev': return { title: 'dApp Monetization', text: 'Configure how you make money. Set up recurring subscriptions, metered usage (API calls), or one-time license fees.' };
        case 'pay': return { title: 'Payment Gateways', text: 'Connect real-world payment rails. Fiat requires a provider like Stripe. Crypto requires a wallet address for settlements.' };
        case 'assets': return { title: 'Token Configuration', text: 'Define the properties of your digital assets. Mintable tokens allow supply growth. Soulbound NFTs are permanently locked to a wallet.' };
        case 'fees': return { title: 'Revenue Splits', text: 'Automate your cash flow. Platform fees are deducted from every transaction. Splits route funds to team/treasury wallets instantly.' };
        case 'comp': return { title: 'Legal & Compliance', text: 'Manage regulatory requirements. Geo-blocking prevents access from sanctioned regions. KYC ensures user identity verification.' };
        default: return { title: 'Economics', text: 'Configure the financial engine.' };
      }
    } else {
      switch(activeTab) {
        case 'dcf': return { title: 'DCF Profile Solver', text: 'Answer 5 operational questions to select a bounded Dynamic Consensus Framework profile and validator quorum thresholds.' };
        case 'gov': return { title: 'On-Chain Governance', text: 'Configure class thresholds (51% routine, 67% financial, 80% structural, 90% constitutional) and review stages.' };
        case 'comp': return { title: 'Legal & Compliance', text: 'Manage regulatory requirements, geo-fencing, and KYC verification rules.' };
        default: return { title: 'Economics & Governance', text: 'Configure billing, compliance, and governance.' };
      }
    }
  };

  const helpContent = getHelpContent();

  /* --- RENDERERS --- */

  const renderDappRevenue = () => (
    <Stack spacing={4}>
       <Box>
          <Typography variant="h4" fontWeight={900} gutterBottom>Monetization Strategy</Typography>
          <Typography variant="body1" color="text.secondary">Define pricing models, tiers, and billing cycles.</Typography>
       </Box>

       {/* Set 1: Core Strategy */}
       <SectionCard>
          <Typography variant="h6" fontWeight={800} mb={3}>1. Core Pricing Strategy</Typography>
          <Grid container spacing={3}>
             <Grid xs={12} md={4}>
                <FormControl fullWidth>
                   <InputLabel>Billing Model</InputLabel>
                   <Select value={dappRevenue.billingModel} label="Billing Model" onChange={e => setDappRevenue(p => ({...p, billingModel: e.target.value}))} MenuProps={OPAQUE_MENU_PROPS as any}>
                      <MenuItem value="subscription">Subscription (SaaS)</MenuItem>
                      <MenuItem value="usage">Usage Based (Metered)</MenuItem>
                      <MenuItem value="hybrid">Hybrid</MenuItem>
                      <MenuItem value="one-time">One-Time License</MenuItem>
                   </Select>
                </FormControl>
             </Grid>
             <Grid xs={12} md={4}>
                <FormControl fullWidth>
                   <InputLabel>Base Currency</InputLabel>
                   <Select value={dappRevenue.currency} label="Base Currency" onChange={e => setDappRevenue(p => ({...p, currency: e.target.value}))} MenuProps={OPAQUE_MENU_PROPS as any}>
                      <MenuItem value="USD">USD ($)</MenuItem>
                      <MenuItem value="EUR">EUR (€)</MenuItem>
                      <MenuItem value="ETH">ETH (Ξ)</MenuItem>
                      <MenuItem value="USDC">USDC</MenuItem>
                   </Select>
                </FormControl>
             </Grid>
             <Grid xs={12} md={4}>
                <TextField label="Trial Period (Days)" type="number" fullWidth value={dappRevenue.trialDays} onChange={e => setDappRevenue(p => ({...p, trialDays: safeNum(e.target.value)}))} />
             </Grid>
          </Grid>
       </SectionCard>

       {/* Set 2: Usage Metering */}
       <SectionCard>
          <Typography variant="h6" fontWeight={800} mb={3}>2. Usage & Metering</Typography>
          <Grid container spacing={3}>
             <Grid xs={12} md={4}>
                <TextField label="Metered Rate (per unit)" type="number" fullWidth value={dappRevenue.meteredRate} onChange={e => setDappRevenue(p => ({...p, meteredRate: safeNum(e.target.value)}))} disabled={dappRevenue.billingModel === 'subscription'} />
             </Grid>
             <Grid xs={12} md={4}>
                <TextField label="Unit Name" placeholder="e.g. Requests, GB" fullWidth value={dappRevenue.meteredUnit} onChange={e => setDappRevenue(p => ({...p, meteredUnit: e.target.value}))} disabled={dappRevenue.billingModel === 'subscription'} />
             </Grid>
             <Grid xs={12} md={4}>
                <TextField label="Monthly Cap (0 = Unlimited)" type="number" fullWidth value={dappRevenue.meteredCap} onChange={e => setDappRevenue(p => ({...p, meteredCap: safeNum(e.target.value)}))} />
             </Grid>
          </Grid>
       </SectionCard>

       {/* Set 3: Tiers */}
       <SectionCard>
          <Stack direction="row" justifyContent="space-between" mb={3}>
             <Typography variant="h6" fontWeight={800}>3. Subscription Tiers</Typography>
             <Button startIcon={<AddIcon />} variant="outlined" size="small" onClick={() => setDappRevenue(p => ({...p, tiers: [...p.tiers, {name:'New', monthly:0, annual:0, limit:''}]}))}>Add Tier</Button>
          </Stack>
          <Grid container spacing={3}>
             {dappRevenue.tiers.map((t, i) => (
                <Grid xs={12} md={4} key={i}>
                   <Paper variant="outlined" sx={{ p: 3, borderRadius: 4, position: 'relative' }}>
                      <IconButton size="small" sx={{ position: 'absolute', top: 5, right: 5 }} onClick={() => setDappRevenue(p => ({...p, tiers: p.tiers.filter((_, idx) => idx !== i)}))}><CloseIcon fontSize="small" /></IconButton>
                      <TextField variant="standard" fullWidth value={t.name} onChange={e => { const n = [...dappRevenue.tiers]; n[i].name = e.target.value; setDappRevenue(p => ({...p, tiers: n}))}} InputProps={{ disableUnderline: true, style: { fontSize: '1.2rem', fontWeight: 800 } }} />
                      <Stack spacing={2} mt={2}>
                         <TextField label="Monthly Price" size="small" type="number" value={t.monthly} onChange={e => { const n = [...dappRevenue.tiers]; n[i].monthly = safeNum(e.target.value); setDappRevenue(p => ({...p, tiers: n}))}} />
                         <TextField label="Annual Price" size="small" type="number" value={t.annual} onChange={e => { const n = [...dappRevenue.tiers]; n[i].annual = safeNum(e.target.value); setDappRevenue(p => ({...p, tiers: n}))}} />
                         <TextField label="Limits" size="small" value={t.limit} onChange={e => { const n = [...dappRevenue.tiers]; n[i].limit = e.target.value; setDappRevenue(p => ({...p, tiers: n}))}} />
                      </Stack>
                   </Paper>
                </Grid>
             ))}
          </Grid>
       </SectionCard>
    </Stack>
  );

  const renderDappAssets = () => (
    <Stack spacing={4}>
       <Box>
          <Typography variant="h4" fontWeight={900} gutterBottom>Asset Configuration</Typography>
          <Typography variant="body1" color="text.secondary">Manage token standards, supplies, and metadata storage.</Typography>
       </Box>

       {/* Set 1: Token Identity */}
       {hasErc20 && (
          <SectionCard>
             <Stack direction="row" spacing={2} alignItems="center" mb={3}>
                <TokenIcon color="primary" />
                <Typography variant="h6" fontWeight={800}>1. ERC-20 Identity & Supply</Typography>
             </Stack>
             <Grid container spacing={3}>
                <Grid xs={12} md={4}>
                   <TextField label="Token Name" fullWidth value={dappAssets.erc20.name} onChange={e => setDappAssets(p => ({...p, erc20: {...p.erc20, name: e.target.value}}))} />
                </Grid>
                <Grid xs={12} md={4}>
                   <TextField label="Symbol" fullWidth value={dappAssets.erc20.symbol} onChange={e => setDappAssets(p => ({...p, erc20: {...p.erc20, symbol: e.target.value}}))} />
                </Grid>
                <Grid xs={12} md={4}>
                   <TextField label="Max Supply" type="number" fullWidth value={dappAssets.erc20.supply} onChange={e => setDappAssets(p => ({...p, erc20: {...p.erc20, supply: safeNum(e.target.value)}}))} />
                </Grid>
             </Grid>
          </SectionCard>
       )}

       {/* Set 2: Token Rules */}
       {hasErc20 && (
          <SectionCard>
             <Typography variant="h6" fontWeight={800} mb={3}>2. Token Rules</Typography>
             <Stack direction="row" spacing={4}>
                <FormControlLabel control={<Switch checked={dappAssets.erc20.mintable} onChange={e => setDappAssets(p => ({...p, erc20: {...p.erc20, mintable: e.target.checked}}))} />} label="Mintable (Owner can mint)" />
                <FormControlLabel control={<Switch checked={dappAssets.erc20.burnable} onChange={e => setDappAssets(p => ({...p, erc20: {...p.erc20, burnable: e.target.checked}}))} />} label="Burnable (User can burn)" />
                <FormControlLabel control={<Switch checked={dappAssets.erc20.blacklist} onChange={e => setDappAssets(p => ({...p, erc20: {...p.erc20, blacklist: e.target.checked}}))} />} label="Blacklist Support" />
             </Stack>
          </SectionCard>
       )}

       {/* Set 3: NFT Config */}
       {hasNft && (
          <SectionCard>
             <Stack direction="row" spacing={2} alignItems="center" mb={3}>
                <VerifiedUserIcon color="secondary" />
                <Typography variant="h6" fontWeight={800}>3. NFT Collection Settings</Typography>
             </Stack>
             <Grid container spacing={3}>
                <Grid xs={12} md={6}>
                   <TextField label="Collection Name" fullWidth value={dappAssets.nft.name} onChange={e => setDappAssets(p => ({...p, nft: {...p.nft, name: e.target.value}}))} />
                </Grid>
                <Grid xs={12} md={3}>
                   <TextField label="Symbol" fullWidth value={dappAssets.nft.symbol} onChange={e => setDappAssets(p => ({...p, nft: {...p.nft, symbol: e.target.value}}))} />
                </Grid>
                <Grid xs={12} md={3}>
                   <TextField label="Mint Price (ETH)" type="number" fullWidth value={dappAssets.nft.price} onChange={e => setDappAssets(p => ({...p, nft: {...p.nft, price: safeNum(e.target.value)}}))} />
                </Grid>
                
                <Grid xs={12} md={6}>
                   <FormControl fullWidth>
                      <InputLabel>Metadata Storage</InputLabel>
                      <Select value={dappAssets.nft.metadataStorage} label="Metadata Storage" onChange={e => setDappAssets(p => ({...p, nft: {...p.nft, metadataStorage: e.target.value}}))} MenuProps={OPAQUE_MENU_PROPS as any}>
                         <MenuItem value="ipfs">IPFS (Decentralized)</MenuItem>
                         <MenuItem value="arweave">Arweave (Permanent)</MenuItem>
                         <MenuItem value="centralized">Centralized Server</MenuItem>
                      </Select>
                   </FormControl>
                </Grid>
                <Grid xs={12} md={6}>
                   <FormControl fullWidth>
                      <InputLabel>Royalty Enforcement</InputLabel>
                      <Select value={dappAssets.nft.royaltyEnforcement} label="Royalty Enforcement" onChange={e => setDappAssets(p => ({...p, nft: {...p.nft, royaltyEnforcement: e.target.value}}))} MenuProps={OPAQUE_MENU_PROPS as any}>
                         <MenuItem value="standard">EIP-2981 Standard</MenuItem>
                         <MenuItem value="marketplace">Marketplace Registry</MenuItem>
                         <MenuItem value="hard">Hard Enforcement</MenuItem>
                      </Select>
                   </FormControl>
                </Grid>
                <Grid xs={12}>
                   <Stack direction="row" spacing={3}>
                      <FormControlLabel control={<Switch checked={dappAssets.nft.soulbound} onChange={e => setDappAssets(p => ({...p, nft: {...p.nft, soulbound: e.target.checked}}))} />} label="Soulbound (Non-Transferable)" />
                      <FormControlLabel control={<Switch checked={dappAssets.nft.reveal} onChange={e => setDappAssets(p => ({...p, nft: {...p.nft, reveal: e.target.checked}}))} />} label="Delayed Reveal" />
                   </Stack>
                </Grid>
             </Grid>
          </SectionCard>
       )}
    </Stack>
  );

  const renderDappFees = () => (
    <Stack spacing={4}>
       <Box>
          <Typography variant="h4" fontWeight={900} gutterBottom>Revenue Splits</Typography>
          <Typography variant="body1" color="text.secondary">Manage platform fees and automatic payouts.</Typography>
       </Box>
       
       {/* Set 1: Platform Fees */}
       <SectionCard>
          <Typography variant="h6" fontWeight={800} mb={3}>1. Platform Fees</Typography>
          <Grid container spacing={3}>
             <Grid xs={12} md={6}>
                <TextField label="Platform Fee %" type="number" fullWidth value={dappFees.platformFee} onChange={e => setDappFees(p => ({...p, platformFee: safeNum(e.target.value)}))} />
             </Grid>
             <Grid xs={12} md={6}>
                <TextField label="Referral Reward %" type="number" fullWidth value={dappFees.referralFee} onChange={e => setDappFees(p => ({...p, referralFee: safeNum(e.target.value)}))} />
             </Grid>
          </Grid>
       </SectionCard>

       {/* Set 2: Payout Logic */}
       <SectionCard>
          <Typography variant="h6" fontWeight={800} mb={3}>2. Payout Logic</Typography>
          <Grid container spacing={3}>
             <Grid xs={12} md={4}>
                <TextField label="Min Payout Amount ($)" type="number" fullWidth value={dappFees.minPayout} onChange={e => setDappFees(p => ({...p, minPayout: safeNum(e.target.value)}))} />
             </Grid>
             <Grid xs={12} md={4}>
                <FormControl fullWidth>
                   <InputLabel>Schedule</InputLabel>
                   <Select value={dappFees.payoutSchedule} label="Schedule" onChange={e => setDappFees(p => ({...p, payoutSchedule: e.target.value}))} MenuProps={OPAQUE_MENU_PROPS as any}>
                      <MenuItem value="daily">Daily</MenuItem>
                      <MenuItem value="weekly">Weekly</MenuItem>
                      <MenuItem value="monthly">Monthly</MenuItem>
                   </Select>
                </FormControl>
             </Grid>
             <Grid xs={12} md={4}>
                <FormControl fullWidth>
                   <InputLabel>Chargeback Mode</InputLabel>
                   <Select value={dappFees.chargebackMode} label="Chargeback Mode" onChange={e => setDappFees(p => ({...p, chargebackMode: e.target.value}))} MenuProps={OPAQUE_MENU_PROPS as any}>
                      <MenuItem value="manual">Manual Review</MenuItem>
                      <MenuItem value="deduct">Auto-Deduct</MenuItem>
                      <MenuItem value="block">Block User</MenuItem>
                   </Select>
                </FormControl>
             </Grid>
          </Grid>
       </SectionCard>

       {/* Set 3: Recipients */}
       <SectionCard>
          <Typography variant="h6" fontWeight={800} mb={2}>3. Split Recipients</Typography>
          <TableContainer component={Paper} variant="outlined">
             <Table>
                <TableHead>
                   <TableRow>
                      <TableCell>Label</TableCell>
                      <TableCell>Wallet Address</TableCell>
                      <TableCell width="20%">Share (%)</TableCell>
                      <TableCell width="10%"></TableCell>
                   </TableRow>
                </TableHead>
                <TableBody>
                   {dappFees.splits.map((s, i) => (
                      <TableRow key={i}>
                         <TableCell><TextField size="small" value={s.label} onChange={e => { const n = [...dappFees.splits]; n[i].label = e.target.value; setDappFees(p => ({...p, splits: n}))}} /></TableCell>
                         <TableCell><TextField size="small" fullWidth value={s.address} placeholder="0x..." onChange={e => { const n = [...dappFees.splits]; n[i].address = e.target.value; setDappFees(p => ({...p, splits: n}))}} /></TableCell>
                         <TableCell><TextField size="small" type="number" value={s.pct} onChange={e => { const n = [...dappFees.splits]; n[i].pct = safeNum(e.target.value); setDappFees(p => ({...p, splits: n}))}} /></TableCell>
                         <TableCell><IconButton onClick={() => setDappFees(p => ({...p, splits: p.splits.filter((_, idx) => idx !== i)}))}><DeleteOutlineIcon /></IconButton></TableCell>
                      </TableRow>
                   ))}
                </TableBody>
             </Table>
          </TableContainer>
          <Button startIcon={<AddIcon />} sx={{ mt: 2 }} onClick={() => setDappFees(p => ({...p, splits: [...p.splits, {label:'New', address:'', pct:0}]}))}>Add Recipient</Button>
       </SectionCard>
    </Stack>
  );

  const renderDappPayments = () => (
    <Stack spacing={4}>
       <Box>
          <Typography variant="h4" fontWeight={900} gutterBottom>Payment Gateways</Typography>
          <Typography variant="body1" color="text.secondary">Manage fiat and crypto acceptance methods.</Typography>
       </Box>
       
       {/* Set 1: Fiat */}
       <SectionCard>
          <Stack direction="row" justifyContent="space-between" alignItems="center" mb={3}>
             <Typography variant="h6" fontWeight={700}>1. Fiat Payments</Typography>
             <Switch checked={dappPayments.fiatEnabled} onChange={e => setDappPayments(p => ({...p, fiatEnabled: e.target.checked}))} />
          </Stack>
          <Grid container spacing={3}>
             <Grid xs={12} md={6}>
                <FormControl fullWidth disabled={!dappPayments.fiatEnabled}>
                   <InputLabel>Provider</InputLabel>
                   <Select value={dappPayments.fiatProvider} label="Provider" onChange={e => setDappPayments(p => ({...p, fiatProvider: e.target.value}))} MenuProps={OPAQUE_MENU_PROPS as any}>
                      <MenuItem value="Stripe">Stripe</MenuItem>
                      <MenuItem value="Razorpay">Razorpay</MenuItem>
                      <MenuItem value="Paddle">Paddle</MenuItem>
                   </Select>
                </FormControl>
             </Grid>
             <Grid xs={12} md={6}>
                <TextField label="Settlement Time" fullWidth value={dappPayments.settlementTime} onChange={e => setDappPayments(p => ({...p, settlementTime: e.target.value}))} disabled={!dappPayments.fiatEnabled} />
             </Grid>
          </Grid>
       </SectionCard>

       {/* Set 2: Crypto */}
       <SectionCard>
          <Stack direction="row" justifyContent="space-between" alignItems="center" mb={3}>
             <Typography variant="h6" fontWeight={700}>2. Crypto Payments</Typography>
             <Switch checked={dappPayments.cryptoEnabled} onChange={e => setDappPayments(p => ({...p, cryptoEnabled: e.target.checked}))} />
          </Stack>
          <Grid container spacing={3}>
             <Grid xs={12}>
                <TextField label="Treasury Wallet Address" fullWidth value={dappPayments.treasury} onChange={e => setDappPayments(p => ({...p, treasury: e.target.value}))} disabled={!dappPayments.cryptoEnabled} />
             </Grid>
             <Grid xs={12}>
                <Autocomplete multiple options={['USDC','ETH','USDT','DAI']} freeSolo value={dappPayments.cryptoTokens} onChange={(_, v) => setDappPayments(p => ({...p, cryptoTokens: v}))} renderInput={(p) => <TextField {...p} label="Accepted Tokens" />} disabled={!dappPayments.cryptoEnabled} />
             </Grid>
          </Grid>
       </SectionCard>

       {/* Set 3: Checkout UX */}
       <SectionCard>
          <Typography variant="h6" fontWeight={800} mb={3}>3. Checkout UX</Typography>
          <Grid container spacing={3}>
             <Grid xs={12} md={4}>
                <FormControl fullWidth>
                   <InputLabel>Theme</InputLabel>
                   <Select value={dappPayments.checkoutTheme} label="Theme" onChange={e => setDappPayments(p => ({...p, checkoutTheme: e.target.value}))} MenuProps={OPAQUE_MENU_PROPS as any}>
                      <MenuItem value="light">Light</MenuItem>
                      <MenuItem value="dark">Dark</MenuItem>
                      <MenuItem value="auto">Auto</MenuItem>
                   </Select>
                </FormControl>
             </Grid>
             <Grid xs={12} md={4}>
                <TextField label="Success URL" fullWidth value={dappPayments.successUrl} onChange={e => setDappPayments(p => ({...p, successUrl: e.target.value}))} />
             </Grid>
             <Grid xs={12} md={4}>
                <TextField label="Cancel URL" fullWidth value={dappPayments.cancelUrl} onChange={e => setDappPayments(p => ({...p, cancelUrl: e.target.value}))} />
             </Grid>
          </Grid>
       </SectionCard>
    </Stack>
  );

  const renderDappCompliance = () => (
    <Stack spacing={4}>
       <Box>
          <Typography variant="h4" fontWeight={900} gutterBottom>Compliance & Legal</Typography>
          <Typography variant="body1" color="text.secondary">Set up geographic restrictions, KYC, and tax collection.</Typography>
       </Box>
       
       {/* Set 1: Identity */}
       <SectionCard>
          <Typography variant="h6" fontWeight={800} mb={3}>1. Identity Verification</Typography>
          <Grid container spacing={3}>
             <Grid xs={12} md={6}>
                <FormControl fullWidth>
                   <InputLabel>KYC Provider</InputLabel>
                   <Select value={dappCompliance.kycProvider} label="KYC Provider" onChange={e => setDappCompliance(p => ({...p, kycProvider: e.target.value}))} MenuProps={OPAQUE_MENU_PROPS as any}>
                      <MenuItem value="Sumsub">Sumsub</MenuItem>
                      <MenuItem value="Persona">Persona</MenuItem>
                      <MenuItem value="Parallel">Parallel Markets</MenuItem>
                   </Select>
                </FormControl>
             </Grid>
             <Grid xs={12} md={6}>
                <FormControl fullWidth>
                   <InputLabel>Verification Level</InputLabel>
                   <Select value={dappCompliance.kycLevel} label="Verification Level" onChange={e => setDappCompliance(p => ({...p, kycLevel: e.target.value}))} MenuProps={OPAQUE_MENU_PROPS as any}>
                      <MenuItem value="basic">Basic (ID Only)</MenuItem>
                      <MenuItem value="liveness">Liveness Check</MenuItem>
                      <MenuItem value="strict">Strict (Proof of Address)</MenuItem>
                   </Select>
                </FormControl>
             </Grid>
             <Grid xs={12}>
                <TextField label="Provider API Key" type="password" fullWidth value={dappCompliance.apiKey} onChange={e => setDappCompliance(p => ({...p, apiKey: e.target.value}))} />
             </Grid>
          </Grid>
       </SectionCard>

       {/* Set 2: Geo */}
       <SectionCard>
          <Typography variant="h6" fontWeight={800} mb={3}>2. Geographic Restrictions</Typography>
          <Grid container spacing={3}>
             <Grid xs={12}>
                <Autocomplete
                   multiple
                   options={COUNTRIES}
                   getOptionLabel={(option) => option.label}
                   value={dappCompliance.geoBlock}
                   onChange={(_, val) => setDappCompliance(p => ({...p, geoBlock: val}))}
                   renderInput={(params) => <TextField {...params} label="Geo-Blocked Regions" placeholder="Select countries" />}
                />
             </Grid>
             <Grid xs={12}>
                <FormControlLabel control={<Switch checked={dappCompliance.gdprCompliant} onChange={e => setDappCompliance(p => ({...p, gdprCompliant: e.target.checked}))} />} label="Enforce GDPR Consent Flow" />
             </Grid>
          </Grid>
       </SectionCard>

       {/* Set 3: Legal */}
       <SectionCard>
          <Typography variant="h6" fontWeight={800} mb={3}>3. Legal Links</Typography>
          <Grid container spacing={3}>
             <Grid xs={12} md={6}>
                <TextField label="Terms of Service URL" fullWidth value={dappCompliance.termsUrl} onChange={e => setDappCompliance(p => ({...p, termsUrl: e.target.value}))} />
             </Grid>
             <Grid xs={12} md={6}>
                <TextField label="Privacy Policy URL" fullWidth value={dappCompliance.privacyUrl} onChange={e => setDappCompliance(p => ({...p, privacyUrl: e.target.value}))} />
             </Grid>
          </Grid>
       </SectionCard>
    </Stack>
  );

  // --- CHAIN RENDERERS ---

  const renderChainGov = () => (
    <Stack spacing={4}>
       <Box>
          <Typography variant="h4" fontWeight={900} gutterBottom>On-Chain Governance</Typography>
          <Typography variant="body1" color="text.secondary">Set the rules for protocol upgrades and treasury spending.</Typography>
       </Box>

       {/* Set 1: Voting Config */}
       <SectionCard>
          <Typography variant="h6" fontWeight={800} mb={3}>1. Voting Config</Typography>
          <Grid container spacing={3}>
             <Grid xs={12} md={6}>
                <FormControl fullWidth>
                   <InputLabel>Voting Model</InputLabel>
                   <Select value={chainGov.model} label="Voting Model" onChange={e => setChainGov(p => ({...p, model: e.target.value}))} MenuProps={OPAQUE_MENU_PROPS as any}>
                      <MenuItem value="token">Token Weighted</MenuItem>
                      <MenuItem value="quadratic">Quadratic Voting</MenuItem>
                      <MenuItem value="council">Council Multisig</MenuItem>
                   </Select>
                </FormControl>
             </Grid>
             <Grid xs={12} md={6}>
                <TextField label="Quorum Required %" type="number" fullWidth value={chainGov.quorum} onChange={e => setChainGov(p => ({...p, quorum: safeNum(e.target.value)}))} />
             </Grid>
             <Grid xs={12} md={6}>
                <TextField label="Pass Threshold %" type="number" fullWidth value={chainGov.passThreshold} onChange={e => setChainGov(p => ({...p, passThreshold: safeNum(e.target.value)}))} />
             </Grid>
             <Grid xs={12} md={6}>
                <TextField label="Voting Period (Days)" type="number" fullWidth value={chainGov.votingPeriod} onChange={e => setChainGov(p => ({...p, votingPeriod: safeNum(e.target.value)}))} />
             </Grid>
          </Grid>
       </SectionCard>

       {/* Set 2: Proposal Safety */}
       <SectionCard>
          <Typography variant="h6" fontWeight={800} mb={3}>2. Proposal Safety</Typography>
          <Grid container spacing={3}>
             <Grid xs={12} md={4}>
                <TextField label="Proposal Threshold (Tokens)" type="number" fullWidth value={chainGov.proposalThreshold} onChange={e => setChainGov(p => ({...p, proposalThreshold: safeNum(e.target.value)}))} helperText="Min tokens to propose" />
             </Grid>
             <Grid xs={12} md={4}>
                <TextField label="Timelock Delay (Hours)" type="number" fullWidth value={chainGov.timelockDelay} onChange={e => setChainGov(p => ({...p, timelockDelay: safeNum(e.target.value)}))} helperText="Execution delay" />
             </Grid>
             <Grid xs={12} md={4}>
                <TextField label="Cancel Threshold (Tokens)" type="number" fullWidth value={chainGov.cancelThreshold} onChange={e => setChainGov(p => ({...p, cancelThreshold: safeNum(e.target.value)}))} helperText="Tokens needed to force cancel" />
             </Grid>
          </Grid>
       </SectionCard>

       {/* Set 3: Emergency */}
       <SectionCard>
          <Typography variant="h6" fontWeight={800} mb={3}>3. Emergency Controls</Typography>
          <Grid container spacing={3}>
             <Grid xs={12} md={8}>
                <TextField label="Emergency DAO Address" fullWidth value={chainGov.emergencyDao} onChange={e => setChainGov(p => ({...p, emergencyDao: e.target.value}))} placeholder="0x..." helperText="Can pause chain in exploits" />
             </Grid>
             <Grid xs={12} md={4}>
                <FormControlLabel control={<Switch checked={chainGov.vetoEnabled} onChange={e => setChainGov(p => ({...p, vetoEnabled: e.target.checked}))} />} label="Enable Security Council Veto" />
             </Grid>
          </Grid>
       </SectionCard>
    </Stack>
  );

  return (
    <Box sx={{ width: '100%', position: 'fixed', inset: 0, top: 64, bgcolor: 'background.default', display: 'flex', flexDirection: 'column' }}>
      <StepGuidance
        stepKey="step3"
        title="Consensus & Governance"
        subtitle="STEP 4 OF 7"
        description="Configure your deterministic consensus profile (DCF) using the 5-question solver and set multi-class governance thresholds for routine, financial, structural, and constitutional actions."
        steps={[
          { first: 'Solve DCF Profile', next: 'Answer the 5 consensus questions to derive finality targets, committee weights, and auditability.' },
          { first: 'Configure governance rules', next: 'Define quorum percentages, voting periods, and proposal thresholds for on-chain governance.' },
          { first: 'Review compliance', next: 'Verify regulatory and custody parameters before moving to integrations.' },
        ]}
        tip={"If you're not sure about exact numbers, use the suggested DCF defaults. These can be adjusted before deployment."}
      />

       {/* Background */}
       <Box sx={{ position: 'absolute', inset: 0, opacity: 0.3, zIndex: -1,
          backgroundImage: theme.palette.mode === 'light' ? 'radial-gradient(#ccc 1px, transparent 1px)' : 'radial-gradient(#333 1px, transparent 1px)',
          backgroundSize: '24px 24px'
       }} />

       {/* Step Indicator */}
       <Box sx={{ position: 'absolute', top: 24, left: '50%', transform: 'translateX(-50%)', zIndex: 10, pointerEvents: 'none' }}>
          <StepPill>
             <Typography variant="overline" fontWeight={800} color="primary" sx={{ letterSpacing: 1, lineHeight: 1 }}>STEP 4 OF 7</Typography>
             <Divider orientation="vertical" flexItem sx={{ height: 14, my: 'auto', opacity: 0.5 }} />
             <Typography variant="subtitle2" fontWeight={700}>Consensus &amp; Governance</Typography>
          </StepPill>
       </Box>

       {/* Layout */}
       <Box sx={{ flex: 1, display: 'flex', overflow: 'hidden' }}>
          {/* Left Rail */}
          <PhaseSidebar>
             <Box sx={{ px: 3, pb: 2 }}>
               <Typography variant="overline" fontWeight={800} color="text.disabled" fontSize="0.6rem">STEP 4 OF 6</Typography>
               <Typography variant="subtitle1" fontWeight={800}>Economics</Typography>
               <Typography variant="caption" color="text.secondary">
                 {projectType === 'blockchain'
                   ? 'Define your DCF consensus profile, governance thresholds, and compliance.'
                   : 'Set up monetization, payments, asset configuration, and compliance.'}
               </Typography>
             </Box>
             <Stack spacing={1} sx={{ px: 2 }}>
                {tabs.map(t => (
                   <PhaseItem key={t.key} active={activeTab === t.key} onClick={() => setActiveTab(t.key)}>
                      {t.icon}
                      <Typography variant="subtitle2" fontWeight={700}>{t.label}</Typography>
                   </PhaseItem>
                ))}
             </Stack>
          </PhaseSidebar>

          {/* Workspace */}
          <Workspace>
             <Fade in={true} key={activeTab}>
                <Box>
                   {activeTab === 'rev' && renderDappRevenue()}
                   {activeTab === 'assets' && renderDappAssets()}
                   {activeTab === 'fees' && projectType === 'dapp' && renderDappFees()}
                   {activeTab === 'pay' && renderDappPayments()}
                   {activeTab === 'comp' && renderDappCompliance()}
                   
                   {activeTab === 'dcf' && (
                     <Stack spacing={3}>
                       <Box>
                         <Typography variant="h4" fontWeight={900} gutterBottom>DCF Profile Solver</Typography>
                         <Typography variant="body1" color="text.secondary">
                           5 operational questions to derive your Dynamic Consensus Framework profile (no external tokens or gas).
                         </Typography>
                       </Box>
                       <Paper variant="outlined" sx={{ p: 3, borderRadius: 3 }}>
                         <Stack spacing={2.5}>
                           <FormControl fullWidth size="small">
                             <InputLabel>1. Participant Trust Model</InputLabel>
                             <Select label="1. Participant Trust Model" value={dcfAnswers.participantTrust} onChange={e => setDcfAnswers(p => ({ ...p, participantTrust: e.target.value }))}>
                               <MenuItem value="permissioned">Permissioned Consortium</MenuItem>
                               <MenuItem value="hybrid">Hybrid Institutional + Public Read</MenuItem>
                               <MenuItem value="public">Open Public Committee</MenuItem>
                             </Select>
                           </FormControl>
                           <FormControl fullWidth size="small">
                             <InputLabel>2. Finality Target</InputLabel>
                             <Select label="2. Finality Target" value={dcfAnswers.finalityTarget} onChange={e => setDcfAnswers(p => ({ ...p, finalityTarget: e.target.value }))}>
                               <MenuItem value="instant">Deterministic (6s block, 2/3 committee)</MenuItem>
                               <MenuItem value="fast">Fast Balanced (6s block, PoS + PoI)</MenuItem>
                               <MenuItem value="archival">High-Audit (12s block, full custody checks)</MenuItem>
                             </Select>
                           </FormControl>
                           <FormControl fullWidth size="small">
                             <InputLabel>3. Auditability & Privacy</InputLabel>
                             <Select label="3. Auditability & Privacy" value={dcfAnswers.auditability} onChange={e => setDcfAnswers(p => ({ ...p, auditability: e.target.value }))}>
                               <MenuItem value="public-proof">Public Merkle Proofs</MenuItem>
                               <MenuItem value="selective">Selective Disclosure (Role-gated)</MenuItem>
                             </Select>
                           </FormControl>
                           <FormControl fullWidth size="small">
                             <InputLabel>4. Throughput Profile</InputLabel>
                             <Select label="4. Throughput Profile" value={dcfAnswers.throughputProfile} onChange={e => setDcfAnswers(p => ({ ...p, throughputProfile: e.target.value }))}>
                               <MenuItem value="balanced">Balanced (Routine + Financial)</MenuItem>
                               <MenuItem value="high">High-Throughput Batching</MenuItem>
                             </Select>
                           </FormControl>
                           <FormControl fullWidth size="small">
                             <InputLabel>5. Upgrade Authority</InputLabel>
                             <Select label="5. Upgrade Authority" value={dcfAnswers.upgradeControl} onChange={e => setDcfAnswers(p => ({ ...p, upgradeControl: e.target.value }))}>
                               <MenuItem value="supermajority">Supermajority Governance (67% / 80% / 90%)</MenuItem>
                               <MenuItem value="council">Multi-org Council</MenuItem>
                             </Select>
                           </FormControl>
                         </Stack>
                       </Paper>
                       <Paper variant="outlined" sx={{ p: 2.5, borderRadius: 3, bgcolor: alpha(theme.palette.primary.main, 0.04) }}>
                         <Typography variant="subtitle2" fontWeight={800} gutterBottom>
                           Resolved DCF Profile: {dcfAnswers.participantTrust === 'permissioned' ? 'Enterprise Consortium' : 'Public Adaptive'} ({dcfAnswers.finalityTarget})
                         </Typography>
                         <Typography variant="caption" color="text.secondary">
                           Class Thresholds: Routine 51% · Financial 67% · Structural 80% · Constitutional 90% · Block Interval 6,000 ms
                         </Typography>
                       </Paper>
                     </Stack>
                   )}
                   {activeTab === 'gov' && renderChainGov()}
                </Box>
             </Fade>
          </Workspace>
       </Box>

       {/* Dock */}
       <Box sx={{ position: 'absolute', bottom: 32, left: '50%', transform: 'translateX(-50%)', zIndex: 100 }}>
          <FloatingIsland elevation={6}>
             <Tooltip title="Back">
               <IconButton onClick={goPrev ? goPrev : () => router.back()} size="small" sx={{border: '1px solid', borderColor:'divider'}}>
                  <ArrowBackIcon />
               </IconButton>
             </Tooltip>
             <Divider orientation="vertical" flexItem sx={{ height: 20, my: 'auto' }} />
             <Tooltip title="Help">
                <IconButton size="small" color="primary" onClick={() => setIsHelpOpen(true)}><QuestionMarkIcon fontSize="small" /></IconButton>
             </Tooltip>
             <Divider orientation="vertical" flexItem sx={{ height: 20, my: 'auto' }} />
             <Button variant="contained" onClick={handleSave} endIcon={<ArrowForwardIcon />} sx={{ borderRadius: 100, px: 3, fontWeight: 700 }}>
                Save & Continue
             </Button>
          </FloatingIsland>
       </Box>

       {/* Help Dialog (Fixed High Contrast) */}
       <Dialog open={isHelpOpen} onClose={() => setIsHelpOpen(false)} maxWidth="sm" fullWidth PaperProps={{ sx: { borderRadius: 4, bgcolor: 'background.paper', color: 'text.primary' } }}>
          <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', p: 3 }}>
             <Typography variant="h6" fontWeight={800}>{helpContent.title}</Typography>
             <IconButton onClick={() => setIsHelpOpen(false)}><CloseIcon /></IconButton>
          </DialogTitle>
          <DialogContent dividers sx={{ p: 4 }}>
             <Typography variant="body1" sx={{ color: 'text.primary', fontWeight: 500 }} paragraph>
                {helpContent.text}
             </Typography>
          </DialogContent>
       </Dialog>

    </Box>
  );
}