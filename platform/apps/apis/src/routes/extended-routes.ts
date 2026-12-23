import crypto from 'node:crypto';
import type http from 'node:http';
import { nanoid } from 'nanoid';
import { z } from 'zod';
import { operatorHasCapability } from '../config.js';
import { verifyStripeWebhookSignature } from '../drivers/live-drivers.js';
import { CATALOGUE_ADDONS, CATALOGUE_TIERS } from '../drivers/payments.js';
import { ApiError } from '../errors.js';
import { enforceSurfaceAccessKey } from '../security/surface-auth.js';
import { sha256Hex } from '../security/crypto.js';
import {
  executeGraphQuery,
  renderApiConsoleHtml,
  renderGeneratedApplicationHtml,
  renderOfflineWorkerJs,
} from '../services/app-engine.js';
import { compileBlueprint } from '../services/compiler.js';
import { readChainRecords, type ChainSurfaceRecord } from '../services/chain-action.js';
import { activeChainDeployment, loadDeploymentBlueprint } from '../services/deployment-blueprint.js';
import { subscribeDeploymentStream } from '../services/surface-events.js';
import type { ApisContext, RouteManifestEntry } from './router.js';

export const EXTENDED_ROUTE_MANIFEST: RouteManifestEntry[] = [
  { method: 'POST', path: '/api/auth/recovery-code', auth: 'public', summary: 'Redeem one-time second-factor recovery code' },
  { method: 'GET', path: '/api/workspaces/:id/members', auth: 'session', summary: 'List workspace members and roles' },
  { method: 'POST', path: '/api/workspaces/:id/members', auth: 'session', summary: 'Assign workspace member role' },
  { method: 'DELETE', path: '/api/workspaces/:id/members/:userId', auth: 'session', summary: 'Remove workspace member' },
  { method: 'POST', path: '/api/workspaces/:id/transfer', auth: 'session', summary: 'Transfer workspace ownership' },
  { method: 'DELETE', path: '/api/workspaces/:id', auth: 'session', summary: 'Delete workspace' },
  { method: 'GET', path: '/api/workspaces/:id/keys', auth: 'session', summary: 'List workspace access keys' },
  { method: 'POST', path: '/api/workspaces/:id/keys', auth: 'session', summary: 'Issue scoped workspace access key' },
  { method: 'DELETE', path: '/api/workspaces/:id/keys/:keyId', auth: 'session', summary: 'Revoke workspace access key' },
  { method: 'GET', path: '/api/billing/invoices/:id/document', auth: 'session', summary: 'Read invoice document' },
  { method: 'POST', path: '/api/billing/change-tier', auth: 'session', summary: 'Change workspace tier with proration summary' },
  { method: 'POST', path: '/api/billing/export-charge', auth: 'session', summary: 'Record pay-per-use chain data export charge' },
  { method: 'POST', path: '/api/billing/webhooks/stripe', auth: 'public', summary: 'Receive signed payment provider webhook' },
  { method: 'POST', path: '/api/relayer/throttle', auth: 'session', summary: 'Throttle account on deployment relayer' },
  { method: 'POST', path: '/api/relayer/release', auth: 'session', summary: 'Release throttled account on deployment relayer' },
  { method: 'GET', path: '/api/integrations/providers', auth: 'public', summary: 'List 45 integration recipe providers' },
  { method: 'GET', path: '/api/support', auth: 'session', summary: 'List support requests' },
  { method: 'POST', path: '/api/support', auth: 'session', summary: 'Create support request' },
  { method: 'GET', path: '/api/support/:id/diagnostics', auth: 'session', summary: 'Generate deployment diagnostics bundle (no customer records)' },
  { method: 'GET', path: '/api/operator/users', auth: 'operator', summary: 'Operator user metadata list' },
  { method: 'GET', path: '/api/operator/projects', auth: 'operator', summary: 'Operator project metadata list' },
  { method: 'GET', path: '/api/operator/deployments', auth: 'operator', summary: 'Operator deployment list' },
  { method: 'GET', path: '/api/operator/billing', auth: 'operator', summary: 'Operator billing summary' },
  { method: 'GET', path: '/api/operator/support', auth: 'operator', summary: 'Operator support requests' },
  { method: 'GET', path: '/api/operator/audit', auth: 'operator', summary: 'Operator audit events' },
  { method: 'GET', path: '/api/operator/security', auth: 'operator', summary: 'Operator security summary' },
  { method: 'GET', path: '/api/operator/telemetry', auth: 'operator', summary: 'Operator telemetry health summary' },
  { method: 'POST', path: '/api/v1/deployments/:id/proofs/verify', auth: 'public', summary: 'Verify record inclusion proof' },
  { method: 'POST', path: '/api/v1/deployments/:id/webhooks', auth: 'public', summary: 'Register signed deployment webhook' },
  { method: 'GET', path: '/api/v1/deployments/:id/webhooks/deliveries', auth: 'public', summary: 'List webhook delivery log' },
  { method: 'POST', path: '/api/v1/deployments/:id/graphql', auth: 'public', summary: 'Generated surface graph query endpoint' },
  { method: 'GET', path: '/api/v1/deployments/:id/stream', auth: 'public', summary: 'Generated surface real-time SSE channel' },
  { method: 'GET', path: '/api/v1/deployments/:id/console', auth: 'public', summary: 'Generated surface in-browser API console' },
  { method: 'GET', path: '/api/v1/deployments/:id/app', auth: 'public', summary: 'Generated server-rendered application' },
  { method: 'GET', path: '/api/v1/deployments/:id/i18n.json', auth: 'public', summary: 'Generated application extracted translation catalogue' },
  { method: 'GET', path: '/api/v1/deployments/:id/sw.js', auth: 'public', summary: 'Generated application offline worker' },
];

export const RECIPE_PROVIDERS = [
  { id: 'stripe', name: 'Stripe', category: 'Payments' },
  { id: 'paypal', name: 'PayPal', category: 'Payments' },
  { id: 'coinbase', name: 'Coinbase Commerce', category: 'Payments' },
  { id: 'lemonsqueezy', name: 'Lemon Squeezy', category: 'Payments' },
  { id: 'razorpay', name: 'Razorpay', category: 'Payments' },
  { id: 'clerk', name: 'Clerk', category: 'Auth' },
  { id: 'privy', name: 'Privy', category: 'Auth' },
  { id: 'dynamic', name: 'Dynamic', category: 'Auth' },
  { id: 'auth0', name: 'Auth0', category: 'Auth' },
  { id: 'firebase', name: 'Firebase Auth', category: 'Auth' },
  { id: 'sumsub_kyc', name: 'Sumsub KYC', category: 'Auth' },
  { id: 'chainalysis_kyt', name: 'Chainalysis KYT', category: 'Auth' },
  { id: 'docusign', name: 'DocuSign', category: 'Auth' },
  { id: 'sendgrid', name: 'SendGrid', category: 'Communication' },
  { id: 'resend', name: 'Resend', category: 'Communication' },
  { id: 'twilio', name: 'Twilio', category: 'Communication' },
  { id: 'xmtp', name: 'XMTP', category: 'Communication' },
  { id: 'push', name: 'Push Protocol', category: 'Communication' },
  { id: 's3', name: 'AWS S3', category: 'Storage' },
  { id: 'pinata', name: 'Pinata', category: 'Storage' },
  { id: 'arweave', name: 'Irys (Arweave)', category: 'Storage' },
  { id: 'filecoin', name: 'Lighthouse (Filecoin)', category: 'Storage' },
  { id: 'supabase_storage', name: 'Supabase Storage', category: 'Storage' },
  { id: 'aws_kms', name: 'AWS KMS', category: 'Storage' },
  { id: 'chainlink', name: 'Chainlink', category: 'Data' },
  { id: 'graph', name: 'The Graph', category: 'Data' },
  { id: 'alchemy', name: 'Alchemy', category: 'Data' },
  { id: 'moralis', name: 'Moralis', category: 'Data' },
  { id: 'pyth', name: 'Pyth Network', category: 'Data' },
  { id: 'apeda_agriexchange', name: 'APEDA AgriExchange', category: 'Data' },
  { id: 'icegate_cbic', name: 'ICEGATE (CBIC)', category: 'Data' },
  { id: 'nppo_india_dppq', name: 'NPPO India / DPPQ', category: 'Data' },
  { id: 'posthog', name: 'PostHog', category: 'Analytics' },
  { id: 'segment', name: 'Segment', category: 'Analytics' },
  { id: 'dune', name: 'Dune API', category: 'Analytics' },
  { id: 'ga4', name: 'Google Analytics 4', category: 'Analytics' },
  { id: 'mixpanel', name: 'Mixpanel', category: 'Analytics' },
  { id: 'cloudwatch_elk', name: 'CloudWatch + ELK', category: 'Analytics' },
  { id: 'prometheus_grafana', name: 'Prometheus + Grafana', category: 'Analytics' },
  { id: 'slack_webhook', name: 'Slack', category: 'Webhooks' },
  { id: 'discord_webhook', name: 'Discord', category: 'Webhooks' },
  { id: 'telegram_bot', name: 'Telegram Bot', category: 'Webhooks' },
  { id: 'zapier', name: 'Zapier', category: 'Webhooks' },
  { id: 'custom_webhook', name: 'Custom Endpoint', category: 'Webhooks' },
  { id: 'pagerduty', name: 'PagerDuty', category: 'Webhooks' },
] as const;

export interface RouteHelpers {
  sendJson: (res: http.ServerResponse, status: number, body: unknown) => void;
  readRawBody: (req: http.IncomingMessage) => Promise<string>;
  parseBody: <T>(schema: z.ZodType<T>, raw: unknown) => T;
  requireSession: (
    req: http.IncomingMessage,
    ctx: ApisContext,
    networkGroup: string
  ) => Promise<{ sub: string; email: string; sid: string; isOperator: boolean }>;
  networkGroup: string;
}

export async function handleExtendedRoutes(
  method: string,
  pathname: string,
  url: URL,
  req: http.IncomingMessage,
  res: http.ServerResponse,
  ctx: ApisContext,
  h: RouteHelpers
): Promise<boolean> {
  // 45 Integration Recipe Providers
  if (method === 'GET' && pathname === '/api/integrations/providers') {
    h.sendJson(res, 200, { ok: true, total: RECIPE_PROVIDERS.length, providers: RECIPE_PROVIDERS });
    return true;
  }

  // Auth: recovery-code redemption (API-009)
  if (method === 'POST' && pathname === '/api/auth/recovery-code') {
    const raw = JSON.parse((await h.readRawBody(req)) || '{}');
    const body = h.parseBody(z.object({ email: z.string().email(), recoveryCode: z.string().min(6) }), raw);
    const user = await ctx.store.findUserByEmail(body.email.toLowerCase());
    if (!user) throw new ApiError(401, 'INVALID_RECOVERY_CODE', 'Recovery code is invalid.', 'Check the email and recovery code.');
    const hashes = JSON.parse(user.recoveryCodesJson) as string[];
    const candidateHash = sha256Hex(body.recoveryCode.trim());
    const idx = hashes.indexOf(candidateHash);
    if (idx === -1) {
      throw new ApiError(401, 'INVALID_RECOVERY_CODE', 'Recovery code is invalid.', 'Use an unused recovery code.');
    }
    const remaining = hashes.filter((_, i) => i !== idx);
    await ctx.store.updateUserRecoveryCodes(user.id, JSON.stringify(remaining));
    h.sendJson(res, 200, { ok: true, verified: true, remaining: remaining.length, message: 'Recovery code accepted and consumed.' });
    return true;
  }

  // Workspace ownership transfer & delete (API-023)
  const wsActionMatch = pathname.match(/^\/api\/workspaces\/([^/]+)(?:\/(transfer))?$/);
  if (wsActionMatch && (method === 'DELETE' || (method === 'POST' && wsActionMatch[2] === 'transfer'))) {
    const claims = await h.requireSession(req, ctx, h.networkGroup);
    const wsId = wsActionMatch[1];
    const ws = await ctx.store.findWorkspaceById(wsId);
    if (!ws) throw new ApiError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.', 'Select a valid workspace.');
    if (ws.ownerId !== claims.sub && !claims.isOperator) {
      throw new ApiError(403, 'OWNER_REQUIRED', 'Only the workspace owner can transfer or delete this workspace.', 'Ask the workspace owner.');
    }
    if (method === 'POST') {
      const raw = JSON.parse((await h.readRawBody(req)) || '{}');
      const body = h.parseBody(z.object({ newOwnerId: z.string().min(1) }), raw);
      const updated = await ctx.store.transferWorkspaceOwnership(wsId, body.newOwnerId);
      await ctx.store.writeAuditEvent({
        id: `aud_${nanoid(12)}`,
        actorId: claims.sub,
        workspaceId: wsId,
        projectId: null,
        action: 'workspace.transfer',
        outcome: 'success',
        networkAddress: 'api',
        detailsJson: JSON.stringify({ newOwnerId: body.newOwnerId }),
      });
      h.sendJson(res, 200, { ok: true, workspace: updated });
      return true;
    }
    if (method === 'DELETE') {
      await ctx.store.deleteWorkspace(wsId);
      await ctx.store.writeAuditEvent({
        id: `aud_${nanoid(12)}`,
        actorId: claims.sub,
        workspaceId: wsId,
        projectId: null,
        action: 'workspace.delete',
        outcome: 'success',
        networkAddress: 'api',
        detailsJson: JSON.stringify({}),
      });
      h.sendJson(res, 200, { ok: true, deletedWorkspaceId: wsId });
      return true;
    }
  }

  // Workspace RBAC & Access Keys
  const wsSubMatch = pathname.match(/^\/api\/workspaces\/([^/]+)\/(members|keys)(?:\/([^/]+))?$/);
  if (wsSubMatch) {
    const claims = await h.requireSession(req, ctx, h.networkGroup);
    const [, wsId, subResource, targetId] = wsSubMatch;
    const ws = await ctx.store.findWorkspaceById(wsId);
    if (!ws) throw new ApiError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.', 'Select a valid workspace.');
    const memberRole = ws.ownerId === claims.sub ? 'owner' : await ctx.store.getWorkspaceMemberRole(wsId, claims.sub);
    if (!memberRole && !claims.isOperator) {
      throw new ApiError(403, 'WORKSPACE_FORBIDDEN', 'You do not belong to this workspace.', 'Ask a workspace owner for access.');
    }

    if (subResource === 'members') {
      if (method === 'GET') {
        const members = await ctx.store.listWorkspaceMembers(wsId);
        h.sendJson(res, 200, { ok: true, ownerId: ws.ownerId, members });
        return true;
      }
      if (memberRole !== 'owner' && memberRole !== 'administrator' && !claims.isOperator) {
        throw new ApiError(403, 'RBAC_FORBIDDEN', 'Only workspace owners or administrators can manage members.', 'Contact a workspace administrator.');
      }
      if (method === 'POST') {
        const raw = JSON.parse((await h.readRawBody(req)) || '{}');
        const body = h.parseBody(z.object({ userId: z.string().min(1), role: z.enum(['owner', 'administrator', 'builder', 'reader']) }), raw);
        await ctx.store.upsertWorkspaceMember({ id: `wm_${nanoid(12)}`, workspaceId: wsId, userId: body.userId, role: body.role });
        h.sendJson(res, 201, { ok: true, workspaceId: wsId, userId: body.userId, role: body.role });
        return true;
      }
      if (method === 'DELETE' && targetId) {
        await ctx.store.removeWorkspaceMember(wsId, targetId);
        h.sendJson(res, 200, { ok: true, removedUserId: targetId });
        return true;
      }
    }

    if (subResource === 'keys') {
      if (method === 'GET') {
        const keys = await ctx.store.listAccessKeys(wsId);
        h.sendJson(res, 200, { ok: true, keys });
        return true;
      }
      if (method === 'POST') {
        const raw = JSON.parse((await h.readRawBody(req)) || '{}');
        const body = h.parseBody(
          z.object({ name: z.string().min(1).max(80), scopes: z.array(z.string()).min(1), rateLimit: z.number().int().min(1).max(100000).default(1000) }),
          raw
        );
        const rawSecret = `cer_key_${crypto.randomBytes(24).toString('hex')}`;
        const keyId = `key_${nanoid(12)}`;
        await ctx.store.createAccessKey({
          id: keyId,
          workspaceId: wsId,
          name: body.name,
          keyHash: sha256Hex(rawSecret),
          prefix: rawSecret.slice(0, 14),
          scopesJson: JSON.stringify(body.scopes),
          rateLimit: body.rateLimit,
          expiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
        });
        h.sendJson(res, 201, { ok: true, keyId, secret: rawSecret, scopes: body.scopes });
        return true;
      }
      if (method === 'DELETE' && targetId) {
        await ctx.store.revokeAccessKey(targetId, wsId);
        h.sendJson(res, 200, { ok: true, revokedKeyId: targetId });
        return true;
      }
    }
  }

  // Billing extensions
  const invDocMatch = pathname.match(/^\/api\/billing\/invoices\/([^/]+)\/document$/);
  if (method === 'GET' && invDocMatch) {
    const claims = await h.requireSession(req, ctx, h.networkGroup);
    const invId = invDocMatch[1];
    const wsId = url.searchParams.get('workspaceId') || '';
    const ws = wsId ? await ctx.store.findWorkspaceById(wsId) : null;
    if (!ws || (ws.ownerId !== claims.sub && !claims.isOperator)) {
      throw new ApiError(404, 'INVOICE_NOT_FOUND', 'Invoice not found.', 'Provide a valid workspaceId.');
    }
    const inv = (await ctx.payments.listInvoices(ws.id)).find((i) => i.id === invId);
    if (!inv) throw new ApiError(404, 'INVOICE_NOT_FOUND', 'Invoice not found.', 'Check the invoice identifier.');
    h.sendJson(res, 200, { ok: true, invoice: inv, currency: 'USD', issuer: 'Caerulean Bytechains Private Limited' });
    return true;
  }

  if (method === 'POST' && pathname === '/api/billing/change-tier') {
    const claims = await h.requireSession(req, ctx, h.networkGroup);
    const raw = JSON.parse((await h.readRawBody(req)) || '{}');
    const body = h.parseBody(z.object({ workspaceId: z.string().min(1), newTierId: z.string().min(1) }), raw);
    const ws = await ctx.store.findWorkspaceById(body.workspaceId);
    if (!ws || ws.ownerId !== claims.sub) throw new ApiError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.', 'Provide workspaceId.');
    const nextTier = CATALOGUE_TIERS.find((t) => t.id === body.newTierId);
    if (!nextTier || nextTier.division !== ws.division) {
      throw new ApiError(400, 'TIER_DIVISION_MISMATCH', 'Selected tier does not belong to this division.', 'Choose a tier in the workspace division.');
    }
    const curSub = ctx.payments.loadWorkspaceBilling
      ? (await ctx.payments.loadWorkspaceBilling(ws.id)).subscription
      : await ctx.payments.getSubscription(ws.id);
    const periodValid =
      curSub?.status === 'active' &&
      (!curSub.currentPeriodEnd || Date.parse(curSub.currentPeriodEnd) > Date.now());
    if (periodValid && curSub.tierId === nextTier.id) {
      throw new ApiError(
        409,
        'SAME_PLAN',
        'This workspace is already subscribed to the selected plan.',
        'Choose a different plan in this division or wait until the current billing period ends.'
      );
    }
    const currentAddOns = Object.keys(curSub?.addOns ?? {});
    const kept = currentAddOns.filter((id) => CATALOGUE_ADDONS.find((a) => a.id === id)?.eligibleTiers.includes(nextTier.id));
    const removed = currentAddOns.filter((id) => !kept.includes(id));
    const addOnMap: Record<string, number> = {};
    for (const id of kept) addOnMap[id] = curSub?.addOns[id] ?? 1;
    const updated = await ctx.payments.checkout({
      workspaceId: ws.id,
      division: ws.division,
      tierId: nextTier.id,
      addOns: addOnMap,
    });
    h.sendJson(res, 200, { ok: true, subscription: updated.subscription, invoice: updated.invoice, addOnsKept: kept, addOnsRemoved: removed });
    return true;
  }

  if (method === 'POST' && pathname === '/api/billing/export-charge') {
    const claims = await h.requireSession(req, ctx, h.networkGroup);
    const raw = JSON.parse((await h.readRawBody(req)) || '{}');
    const body = h.parseBody(z.object({ workspaceId: z.string().min(1) }), raw);
    const ws = await ctx.store.findWorkspaceById(body.workspaceId);
    if (!ws || ws.ownerId !== claims.sub) throw new ApiError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.', 'Provide workspaceId.');
    const result = await ctx.payments.checkout({
      workspaceId: ws.id,
      division: ws.division,
      tierId: ws.tier,
      addOns: { dapps_chain_export: 1 },
    });
    h.sendJson(res, 200, { ok: true, chargeUsd: 10, invoice: result.invoice });
    return true;
  }

  if (method === 'POST' && pathname === '/api/billing/webhooks/stripe') {
    const rawBody = await h.readRawBody(req);
    const sigHeader = req.headers['stripe-signature'];
    if (ctx.config.mode === 'live') {
      if (!sigHeader || typeof sigHeader !== 'string') {
        throw new ApiError(400, 'MISSING_SIGNATURE', 'Webhook signature header is missing.', 'Provide the payment webhook signing secret.');
      }
      const secret = process.env.CERULEA_STRIPE_WEBHOOK_SECRET || '';
      if (!verifyStripeWebhookSignature(rawBody, sigHeader, secret)) {
        throw new ApiError(401, 'INVALID_WEBHOOK_SIGNATURE', 'Payment webhook signature verification failed or exceeded tolerance.', 'Verify CERULEA_STRIPE_WEBHOOK_SECRET and system clock.');
      }
    }
    let event: { id?: string; type?: string; data?: { object?: Record<string, unknown> } } = {};
    try {
      event = rawBody ? (JSON.parse(rawBody) as typeof event) : {};
    } catch {
      throw new ApiError(400, 'INVALID_WEBHOOK_PAYLOAD', 'Webhook body must be valid JSON.', 'Send a valid Stripe event payload.');
    }
    const eventId = event.id ? String(event.id) : '';
    if (eventId) {
      const already = await ctx.store.getStateJson<{ processedAt: string }>(`stripe_event:${eventId}`);
      if (already) {
        h.sendJson(res, 200, { ok: true, received: true, duplicate: true, eventId });
        return true;
      }
    }
    const obj = (event.data?.object ?? {}) as Record<string, unknown>;
    const meta = (obj.metadata && typeof obj.metadata === 'object' ? obj.metadata : {}) as Record<string, unknown>;
    const workspaceId = String(meta.workspaceId ?? obj.client_reference_id ?? '');
    if (workspaceId && event.type) {
      if (event.type === 'checkout.session.completed' || event.type === 'invoice.paid') {
        const resumed = ctx.payments.resume(workspaceId);
        if (!resumed && meta.division && meta.tierId) {
          await ctx.payments.checkout({
            workspaceId,
            division: String(meta.division) as 'dapps' | 'enterprise' | 'govt',
            tierId: String(meta.tierId),
          });
        }
        const deps = await ctx.store.listDeployments();
        for (const d of deps.filter((dep) => dep.workspaceId === workspaceId)) {
          ctx.licensing.resumeDeployment(d.id);
        }
      } else if (event.type === 'invoice.payment_failed') {
        const daysOverdue = Number(meta.daysOverdue ?? 1);
        const sub = ctx.payments.runDunningStep(workspaceId, daysOverdue);
        const ws = await ctx.store.findWorkspaceById(workspaceId);
        const owner = ws ? await ctx.store.findUserById(ws.ownerId) : null;
        if (owner) {
          const kind = daysOverdue >= 14 ? 'suspension' : daysOverdue >= 7 ? 'warning' : 'reminder';
          await ctx.drivers.email.send(
            owner.email,
            `Cerulea billing ${kind} for workspace ${ws?.name ?? workspaceId}`,
            `Your subscription payment is ${daysOverdue} day(s) overdue. Status: ${sub?.status ?? 'past_due'}. Visit /dashboard/billing to update payment details.`
          );
        }
        if (sub && sub.status === 'suspended') {
          const deps = await ctx.store.listDeployments();
          for (const d of deps.filter((dep) => dep.workspaceId === workspaceId)) {
            ctx.licensing.suspendDeployment(d.id);
          }
        }
      } else if (event.type === 'customer.subscription.deleted') {
        ctx.payments.runDunningStep(workspaceId, 14);
        const deps = await ctx.store.listDeployments();
        for (const d of deps.filter((dep) => dep.workspaceId === workspaceId)) {
          ctx.licensing.suspendDeployment(d.id);
        }
      }
      await ctx.store.writeAuditEvent({
        id: `aud_${nanoid(12)}`,
        actorId: null,
        workspaceId,
        projectId: null,
        action: 'billing.webhook',
        outcome: 'success',
        networkAddress: h.networkGroup,
        detailsJson: JSON.stringify({ eventId, eventType: event.type }),
      });
    }
    if (eventId) {
      await ctx.store.setStateJson(`stripe_event:${eventId}`, { type: event.type ?? 'unknown', processedAt: new Date().toISOString() });
    }
    h.sendJson(res, 200, { ok: true, received: true, eventId: eventId || null, eventType: event.type ?? null, bytes: rawBody.length });
    return true;
  }

  // Relayer throttle / release
  if (method === 'POST' && (pathname === '/api/relayer/throttle' || pathname === '/api/relayer/release')) {
    const claims = await h.requireSession(req, ctx, h.networkGroup);
    const raw = JSON.parse((await h.readRawBody(req)) || '{}');
    const body = h.parseBody(z.object({ deploymentId: z.string().min(1), accountId: z.string().min(1) }), raw);
    const dep = await ctx.store.findDeploymentById(body.deploymentId);
    if (!dep || (dep.actorId !== claims.sub && !claims.isOperator)) {
      throw new ApiError(404, 'DEPLOYMENT_NOT_FOUND', 'Deployment not found.', 'Check the deployment identifier.');
    }
    if (pathname.endsWith('/throttle')) ctx.relayer.throttleAccount(dep.id, body.accountId);
    else ctx.relayer.releaseAccount(dep.id, body.accountId);
    h.sendJson(res, 200, { ok: true, deploymentId: dep.id, accountId: body.accountId, throttled: pathname.endsWith('/throttle') });
    return true;
  }

  // Support & Diagnostics
  if (pathname === '/api/support') {
    const claims = await h.requireSession(req, ctx, h.networkGroup);
    if (method === 'GET') {
      const wsId = url.searchParams.get('workspaceId') || undefined;
      const requests = await ctx.store.listSupportRequests(wsId);
      h.sendJson(res, 200, { ok: true, requests: requests.filter((r) => r.actorId === claims.sub || claims.isOperator) });
      return true;
    }
    if (method === 'POST') {
      const raw = JSON.parse((await h.readRawBody(req)) || '{}');
      const body = h.parseBody(z.object({ workspaceId: z.string().min(1), subject: z.string().min(3).max(200), details: z.string().min(3).max(4000) }), raw);
      const id = `sup_${nanoid(12)}`;
      await ctx.store.createSupportRequest({ id, workspaceId: body.workspaceId, actorId: claims.sub, subject: body.subject, details: body.details });
      h.sendJson(res, 201, { ok: true, id, status: 'open' });
      return true;
    }
  }

  const diagMatch = pathname.match(/^\/api\/support\/([^/]+)\/diagnostics$/);
  if (method === 'GET' && diagMatch) {
    const claims = await h.requireSession(req, ctx, h.networkGroup);
    const depId = url.searchParams.get('deploymentId') || '';
    const dep = depId ? await ctx.store.findDeploymentById(depId) : null;
    if (dep && dep.actorId !== claims.sub && !claims.isOperator) {
      throw new ApiError(403, 'FORBIDDEN', 'Deployment belongs to another workspace.', 'Select your own deployment.');
    }
    const events = dep ? await ctx.store.listAuditEvents(100) : [];
    const auditLines = dep
      ? events
        .filter((e) => {
          if (e.workspaceId !== dep.workspaceId) return false;
          try {
            const details = JSON.parse(e.detailsJson || '{}') as { deploymentId?: string };
            return details.deploymentId === dep.id;
          } catch {
            return e.detailsJson.includes(dep.id);
          }
        })
        .map((e) => ({ deploymentId: dep.id, action: e.action, outcome: e.outcome, createdAt: e.createdAt }))
      : [];
    const bundle = dep && ctx.telemetry
      ? ctx.telemetry.buildDiagnosticsBundle({
        deploymentId: dep.id,
        status: dep.status,
        blueprintHash: dep.blueprintHash,
        target: dep.target,
        mode: ctx.config.mode,
        auditLines,
      })
      : {
        deploymentId: dep?.id ?? null,
        status: dep?.status ?? null,
        blueprintHash: dep?.blueprintHash ?? null,
        target: dep?.target ?? null,
        mode: ctx.config.mode,
        logs: auditLines,
        note: 'Customer records are excluded from all diagnostics bundles.',
      };
    h.sendJson(res, 200, { ok: true, supportRequestId: diagMatch[1], ...bundle });
    return true;
  }

  // Remaining 8 Operator routes (API-096)
  if (pathname.startsWith('/api/operator/')) {
    const claims = await h.requireSession(req, ctx, h.networkGroup);
    if (!claims.isOperator) {
      throw new ApiError(403, 'OPERATOR_REQUIRED', 'This route requires the Cerulea operator role.', 'Sign in with an authorised operator account.');
    }
    if (method === 'GET' && pathname === '/api/operator/users') {
      h.sendJson(res, 200, { ok: true, users: await ctx.store.listAllUsers() });
      return true;
    }
    if (method === 'GET' && pathname === '/api/operator/projects') {
      h.sendJson(res, 200, { ok: true, projects: await ctx.store.listAllProjects() });
      return true;
    }
    if (method === 'GET' && pathname === '/api/operator/deployments') {
      const deps = await ctx.store.listDeployments();
      h.sendJson(res, 200, { ok: true, deployments: deps.map((d) => ({ id: d.id, projectId: d.projectId, status: d.status, target: d.target, blueprintHash: d.blueprintHash, updatedAt: d.updatedAt })) });
      return true;
    }
    if (method === 'GET' && pathname === '/api/operator/billing') {
      h.sendJson(res, 200, { ok: true, tiers: CATALOGUE_TIERS.length, addOns: CATALOGUE_ADDONS.length });
      return true;
    }
    if (method === 'GET' && pathname === '/api/operator/support') {
      h.sendJson(res, 200, { ok: true, requests: await ctx.store.listSupportRequests() });
      return true;
    }
    if (method === 'GET' && pathname === '/api/operator/audit') {
      if (!operatorHasCapability(ctx.config, claims.email, 'platform_health')) {
        throw new ApiError(403, 'OPERATOR_CAPABILITY_REQUIRED', 'This route requires the platform health capability.', 'Ask an administrator to grant the platform_health capability.');
      }
      h.sendJson(res, 200, { ok: true, events: await ctx.store.listAuditEvents(100) });
      return true;
    }
    if (method === 'GET' && pathname === '/api/operator/security') {
      const events = await ctx.store.listAuditEvents(100);
      h.sendJson(res, 200, { ok: true, refusals: events.filter((e) => e.outcome !== 'success').length, totalEvents: events.length });
      return true;
    }
    if (method === 'GET' && pathname === '/api/operator/telemetry') {
      if (!operatorHasCapability(ctx.config, claims.email, 'platform_health')) {
        throw new ApiError(403, 'OPERATOR_CAPABILITY_REQUIRED', 'This route requires the platform health capability.', 'Ask an administrator to grant the platform_health capability.');
      }
      const drivers = await ctx.drivers.verifyAll();
      const alerts = ctx.telemetry ? ctx.telemetry.listAlerts() : [];
      h.sendJson(res, 200, { ok: true, mode: ctx.config.mode, drivers, alerts });
      return true;
    }
  }

  // Generated Surface v1 + SSR Application Engine (API-075..094)
  const v1Extra = pathname.match(/^\/api\/v1\/deployments\/([^/]+)\/(graphql|stream|console|app|i18n\.json|sw\.js|webhooks\/deliveries)$/);
  if (v1Extra) {
    const [, deploymentId, sub] = v1Extra;
    const dep = await ctx.store.findDeploymentById(deploymentId);
    if (!dep) throw new ApiError(404, 'DEPLOYMENT_NOT_FOUND', 'Deployment not found.', 'Check the deployment identifier.');
    const requiredScope =
      sub === 'graphql' || sub === 'stream' ? 'read'
        : sub === 'webhooks/deliveries' ? 'webhooks'
          : undefined;
    await enforceSurfaceAccessKey(req, url, ctx, dep, sub, requiredScope);
    const { project, blueprint: bp } = await loadDeploymentBlueprint(ctx.store, dep);
    const compiled = compileBlueprint(bp);
    const collections = (Array.isArray(bp.collections) ? bp.collections : []) as Array<{ name?: string; fields?: Array<{ name?: string; kind?: string }> }>;
    const actions = (Array.isArray(bp.actions) ? bp.actions : []) as Array<{ name?: string; transactionClass?: string }>;
    const workflows = (Array.isArray(bp.workflows) ? bp.workflows : []) as Array<{ name?: string; states?: string[] }>;

    const surfaceRecords = async (limit: number, onlyCollection?: string): Promise<ChainSurfaceRecord[]> => {
      const chain = await activeChainDeployment(ctx.store, dep);
      if (!chain) return ctx.store.listDeploymentRecords(dep.id, onlyCollection, limit, 0);
      const declared = collections
        .map((item) => item.name)
        .filter((name): name is string => typeof name === 'string' && /^[a-z][a-z0-9_]{0,127}$/.test(name));
      if (onlyCollection && !declared.includes(onlyCollection)) return [];
      const names = onlyCollection ? [onlyCollection] : declared;
      if (!names.length) return [];
      return readChainRecords(chain, names, limit);
    };

    if (sub === 'graphql' && method === 'POST') {
      const raw = JSON.parse((await h.readRawBody(req)) || '{}') as { query?: string };
      const collection = String(raw.query ?? '').match(/collection\s*:\s*"([^"]+)"/i)?.[1];
      const records = await surfaceRecords(100, collection);
      h.sendJson(res, 200, { data: executeGraphQuery(String(raw.query ?? ''), records, collections) });
      return true;
    }
    if (sub === 'webhooks/deliveries' && method === 'GET') {
      const deliveries = await ctx.store.listWebhookDeliveries(dep.id);
      h.sendJson(res, 200, { ok: true, deliveries });
      return true;
    }
    if (sub === 'stream' && method === 'GET') {
      const recent = await ctx.store.listDeploymentRecords(dep.id, undefined, 10, 0);
      subscribeDeploymentStream(
        req,
        res,
        dep.id,
        { deploymentId: dep.id, blueprintHash: dep.blueprintHash, recentCount: recent.length },
        url.searchParams.get('once') === '1'
      );
      return true;
    }
    if (sub === 'console' && method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(renderApiConsoleHtml(dep.id, dep.blueprintHash, compiled.surfaceDescription.endpoints));
      return true;
    }
    if (sub === 'sw.js' && method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
      res.end(renderOfflineWorkerJs(dep.id));
      return true;
    }
    if (sub === 'i18n.json' && method === 'GET') {
      const rendered = renderGeneratedApplicationHtml({
        deploymentId: dep.id,
        appName: project?.name ?? 'Cerulea Application',
        blueprintHash: dep.blueprintHash,
        collections,
        actions,
        workflows,
        records: [],
      });
      h.sendJson(res, 200, { ok: true, language: 'en', messages: rendered.i18nCatalogue });
      return true;
    }
    if (sub === 'app' && method === 'GET') {
      let records: ChainSurfaceRecord[];
      try {
        records = await surfaceRecords(50);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to read live records from the chain.';
        if (/no installed blueprint/i.test(message) && project) {
          try {
            const currentBs = JSON.parse(project.buildStateJson || '{}') as Record<string, unknown>;
            const prevChain =
              currentBs.chainDeployment && typeof currentBs.chainDeployment === 'object'
                ? (currentBs.chainDeployment as Record<string, unknown>)
                : {};
            await ctx.store.updateProjectBuildState(
              project.id,
              JSON.stringify({
                ...currentBs,
                chainDeployment: { ...prevChain, status: 'needs_redeploy' },
              }),
            );
          } catch {
            // Non-fatal: still return the exact chain error below
          }
          throw new ApiError(
            503,
            'CHAIN_DEPLOYMENT_STALE',
            'This deployment is no longer on the connected chain (the chain may have been reset). Your saved Blueprint is safe.',
            'Open the project in Step 6B and click Deploy Now to re-install it on the active chain.'
          );
        }
        throw new ApiError(
          503,
          'CHAIN_RECORD_READ_FAILED',
          message,
          'Ensure cerulea-api-bridge and the target cerulea-node RPC are running, and that collection names use lowercase snake_case.'
        );
      }
      const permissions = (Array.isArray(bp.permissions) ? bp.permissions : []) as Array<{ role?: string; collection?: string; read?: boolean; create?: boolean; update?: boolean }>;
      const rendered = renderGeneratedApplicationHtml({
        deploymentId: dep.id,
        appName: project?.name ?? 'Cerulea Application',
        blueprintHash: dep.blueprintHash,
        screen: url.searchParams.get('screen') || 'list',
        role: url.searchParams.get('role') || 'member',
        collections,
        permissions,
        actions,
        workflows,
        records,
      });
      if (!rendered.gate.passed) {
        throw new ApiError(
          422,
          'ACCESSIBILITY_GATE_FAILED',
          rendered.gate.violations.join(' '),
          'Ensure contrast ratio >= 4.5:1 and required landmarks are present.'
        );
      }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(rendered.html);
      return true;
    }
  }

  return false;
}
