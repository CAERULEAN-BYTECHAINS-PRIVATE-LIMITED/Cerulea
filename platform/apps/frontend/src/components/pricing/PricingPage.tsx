'use client';

import {
  Box, Typography, Card, CardContent, Button, Stack, Chip, List,
  ListItem, ListItemIcon, ListItemText, CircularProgress, Alert, Divider
} from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import RadioButtonUncheckedIcon from '@mui/icons-material/RadioButtonUnchecked';
import CreditCardIcon from '@mui/icons-material/CreditCard';
import CancelIcon from '@mui/icons-material/Cancel';
import AutorenewIcon from '@mui/icons-material/Autorenew';
import { useTheme, alpha, keyframes } from '@mui/material/styles';
import { useState } from 'react';
import { useSession } from 'next-auth/react';
import { useSearchParams } from 'next/navigation';

const shimmer = keyframes`
  0%   { background-position: -400px 0; }
  100% { background-position: 400px 0; }
`;

const pulse = keyframes`
  0%, 100% { opacity: 1; }
  50%       { opacity: 0.6; }
`;

interface PlanFeature {
  text: string;
  included: boolean;
}

interface Plan {
  id: 'developer' | 'pro' | 'enterprise';
  key: string;
  division: 'dApps' | 'Enterprise Private Chain' | 'Governments & Banks';
  label: string;
  price: string;
  period: string;
  tagline: string;
  cta: string;
  popular: boolean;
  features: PlanFeature[];
}

const PLANS: Plan[] = [
  {
    id: 'developer',
    key: 'dapp-starter',
    division: 'dApps',
    label: 'DAPP STARTER',
    price: '$30',
    period: 'per month',
    tagline: 'Single public-access dApp with Blueprint schema & collection storage.',
    cta: 'Start 14-Day Free Trial',
    popular: false,
    features: [
      { text: 'Access to Cerulea Studio & Blueprint Engine', included: true },
      { text: 'Deploy to Cerulea Public-Access Chain', included: true },
      { text: 'Hosted /app/[slug] + REST API', included: true },
    ],
  },
  {
    id: 'developer',
    key: 'dapp-builder',
    division: 'dApps',
    label: 'DAPP BUILDER',
    price: '$40',
    period: 'per month',
    tagline: 'Multi-module dApps with Workflows, Interface Builder & Access Manifests.',
    cta: 'Start 14-Day Free Trial',
    popular: true,
    features: [
      { text: 'Everything in dApp Starter', included: true },
      { text: 'Automated Workflows & Access Manifests', included: true },
      { text: 'API Key & Request Telemetry', included: true },
    ],
  },
  {
    id: 'pro',
    key: 'dapp-scale',
    division: 'dApps',
    label: 'DAPP SCALE',
    price: '$60',
    period: 'per month',
    tagline: 'High-throughput public dApps with priority indexing and audit snapshots.',
    cta: 'Start 14-Day Free Trial',
    popular: false,
    features: [
      { text: 'Everything in dApp Builder', included: true },
      { text: 'Dedicated indexing & Merkle proof verification', included: true },
      { text: 'Priority support & SLA', included: true },
    ],
  },
  {
    id: 'enterprise',
    key: 'ent-core',
    division: 'Enterprise Private Chain',
    label: 'PRIVATE CHAIN CORE',
    price: '$6,000',
    period: 'per month',
    tagline: 'Dedicated single-org Private Chain with isolated node & Chain Terminal.',
    cta: 'Contact Sales',
    popular: false,
    features: [
      { text: 'Isolated Sovereign Private Chain', included: true },
      { text: 'Private Trust Score & Governance Admission', included: true },
      { text: 'Dedicated Chain Terminal & Explorer', included: true },
    ],
  },
  {
    id: 'enterprise',
    key: 'ent-growth',
    division: 'Enterprise Private Chain',
    label: 'PRIVATE CHAIN CONSORTIUM',
    price: '$18,000',
    period: 'per month',
    tagline: 'Multi-validator consortium network with custom compliance & custody rules.',
    cta: 'Contact Sales',
    popular: false,
    features: [
      { text: 'Multi-validator DCF committee', included: true },
      { text: 'BYOC (AWS, GCP, On-Prem)', included: true },
      { text: '24/7 engineering SLA', included: true },
    ],
  },
  {
    id: 'enterprise',
    key: 'ent-scale',
    division: 'Enterprise Private Chain',
    label: 'PRIVATE CHAIN GLOBAL',
    price: '$30,000',
    period: 'per month',
    tagline: 'Global multi-region sovereign chain with dedicated architecture & add-ons.',
    cta: 'Contact Sales',
    popular: false,
    features: [
      { text: 'Multi-region validator topology', included: true },
      { text: '35 optional enterprise add-on modules', included: true },
      { text: 'Dedicated solution architect', included: true },
    ],
  },
  {
    id: 'enterprise',
    key: 'govt-sovereign',
    division: 'Governments & Banks',
    label: 'GOVS & BANKS SOVEREIGN',
    price: '$12,000',
    period: 'per month',
    tagline: 'Regulated institutional network aligned with ISO 27001 & NIST 800-53.',
    cta: 'Contact Sales',
    popular: false,
    features: [
      { text: 'Selective disclosure & custody proofs', included: true },
      { text: 'Immutable on-chain audit & compliance', included: true },
      { text: 'Institutional governance admission', included: true },
    ],
  },
];

export default function PricingPage() {
  const theme = useTheme();
  const { data: session } = useSession();
  const searchParams = useSearchParams();
  const returnUrl = searchParams.get('return') || '';
  const divisionFromQuery = searchParams.get('division');
  const divisionFromCookie =
    typeof document !== 'undefined'
      ? document.cookie.match(/(?:^|;\s*)cerulea_division=([^;]+)/)?.[1] ?? null
      : null;
  const initialDiv =
    divisionFromQuery === 'enterprise' || divisionFromQuery === 'govt' || divisionFromQuery === 'dapps'
      ? divisionFromQuery
      : divisionFromCookie && ['dapps', 'enterprise', 'govt'].includes(decodeURIComponent(divisionFromCookie))
      ? (decodeURIComponent(divisionFromCookie) as 'dapps' | 'enterprise' | 'govt')
      : 'dapps';
  const [selectedDivision, setSelectedDivision] = useState<'dapps' | 'enterprise' | 'govt' | 'all'>(initialDiv);
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSelect = (plan: Plan) => {
    if (plan.id === 'enterprise') {
      window.location.href = 'mailto:sales@cerulea.app?subject=Enterprise Plan Inquiry';
      return;
    }
    const div = selectedDivision === 'enterprise' || selectedDivision === 'govt' ? selectedDivision : 'dapps';
    window.location.href = `/checkout?tier=${encodeURIComponent(plan.key)}&division=${encodeURIComponent(div)}`;
  };

  const visiblePlans = PLANS.filter((p) => {
    if (selectedDivision === 'enterprise') return p.division === 'Enterprise Private Chain';
    if (selectedDivision === 'govt') return p.division === 'Governments & Banks';
    if (selectedDivision === 'dapps') return p.division === 'dApps';
    return true;
  });

  const isDark = theme.palette.mode === 'dark';

  return (
    <Box
      sx={{
        minHeight: 'calc(100vh - 64px)',
        bgcolor: 'var(--c-surface)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        px: { xs: 2, md: 4 },
        py: 6,
      }}
    >
      {/* Stitch Screen 30: Header + Division Segmented Switcher */}
      <Stack
        direction={{ xs: 'column', md: 'row' }}
        justifyContent="space-between"
        alignItems={{ xs: 'flex-start', md: 'flex-end' }}
        spacing={2.5}
        sx={{ width: '100%', maxWidth: 1180, mb: 4 }}
      >
        <Box sx={{ maxWidth: 620 }}>
          <Typography
            variant="h3"
            sx={{
              fontFamily: '"Red Hat Text", sans-serif',
              fontWeight: 700,
              fontSize: { xs: '1.75rem', md: '2.25rem' },
              color: 'var(--c-on-surface)',
              mb: 1,
            }}
          >
            Transparent USD Pricing
          </Typography>
          <Typography variant="body1" sx={{ color: 'var(--c-on-surface-variant)' }}>
            Switch divisions below to compare monthly dApps subscriptions vs. Enterprise and Government licenses.
            {session?.user?.email ? ` Signed in as ${session.user.email}.` : ''}
          </Typography>
        </Box>

        <Stack
          direction="row"
          spacing={0.5}
          sx={{
            p: 0.5,
            borderRadius: '8px',
            bgcolor: 'var(--c-surface-container)',
            border: '1px solid var(--c-outline-variant)',
          }}
        >
          {[
            { key: 'dapps', label: 'dApps (Monthly)' },
            { key: 'enterprise', label: 'Enterprise' },
            { key: 'govt', label: 'Government' },
            { key: 'all', label: 'All Plans' },
          ].map((tab) => {
            const active = selectedDivision === tab.key;
            return (
              <Button
                key={tab.key}
                size="small"
                onClick={() => setSelectedDivision(tab.key as any)}
                sx={{
                  px: 1.75,
                  py: 0.75,
                  borderRadius: '6px',
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  bgcolor: active ? 'var(--c-surface-lowest)' : 'transparent',
                  color: active ? 'var(--c-on-surface)' : 'var(--c-on-surface-variant)',
                  boxShadow: active ? '0 1px 2px rgba(0, 29, 50, 0.08)' : 'none',
                  '&:hover': {
                    bgcolor: active ? 'var(--c-surface-lowest)' : 'var(--c-surface-high)',
                  },
                }}
              >
                {tab.label}
              </Button>
            );
          })}
        </Stack>
      </Stack>

      {error && (
        <Alert severity="error" sx={{ mb: 4, maxWidth: 1180, width: '100%' }} onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      {/* Plan cards */}
      <Stack
        direction="row"
        flexWrap="wrap"
        gap={3}
        sx={{ width: '100%', maxWidth: 1180, alignItems: 'stretch', justifyContent: 'center' }}
      >
        {visiblePlans.map((plan) => {
          const isPopular = plan.popular;
          const isLoading = loading === plan.id;

          return (
            <Card
              key={plan.key}
              elevation={0}
              sx={{
                flex: '1 1 300px',
                maxWidth: 360,
                borderRadius: '12px',
                border: isPopular
                  ? '2px solid var(--c-primary)'
                  : '1px solid var(--c-outline-variant)',
                bgcolor: 'var(--c-surface-lowest)',
                position: 'relative',
                overflow: 'visible',
                transition: 'border-color 120ms ease-out',
                '&:hover': {
                  borderColor: 'var(--c-primary)',
                },
              }}
            >
              {/* Most Popular badge */}
              {isPopular && (
                <Box
                  sx={{
                    position: 'absolute',
                    top: -12,
                    left: '50%',
                    transform: 'translateX(-50%)',
                    zIndex: 1,
                  }}
                >
                  <Chip
                    label="MOST POPULAR"
                    size="small"
                    sx={{
                      bgcolor: 'var(--c-primary)',
                      color: 'var(--c-on-primary)',
                      fontWeight: 600,
                      fontSize: '0.65rem',
                      letterSpacing: '0.5px',
                      px: 1,
                    }}
                  />
                </Box>
              )}

              <CardContent sx={{ p: 3.5, height: '100%', display: 'flex', flexDirection: 'column' }}>
                {/* Plan name */}
                <Typography
                  variant="overline"
                  sx={{
                    fontWeight: 600,
                    letterSpacing: '0.5px',
                    color: isPopular ? 'var(--c-primary)' : 'var(--c-on-surface-variant)',
                    mb: 1,
                  }}
                >
                  {plan.label}
                </Typography>

                {/* Price */}
                <Typography
                  variant="h3"
                  sx={{
                    fontFamily: '"Red Hat Text", sans-serif',
                    fontWeight: 700,
                    fontVariantNumeric: 'tabular-nums',
                    lineHeight: 1,
                    mb: 0.5,
                    color: 'var(--c-on-surface)',
                  }}
                >
                  {plan.price}
                </Typography>
                <Typography variant="body2" sx={{ color: 'var(--c-on-surface-variant)', mb: 2 }}>
                  {plan.period}
                </Typography>

                {/* Tagline */}
                <Typography
                  variant="body2"
                  sx={{
                    color: 'var(--c-on-surface-variant)',
                    mb: 3,
                    lineHeight: 1.55,
                    minHeight: 54,
                  }}
                >
                  {plan.tagline}
                </Typography>

                {/* CTA button */}
                <Button
                  variant={isPopular ? 'contained' : 'outlined'}
                  fullWidth
                  size="large"
                  disabled={isLoading}
                  onClick={() => handleSelect(plan)}
                  sx={{
                    mb: 3,
                    py: 1.25,
                    borderRadius: '8px',
                    fontWeight: 600,
                    fontSize: '0.9rem',
                  }}
                >
                  {isLoading ? <CircularProgress size={20} color="inherit" /> : plan.cta}
                </Button>

                <Divider sx={{ mb: 3, opacity: 0.3 }} />

                {/* Features */}
                <Typography
                  variant="overline"
                  sx={{ fontWeight: 700, letterSpacing: 1.5, mb: 1.5, opacity: 0.7, display: 'block' }}
                >
                  INCLUDED FEATURES
                </Typography>

                <List dense disablePadding sx={{ flex: 1 }}>
                  {plan.features.map((feature, i) => (
                    <ListItem key={i} disableGutters sx={{ py: 0.5 }}>
                      <ListItemIcon sx={{ minWidth: 32 }}>
                        {feature.included ? (
                          <CheckCircleIcon
                            sx={{
                              fontSize: 18,
                              color: isPopular ? 'primary.main' : alpha(theme.palette.success.main, 0.9),
                            }}
                          />
                        ) : (
                          <RadioButtonUncheckedIcon sx={{ fontSize: 18, opacity: 0.3 }} />
                        )}
                      </ListItemIcon>
                      <ListItemText
                        primary={feature.text}
                        primaryTypographyProps={{ variant: 'body2', sx: { opacity: feature.included ? 1 : 0.4 } }}
                      />
                    </ListItem>
                  ))}
                </List>
              </CardContent>
            </Card>
          );
        })}
        {(selectedDivision === 'all' || selectedDivision === 'dapps') && (
          <Card
            elevation={0}
            sx={{
              flex: '1 1 300px',
              maxWidth: 360,
              borderRadius: '12px',
              border: '1px solid var(--c-outline-variant)',
              bgcolor: 'var(--c-surface-low)',
            }}
          >
            <CardContent sx={{ p: 4, display: 'flex', flexDirection: 'column', height: '100%' }}>
              <Typography variant="overline" fontWeight={800} color="primary.main">
                ENTERPRISE
              </Typography>
              <Typography variant="h4" fontWeight={900} sx={{ my: 1 }}>
                Custom
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
                Dedicated private chains, custom SLAs, BYOC deployment, and institutional compliance.
              </Typography>
              <Button
                variant="outlined"
                fullWidth
                size="large"
                onClick={() => {
                  window.location.href = 'mailto:sales@cerulea.app?subject=Enterprise Plan Inquiry';
                }}
                sx={{ borderRadius: 999, fontWeight: 800, mt: 'auto' }}
              >
                Contact Enterprise Sales
              </Button>
            </CardContent>
          </Card>
        )}
      </Stack>

      {/* 35 Enterprise & Institutional Add-On SKUs (STU-145 - STU-148) */}
      <Box sx={{ width: '100%', maxWidth: 1180, mt: 6 }}>
        <Typography variant="h5" fontWeight={900} textAlign="center" gutterBottom>
          Modular Add-On Capabilities (35 SKUs)
        </Typography>
        <Typography variant="body2" color="text.secondary" textAlign="center" mb={3}>
          Attach any specialized compliance, custody, workflow, or integration add-on to your dApp or Private Chain plan.
        </Typography>
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', md: 'repeat(3, 1fr)' },
            gap: 1.25,
          }}
        >
          {[
            'DID & Verifiable Credentials', 'Selective Disclosure', 'Hardware Key Attestation', 'TOTP 2FA Enforcement', 'Role-Based Access Matrix',
            'Sanctions & AML Screening', 'Fraud Risk Scoring', 'Rate-Limit Guardrails', 'Compliance Attestations', 'ISO 27001 Evidence Export',
            'High-Audit Finality Profile', 'Multi-Region Validator Mesh', 'Archive History Retention', 'Custody Challenge Proofs', 'Checkpoint Anchoring',
            'Governance Timelock', 'Multi-Org Council Voting', 'Quorum Escalation Rules', 'Schema Evolution & Rollback', 'On-Chain Audit Streaming',
            'Automated Workflow Queue', 'Escrow Settlement Engine', 'RTGS Clearing Adapter', 'Trade Finance Documents', 'Supply Traceability Ledger',
            'Dedicated Indexing Node', 'Private RPC Gateway', 'Merkle Inclusion Verifier', 'Custom Webhook Dispatcher', 'Enterprise Email Relay',
            'BYOC AWS Deployment', 'BYOC GCP Deployment', 'On-Premise Air-Gapped Kit', '24/7 Institutional SLA', 'Dedicated Solution Architect',
          ].map((sku, idx) => (
            <Card key={sku} variant="outlined" sx={{ px: 2, py: 1.25, borderRadius: 2 }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center">
                <Typography variant="caption" fontWeight={700}>
                  {String(idx + 1).padStart(2, '0')}. {sku}
                </Typography>
                <Chip label="Add-On" size="small" variant="outlined" sx={{ height: 20, fontSize: '0.65rem' }} />
              </Stack>
            </Card>
          ))}
        </Box>
      </Box>

      {/* Footer note */}
      <Typography variant="caption" sx={{ mt: 5, opacity: 0.5, textAlign: 'center', maxWidth: 700 }}>
        14-day free trial requires a valid payment card. No charge during the trial period. If not canceled before
        day 14, the subscription auto-converts to the selected plan at the standard monthly price.
        All prices in USD, exclusive of applicable taxes. Cancel anytime.
      </Typography>
    </Box>
  );
}
