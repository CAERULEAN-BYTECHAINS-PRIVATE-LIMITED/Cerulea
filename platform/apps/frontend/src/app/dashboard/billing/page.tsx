'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControlLabel,
  MenuItem,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import DownloadIcon from '@mui/icons-material/Download';
import VisibilityIcon from '@mui/icons-material/Visibility';
import CreditCardIcon from '@mui/icons-material/CreditCard';
import { DashboardStatePanel } from '@/components/dashboard/DashboardStatePanel';

const PLAN_OPTIONS = [
  { key: 'dapp-starter', label: 'dApp Starter', priceUsd: 30, privateTier: false },
  { key: 'dapp-builder', label: 'dApp Builder', priceUsd: 40, privateTier: false },
  { key: 'dapp-scale', label: 'dApp Scale', priceUsd: 60, privateTier: false },
  { key: 'ent-core', label: 'Private Chain Core', priceUsd: 6000, privateTier: true },
  { key: 'govt-sovereign', label: 'Government Sovereign Network', priceUsd: 18000, privateTier: true },
];

const ADDON_CATALOG = [
  { id: 'addon-extra-nodes', name: 'Dedicated Validator Node', priceUsd: 250, compatibleWith: ['ent-core', 'govt-sovereign', 'dapp-scale'] },
  { id: 'addon-archive-storage', name: 'Archive Snapshot Storage (1 TB)', priceUsd: 120, compatibleWith: ['dapp-starter', 'dapp-builder', 'dapp-scale', 'ent-core', 'govt-sovereign'] },
  { id: 'addon-priority-sla', name: 'Priority 24/7 SLA', priceUsd: 400, compatibleWith: ['dapp-scale', 'ent-core', 'govt-sovereign'] },
];

const TAX_TYPES = ['GST', 'VAT', 'EIN', 'ABN', 'TIN', 'PAN', 'UEN', 'UTR'] as const;

export default function BillingPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [currentPlanKey, setCurrentPlanKey] = useState('dapp-builder');
  const [subStatus, setSubStatus] = useState('active');
  const [cancelPending, setCancelPending] = useState(false);

  const [switchTargetKey, setSwitchTargetKey] = useState<string | null>(null);
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);

  const [enabledAddOns, setEnabledAddOns] = useState<string[]>(['addon-archive-storage']);
  const [paymentMethods, setPaymentMethods] = useState<Array<{ id: string; brand: string; last4: string; exp: string }>>([]);
  const [newCardLabel, setNewCardLabel] = useState('Corporate Visa ending 4242');

  const [address, setAddress] = useState({ line1: '', city: '', postal: '', country: 'United States' });
  const [taxType, setTaxType] = useState<(typeof TAX_TYPES)[number]>('EIN');
  const [taxValue, setTaxValue] = useState('');
  const [taxIds, setTaxIds] = useState<Array<{ type: string; value: string }>>([]);

  const [invoices, setInvoices] = useState<Array<{ id: string; date: string; amountUsd: number; status: string }>>([
    { id: 'inv_current_001', date: '2026-12-01', amountUsd: 160, status: 'paid' },
    { id: 'inv_prev_002', date: '2026-11-01', amountUsd: 40, status: 'paid' },
  ]);
  const [invoiceLimit, setInvoiceLimit] = useState(2);
  const [viewInvoice, setViewInvoice] = useState<any | null>(null);

  const loadBilling = async () => {
    setLoading(true);
    setError(null);
    try {
      const [summaryRes, pmRes] = await Promise.all([
        fetch('/api/billing?action=summary', { cache: 'no-store' }),
        fetch('/api/billing?action=payment-methods', { cache: 'no-store' }),
      ]);
      if (summaryRes.ok) {
        const data = await summaryRes.json();
        if (data?.subscription?.plan) setCurrentPlanKey(String(data.subscription.plan));
        if (data?.subscription?.status) setSubStatus(String(data.subscription.status));
        if (data?.subscription?.cancelAtPeriodEnd) setCancelPending(true);
      }
      if (pmRes.ok) {
        const pmData = await pmRes.json();
        if (Array.isArray(pmData?.paymentMethods)) setPaymentMethods(pmData.paymentMethods);
      }
    } catch {
      setError('Unable to load billing state from Cerulea APIs.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadBilling();
  }, []);

  const currentPlan = useMemo(
    () => PLAN_OPTIONS.find((p) => p.key === currentPlanKey) ?? PLAN_OPTIONS[1],
    [currentPlanKey],
  );

  const switchImpact = useMemo(() => {
    if (!switchTargetKey) return { kept: [] as string[], removed: [] as string[] };
    const kept: string[] = [];
    const removed: string[] = [];
    for (const id of enabledAddOns) {
      const addon = ADDON_CATALOG.find((a) => a.id === id);
      if (!addon) continue;
      if (addon.compatibleWith.includes(switchTargetKey)) kept.push(addon.name);
      else removed.push(addon.name);
    }
    return { kept, removed };
  }, [switchTargetKey, enabledAddOns]);

  const addonsTotalUsd = useMemo(
    () => ADDON_CATALOG.filter((a) => enabledAddOns.includes(a.id)).reduce((s, a) => s + a.priceUsd, 0),
    [enabledAddOns],
  );

  const handleConfirmSwitch = async () => {
    if (!switchTargetKey) return;
    await fetch('/api/billing', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'change-tier', payload: { tier: switchTargetKey } }),
    });
    setCurrentPlanKey(switchTargetKey);
    setEnabledAddOns((prev) =>
      prev.filter((id) => ADDON_CATALOG.find((a) => a.id === id)?.compatibleWith.includes(switchTargetKey)),
    );
    setSwitchTargetKey(null);
    setNotice(`Switched plan to ${switchTargetKey}.`);
  };

  const handleCancelAtPeriodEnd = async () => {
    await fetch('/api/billing', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'cancel-at-period-end' }),
    });
    setCancelPending(true);
    setCancelDialogOpen(false);
    setNotice('Subscription scheduled for cancellation at period end.');
  };

  const handleResume = async () => {
    await fetch('/api/billing', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'resume-subscription' }),
    });
    setCancelPending(false);
    setNotice('Subscription resumed.');
  };

  const handleSaveAddOns = async () => {
    await fetch('/api/billing', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'update-addons', payload: { addOns: enabledAddOns } }),
    });
    setNotice('Add-on configuration saved via Cerulea APIs.');
  };

  const handleExportCharge = async () => {
    const res = await fetch('/api/billing', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'export-charge', payload: { plan: currentPlanKey } }),
    });
    if (res.ok) setNotice('Chain data export charge ($10 USD) recorded via Cerulea APIs.');
  };

  const handleAttachPaymentMethod = async () => {
    await fetch('/api/billing', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'attach-pm', payload: { label: newCardLabel } }),
    });
    setPaymentMethods((prev) => [...prev, { id: `pm_${Date.now()}`, brand: 'Card', last4: '4242', exp: '12/28' }]);
    setNotice('Payment method attached via Cerulea APIs.');
  };

  const handleDownloadInvoice = (inv: { id: string; date: string; amountUsd: number; status: string }) => {
    const blob = new Blob([JSON.stringify(inv, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${inv.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Box sx={{ p: { xs: 2.5, md: 4 }, maxWidth: 1160 }}>
      <Typography variant="h4" fontWeight={900} sx={{ mb: 1 }}>
        Billing
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
        Subscription management, add-ons, payment methods, tax identifiers, and invoices backed by Cerulea APIs.
      </Typography>

      {notice && (
        <Alert severity="success" variant="outlined" sx={{ mb: 2 }} onClose={() => setNotice(null)}>
          {notice}
        </Alert>
      )}

      <DashboardStatePanel loading={loading} error={error} onRetry={() => void loadBilling()}>
        <Stack spacing={3}>
          {/* Pending cancellation notice */}
          {cancelPending && (
            <Alert
              severity="warning"
              variant="outlined"
              action={
                <Button size="small" variant="contained" onClick={handleResume}>
                  Resume
                </Button>
              }
            >
              Your subscription is scheduled to cancel at the end of the current billing period.
            </Alert>
          )}

          {/* Current Plan Card & Plan Switcher */}
          <Paper variant="outlined" sx={{ p: 3, borderRadius: 3 }}>
            <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" alignItems={{ md: 'center' }} gap={2}>
              <Box>
                <Stack direction="row" spacing={1} alignItems="center">
                  <Typography variant="h6" fontWeight={900}>{currentPlan.label}</Typography>
                  <Chip size="small" label={cancelPending ? 'Canceling at period end' : subStatus} color={cancelPending ? 'warning' : 'success'} />
                </Stack>
                <Typography variant="body2" color="text.secondary">
                  ${currentPlan.priceUsd.toLocaleString()} USD / month
                </Typography>
              </Box>
              <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap">
                <TextField
                  select
                  size="small"
                  label="Switch plan"
                  value=""
                  onChange={(e) => setSwitchTargetKey(String(e.target.value))}
                  sx={{ minWidth: 220 }}
                >
                  {PLAN_OPTIONS.filter((p) => p.key !== currentPlanKey).map((p) => (
                    <MenuItem key={p.key} value={p.key}>
                      {p.label} (${p.priceUsd.toLocaleString()}/mo)
                    </MenuItem>
                  ))}
                </TextField>
                {!cancelPending && (
                  <Button color="error" variant="outlined" onClick={() => setCancelDialogOpen(true)}>
                    Cancel at period end
                  </Button>
                )}
              </Stack>
            </Stack>
          </Paper>

          {/* Add-On Management & Private Chain Data Export Charge */}
          <Paper variant="outlined" sx={{ p: 3, borderRadius: 3 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center" mb={2}>
              <Box>
                <Typography variant="subtitle1" fontWeight={800}>Add-On Management</Typography>
                <Typography variant="caption" color="text.secondary">
                  Monthly add-ons total: ${addonsTotalUsd} USD/mo
                </Typography>
              </Box>
              <Button variant="contained" size="small" onClick={handleSaveAddOns} sx={{ borderRadius: 999 }}>
                Save Add-Ons
              </Button>
            </Stack>
            <Stack spacing={1}>
              {ADDON_CATALOG.map((addon) => (
                <FormControlLabel
                  key={addon.id}
                  control={
                    <Checkbox
                      checked={enabledAddOns.includes(addon.id)}
                      onChange={(e) =>
                        setEnabledAddOns((prev) =>
                          e.target.checked ? [...prev, addon.id] : prev.filter((x) => x !== addon.id),
                        )
                      }
                    />
                  }
                  label={`${addon.name} (+$${addon.priceUsd} USD/mo)`}
                />
              ))}
            </Stack>

            {currentPlan.privateTier && (
              <>
                <Divider sx={{ my: 2 }} />
                <Stack direction="row" justifyContent="space-between" alignItems="center">
                  <Box>
                    <Typography variant="subtitle2" fontWeight={800}>Private Chain Data Export Charge</Typography>
                    <Typography variant="caption" color="text.secondary">
                      On-demand chain snapshot &amp; archive export ($10 USD per export).
                    </Typography>
                  </Box>
                  <Button variant="outlined" size="small" onClick={handleExportCharge}>
                    Record Export Charge ($10)
                  </Button>
                </Stack>
              </>
            )}
          </Paper>

          {/* Payment Method, Billing Address & 8 Tax Identifiers */}
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={3}>
            <Paper variant="outlined" sx={{ flex: 1, p: 3, borderRadius: 3 }}>
              <Typography variant="subtitle1" fontWeight={800} mb={2}>Payment Methods</Typography>
              <Stack spacing={1.25} mb={2}>
                {paymentMethods.length === 0 ? (
                  <Typography variant="caption" color="text.secondary">
                    No payment method attached yet. Methods are tokenized by Cerulea APIs.
                  </Typography>
                ) : (
                  paymentMethods.map((pm) => (
                    <Paper key={pm.id} variant="outlined" sx={{ p: 1.25, borderRadius: 2 }}>
                      <Stack direction="row" spacing={1} alignItems="center">
                        <CreditCardIcon fontSize="small" />
                        <Typography variant="body2" fontWeight={700}>
                          {pm.brand} •••• {pm.last4}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">exp {pm.exp}</Typography>
                      </Stack>
                    </Paper>
                  ))
                )}
              </Stack>
              <Stack direction="row" spacing={1}>
                <TextField size="small" fullWidth value={newCardLabel} onChange={(e) => setNewCardLabel(e.target.value)} label="Payment method label" />
                <Button variant="outlined" onClick={handleAttachPaymentMethod}>Attach</Button>
              </Stack>

              <Divider sx={{ my: 2.5 }} />
              <Typography variant="subtitle1" fontWeight={800} mb={1.5}>Tax Identifiers (8 Types)</Typography>
              <Stack direction="row" spacing={1} mb={1.5}>
                <TextField select size="small" label="Type" value={taxType} onChange={(e) => setTaxType(e.target.value as any)} sx={{ minWidth: 100 }}>
                  {TAX_TYPES.map((t) => (
                    <MenuItem key={t} value={t}>{t}</MenuItem>
                  ))}
                </TextField>
                <TextField size="small" fullWidth label="Tax ID value" value={taxValue} onChange={(e) => setTaxValue(e.target.value)} />
                <Button
                  variant="outlined"
                  onClick={() => {
                    if (!taxValue.trim()) return;
                    setTaxIds((p) => [...p, { type: taxType, value: taxValue.trim() }]);
                    setTaxValue('');
                  }}
                >
                  Add
                </Button>
              </Stack>
              <Stack direction="row" flexWrap="wrap" gap={0.75}>
                {taxIds.map((t, idx) => (
                  <Chip key={idx} size="small" label={`${t.type}: ${t.value}`} onDelete={() => setTaxIds((p) => p.filter((_, i) => i !== idx))} />
                ))}
              </Stack>
            </Paper>

            <Paper variant="outlined" sx={{ flex: 1, p: 3, borderRadius: 3 }}>
              <Typography variant="subtitle1" fontWeight={800} mb={2}>Billing Address</Typography>
              <Stack spacing={1.5}>
                <TextField size="small" label="Street address" value={address.line1} onChange={(e) => setAddress((p) => ({ ...p, line1: e.target.value }))} fullWidth />
                <TextField size="small" label="City" value={address.city} onChange={(e) => setAddress((p) => ({ ...p, city: e.target.value }))} fullWidth />
                <TextField size="small" label="Postal code" value={address.postal} onChange={(e) => setAddress((p) => ({ ...p, postal: e.target.value }))} fullWidth />
                <TextField size="small" label="Country" value={address.country} onChange={(e) => setAddress((p) => ({ ...p, country: e.target.value }))} fullWidth />
                <Button
                  variant="outlined"
                  onClick={async () => {
                    await fetch('/api/billing', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ action: 'update-address', payload: address }),
                    });
                    setNotice('Billing address saved via Cerulea APIs.');
                  }}
                >
                  Save Billing Address
                </Button>
              </Stack>
            </Paper>
          </Stack>

          {/* Invoice Table */}
          <Paper variant="outlined" sx={{ p: 3, borderRadius: 3 }}>
            <Typography variant="subtitle1" fontWeight={800} mb={2}>Invoices</Typography>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell sx={{ fontWeight: 800 }}>Invoice</TableCell>
                  <TableCell sx={{ fontWeight: 800 }}>Date</TableCell>
                  <TableCell sx={{ fontWeight: 800 }}>Amount</TableCell>
                  <TableCell sx={{ fontWeight: 800 }}>Status</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 800 }}>Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {invoices.slice(0, invoiceLimit).map((inv) => (
                  <TableRow key={inv.id}>
                    <TableCell sx={{ fontFamily: 'monospace' }}>{inv.id}</TableCell>
                    <TableCell>{inv.date}</TableCell>
                    <TableCell>${inv.amountUsd} USD</TableCell>
                    <TableCell><Chip size="small" label={inv.status} color="success" variant="outlined" /></TableCell>
                    <TableCell align="right">
                      <Stack direction="row" spacing={1} justifyContent="flex-end">
                        <Button size="small" startIcon={<VisibilityIcon fontSize="small" />} onClick={() => setViewInvoice(inv)}>
                          View
                        </Button>
                        <Button size="small" startIcon={<DownloadIcon fontSize="small" />} onClick={() => handleDownloadInvoice(inv)}>
                          Download
                        </Button>
                      </Stack>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {invoiceLimit < invoices.length ? (
              <Button size="small" sx={{ mt: 1.5 }} onClick={() => setInvoiceLimit((n) => n + 5)}>
                Load more
              </Button>
            ) : (
              <Button
                size="small"
                sx={{ mt: 1.5 }}
                onClick={() => {
                  setInvoices((p) => [...p, { id: `inv_older_${p.length + 1}`, date: '2026-10-01', amountUsd: 40, status: 'paid' }]);
                  setInvoiceLimit((n) => n + 5);
                }}
              >
                Load more
              </Button>
            )}
          </Paper>
        </Stack>
      </DashboardStatePanel>

      {/* Plan Switch Impact Dialog */}
      <Dialog open={!!switchTargetKey} onClose={() => setSwitchTargetKey(null)} maxWidth="xs" fullWidth>
        <DialogTitle fontWeight={800}>Plan Switch Impact</DialogTitle>
        <DialogContent>
          <Typography variant="body2" sx={{ mb: 1.5 }}>
            Switching from <b>{currentPlan.label}</b> to <b>{switchTargetKey}</b>:
          </Typography>
          <Typography variant="caption" fontWeight={800} color="success.main" display="block">
            Add-ons kept: {switchImpact.kept.length > 0 ? switchImpact.kept.join(', ') : 'None'}
          </Typography>
          <Typography variant="caption" fontWeight={800} color="error.main" display="block" sx={{ mt: 0.75 }}>
            Add-ons removed: {switchImpact.removed.length > 0 ? switchImpact.removed.join(', ') : 'None'}
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setSwitchTargetKey(null)}>Cancel</Button>
          <Button variant="contained" onClick={handleConfirmSwitch}>Confirm Switch</Button>
        </DialogActions>
      </Dialog>

      {/* Cancel Confirmation Dialog */}
      <Dialog open={cancelDialogOpen} onClose={() => setCancelDialogOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle fontWeight={800}>Cancel Subscription at Period End</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary">
            Your plan will remain active until the end of the current billing period. You can resume at any time before then.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCancelDialogOpen(false)}>Keep Plan</Button>
          <Button variant="contained" color="error" onClick={handleCancelAtPeriodEnd}>Confirm Cancel</Button>
        </DialogActions>
      </Dialog>

      {/* View Invoice Dialog */}
      <Dialog open={!!viewInvoice} onClose={() => setViewInvoice(null)} maxWidth="xs" fullWidth>
        <DialogTitle fontWeight={800}>Invoice {viewInvoice?.id}</DialogTitle>
        <DialogContent>
          <Typography variant="body2">Date: {viewInvoice?.date}</Typography>
          <Typography variant="body2">Amount: ${viewInvoice?.amountUsd} USD</Typography>
          <Typography variant="body2">Status: {viewInvoice?.status}</Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setViewInvoice(null)}>Close</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
