'use client';

import React, { Suspense, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Container,
  Divider,
  IconButton,
  Paper,
  Stack,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import RemoveIcon from '@mui/icons-material/Remove';
import CreditCardIcon from '@mui/icons-material/CreditCard';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';

interface TierMeta {
  key: string;
  label: string;
  division: 'dapps' | 'enterprise' | 'govt';
  priceUsd: number;
  billing: 'monthly' | 'one-time';
}

const CATALOGUE_TIERS: TierMeta[] = [
  { key: 'dapp-starter', label: 'dApp Starter', division: 'dapps', priceUsd: 30, billing: 'monthly' },
  { key: 'dapp-builder', label: 'dApp Builder', division: 'dapps', priceUsd: 40, billing: 'monthly' },
  { key: 'dapp-scale', label: 'dApp Scale', division: 'dapps', priceUsd: 60, billing: 'monthly' },
  { key: 'ent-core', label: 'Private Chain Core', division: 'enterprise', priceUsd: 6000, billing: 'monthly' },
  { key: 'ent-cluster', label: 'Private Chain Cluster', division: 'enterprise', priceUsd: 12000, billing: 'monthly' },
  { key: 'ent-one-time', label: 'Enterprise Perpetual Licence', division: 'enterprise', priceUsd: 48000, billing: 'one-time' },
  { key: 'govt-sovereign', label: 'Government Sovereign Network', division: 'govt', priceUsd: 18000, billing: 'monthly' },
  { key: 'govt-one-time', label: 'Government Perpetual Licence', division: 'govt', priceUsd: 95000, billing: 'one-time' },
];

const ADDONS = [
  { id: 'addon-extra-nodes', name: 'Dedicated Validator Node', priceUsd: 250 },
  { id: 'addon-archive-storage', name: 'Archive Snapshot Storage (1 TB)', priceUsd: 120 },
  { id: 'addon-priority-sla', name: 'Priority 24/7 SLA', priceUsd: 400 },
];

function CheckoutInner() {
  const router = useRouter();
  const params = useSearchParams();
  const tierKey = params.get('tier') || 'dapp-builder';
  const activeDivision = (params.get('division') || 'dapps') as 'dapps' | 'enterprise' | 'govt';

  const tier = useMemo(() => CATALOGUE_TIERS.find((t) => t.key === tierKey) ?? null, [tierKey]);
  const outsideDivision = Boolean(tier && tier.division !== activeDivision);

  const [addonQty, setAddonQty] = useState<Record<string, number>>({});
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const addonsTotal = useMemo(
    () => ADDONS.reduce((sum, a) => sum + a.priceUsd * (addonQty[a.id] ?? 0), 0),
    [addonQty],
  );

  const grandTotal = (tier?.priceUsd ?? 0) + addonsTotal;

  const handleContinue = async () => {
    if (!tier || outsideDivision) return;
    setSubmitting(true);
    setErr(null);
    try {
      const res = await fetch('/api/stripe/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tierId: tier.key,
          plan: tier.key,
          division: activeDivision,
          billing: tier.billing,
          addOns: addonQty,
          returnUrl: `/checkout/success?plan=${encodeURIComponent(tier.label)}&billing=${encodeURIComponent(tier.billing)}`,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setErr(data?.error?.message || data?.error || 'Checkout failed.');
        return;
      }
      // Live payments driver returns a hosted URL; local driver completes in place
      if (data?.url && typeof data.url === 'string' && !data.local && !data.url.startsWith('/')) {
        window.location.href = data.url;
        return;
      }
      router.push(`/checkout/success?plan=${encodeURIComponent(tier.label)}&billing=${encodeURIComponent(tier.billing)}`);
    } catch {
      setErr('Unable to reach Cerulea APIs checkout.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Box sx={{ minHeight: 'calc(100vh - 64px)', bgcolor: 'var(--c-surface)', py: 6 }}>
      <Container maxWidth="lg">
        <Typography
          variant="h4"
          sx={{ fontFamily: '"Red Hat Text", sans-serif', fontWeight: 700, mb: 0.75, color: 'var(--c-on-surface)' }}
        >
          {tier ? tier.label : 'Checkout'}
        </Typography>
        <Typography variant="body2" sx={{ color: 'var(--c-on-surface-variant)', mb: 4 }}>
          Configure optional infrastructure add-ons and confirm your workspace subscription.
        </Typography>

      {!tier || outsideDivision ? (
        <Alert severity="error" variant="outlined" sx={{ mb: 3 }}>
          <Typography variant="subtitle2" fontWeight={800}>
            Tier unavailable for this division
          </Typography>
          <Typography variant="body2">
            The requested tier ({tierKey}) does not belong to the active division ({activeDivision}). Select a valid tier from Pricing.
          </Typography>
          <Button component={Link} href="/pricing" size="small" sx={{ mt: 1 }}>
            Return to Pricing
          </Button>
        </Alert>
      ) : (
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', lg: '7fr 5fr' },
            gap: 3,
            alignItems: 'start',
          }}
        >
          <Paper
            variant="outlined"
            sx={{
              p: 3,
              borderRadius: '12px',
              bgcolor: 'var(--c-surface-lowest)',
              borderColor: 'var(--c-outline-variant)',
            }}
          >
            <Typography
              variant="subtitle1"
              sx={{ fontFamily: '"Red Hat Text", sans-serif', fontWeight: 700, mb: 2 }}
            >
              Tier &amp; Add-ons
            </Typography>
            <Stack spacing={1.5}>
              {ADDONS.map((addon) => {
                const qty = addonQty[addon.id] ?? 0;
                return (
                  <Paper
                    key={addon.id}
                    variant="outlined"
                    sx={{
                      p: 2,
                      borderRadius: '8px',
                      bgcolor: 'var(--c-surface-low)',
                      borderColor: 'var(--c-outline-variant)',
                    }}
                  >
                    <Stack direction="row" justifyContent="space-between" alignItems="center">
                      <Box>
                        <Typography variant="subtitle2" fontWeight={600}>{addon.name}</Typography>
                        <Typography variant="caption" sx={{ color: 'var(--c-on-surface-variant)', fontVariantNumeric: 'tabular-nums' }}>
                          ${addon.priceUsd} USD/mo each
                        </Typography>
                      </Box>
                      <Stack direction="row" alignItems="center" spacing={1}>
                        <IconButton
                          size="small"
                          sx={{ border: '1px solid var(--c-outline-variant)', borderRadius: '8px', width: 32, height: 32 }}
                          onClick={() => setAddonQty((p) => ({ ...p, [addon.id]: Math.max(0, qty - 1) }))}
                        >
                          <RemoveIcon fontSize="small" />
                        </IconButton>
                        <Typography
                          sx={{
                            minWidth: 24,
                            textAlign: 'center',
                            fontFamily: '"Source Code Pro", monospace',
                            fontWeight: 600,
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          {qty}
                        </Typography>
                        <IconButton
                          size="small"
                          sx={{ border: '1px solid var(--c-outline-variant)', borderRadius: '8px', width: 32, height: 32 }}
                          onClick={() => setAddonQty((p) => ({ ...p, [addon.id]: qty + 1 }))}
                        >
                          <AddIcon fontSize="small" />
                        </IconButton>
                      </Stack>
                    </Stack>
                  </Paper>
                );
              })}
            </Stack>
          </Paper>

          <Paper
            variant="outlined"
            sx={{
              p: 3,
              borderRadius: '12px',
              bgcolor: 'var(--c-surface-low)',
              borderColor: 'var(--c-outline-variant)',
            }}
          >
            <Typography
              variant="subtitle1"
              sx={{ fontFamily: '"Red Hat Text", sans-serif', fontWeight: 700, mb: 2 }}
            >
              Order Summary
            </Typography>
            <Stack spacing={1.5}>
              <Stack direction="row" justifyContent="space-between" alignItems="center">
                <Typography variant="body2" fontWeight={600}>{tier.label}</Typography>
                <Chip
                  size="small"
                  label={tier.billing === 'one-time' ? 'One-time' : 'Monthly'}
                  color={tier.billing === 'one-time' ? 'secondary' : 'primary'}
                  variant="outlined"
                />
              </Stack>
              <Stack direction="row" justifyContent="space-between">
                <Typography variant="body2" sx={{ color: 'var(--c-on-surface-variant)' }}>Base price</Typography>
                <Typography variant="body2" sx={{ fontFamily: '"Source Code Pro", monospace', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                  ${tier.priceUsd.toLocaleString()} USD {tier.billing === 'one-time' ? '(one-time)' : '/mo'}
                </Typography>
              </Stack>
              <Stack direction="row" justifyContent="space-between">
                <Typography variant="body2" sx={{ color: 'var(--c-on-surface-variant)' }}>Add-ons</Typography>
                <Typography variant="body2" sx={{ fontFamily: '"Source Code Pro", monospace', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                  ${addonsTotal.toLocaleString()} USD
                </Typography>
              </Stack>
              <Divider sx={{ borderColor: 'var(--c-outline-variant)' }} />
              <Stack direction="row" justifyContent="space-between" alignItems="center">
                <Typography variant="subtitle2" fontWeight={700}>Due Today</Typography>
                <Typography
                  variant="h6"
                  sx={{ fontFamily: '"Source Code Pro", monospace', fontWeight: 700, color: 'var(--c-primary)', fontVariantNumeric: 'tabular-nums' }}
                >
                  ${grandTotal.toLocaleString()} USD
                </Typography>
              </Stack>

              {err && <Alert severity="error">{err}</Alert>}

              <Button
                variant="contained"
                size="large"
                fullWidth
                startIcon={<CreditCardIcon />}
                onClick={handleContinue}
                disabled={submitting}
                sx={{ mt: 1, borderRadius: '8px', fontWeight: 600 }}
              >
                {submitting ? 'Processing…' : `Pay $${grandTotal.toLocaleString()} USD`}
              </Button>
            </Stack>
          </Paper>
        </Box>
      )}
      </Container>
    </Box>
  );
}

export default function CheckoutPage() {
  return (
    <Suspense fallback={<Container sx={{ py: 6 }}><Typography>Loading checkout…</Typography></Container>}>
      <CheckoutInner />
    </Suspense>
  );
}
