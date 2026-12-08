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
      const res = await fetch('/api/billing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'checkout',
          payload: {
            plan: tier.key,
            division: activeDivision,
            billing: tier.billing,
            addOns: addonQty,
          },
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setErr(data?.error?.message || 'Checkout failed.');
        return;
      }
      // Live payments driver returns a hosted URL; local driver completes in place
      if (data?.url && typeof data.url === 'string' && !data.local) {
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
    <Container maxWidth="md" sx={{ py: 6 }}>
      <Typography variant="h4" fontWeight={900} gutterBottom>
        Checkout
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
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={3}>
          <Paper variant="outlined" sx={{ flex: 1, p: 3, borderRadius: 3 }}>
            <Typography variant="subtitle1" fontWeight={800} mb={2}>
              Tier &amp; Add-ons
            </Typography>
            <Stack spacing={2}>
              {ADDONS.map((addon) => {
                const qty = addonQty[addon.id] ?? 0;
                return (
                  <Paper key={addon.id} variant="outlined" sx={{ p: 1.5, borderRadius: 2 }}>
                    <Stack direction="row" justifyContent="space-between" alignItems="center">
                      <Box>
                        <Typography variant="subtitle2" fontWeight={700}>{addon.name}</Typography>
                        <Typography variant="caption" color="text.secondary">${addon.priceUsd} USD/mo</Typography>
                      </Box>
                      <Stack direction="row" alignItems="center" spacing={1}>
                        <IconButton
                          size="small"
                          onClick={() => setAddonQty((p) => ({ ...p, [addon.id]: Math.max(0, qty - 1) }))}
                        >
                          <RemoveIcon fontSize="small" />
                        </IconButton>
                        <Typography fontWeight={800} sx={{ minWidth: 20, textAlign: 'center' }}>
                          {qty}
                        </Typography>
                        <IconButton
                          size="small"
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

          <Paper variant="outlined" sx={{ width: { xs: '100%', md: 340 }, p: 3, borderRadius: 3 }}>
            <Typography variant="subtitle1" fontWeight={800} mb={2}>
              Order Summary
            </Typography>
            <Stack spacing={1.25}>
              <Stack direction="row" justifyContent="space-between" alignItems="center">
                <Typography variant="body2" fontWeight={700}>{tier.label}</Typography>
                <Chip
                  size="small"
                  label={tier.billing === 'one-time' ? 'One-time' : 'Monthly'}
                  color={tier.billing === 'one-time' ? 'secondary' : 'primary'}
                  variant="outlined"
                />
              </Stack>
              <Stack direction="row" justifyContent="space-between">
                <Typography variant="body2" color="text.secondary">Base price</Typography>
                <Typography variant="body2" fontWeight={700}>
                  ${tier.priceUsd.toLocaleString()} USD {tier.billing === 'one-time' ? '(one-time)' : '/mo'}
                </Typography>
              </Stack>
              <Stack direction="row" justifyContent="space-between">
                <Typography variant="body2" color="text.secondary">Add-ons</Typography>
                <Typography variant="body2" fontWeight={700}>${addonsTotal.toLocaleString()} USD</Typography>
              </Stack>
              <Divider />
              <Stack direction="row" justifyContent="space-between">
                <Typography variant="subtitle2" fontWeight={900}>Total due</Typography>
                <Typography variant="subtitle1" fontWeight={900} color="primary.main">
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
                sx={{ mt: 1, borderRadius: 999, fontWeight: 800 }}
              >
                {submitting ? 'Processing…' : 'Continue to Payment'}
              </Button>
            </Stack>
          </Paper>
        </Stack>
      )}
    </Container>
  );
}

export default function CheckoutPage() {
  return (
    <Suspense fallback={<Container sx={{ py: 6 }}><Typography>Loading checkout…</Typography></Container>}>
      <CheckoutInner />
    </Suspense>
  );
}
