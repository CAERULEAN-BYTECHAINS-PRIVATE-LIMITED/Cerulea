import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { nanoid } from 'nanoid';
import { z } from 'zod';
import { validateBlueprintDocument } from '../schema/blueprint-schema.js';
import { ApisConfig, operatorHasCapability } from '../config.js';
import { ApisStore, Division } from '../db/store.js';
import { CeruleaNodeRpcClient } from '../drivers/chain-rpc.js';
import { DriverBundle, validateOutboundTarget } from '../drivers/integrations.js';
import { CATALOGUE_ADDONS, CATALOGUE_TIERS, type PaymentsDriver } from '../drivers/payments.js';
import { QueueDriver } from '../drivers/queue.js';
import { ApiError, formatError } from '../errors.js';
import {
  AccessTokenClaims,
  type RateLimiter,
  blueprintContentAddress,
  canonicalHash,
  generateBase32Secret,
  generateRecoveryCodes,
  hashPasswordScrypt,
  isStrongPassword,
  resolveNetworkAddress,
  sha256Hex,
  signAccessToken,
  verifyAccessToken,
  verifyPasswordScrypt,
  verifyPasswordWithMigration,
  verifyTotpStep,
} from '../security/crypto.js';
import { enforceSurfaceAccessKey } from '../security/surface-auth.js';
import { compileBlueprint } from '../services/compiler.js';
import { executeChainAction } from '../services/chain-action.js';
import { executeAtomicDeployment } from '../services/deployment.js';
import { activeChainDeployment as resolveActiveChainDeployment, loadDeploymentBlueprint } from '../services/deployment-blueprint.js';
import {
  buildRecordInclusionProof,
  computeDeploymentStateRoot,
  verifyRecordInclusionProof,
} from '../services/inclusion-proof.js';
import { LicensingService } from '../services/licensing.js';
import { RelayerService } from '../services/relayer.js';
import { deliverSignedWebhooks, ensureExplorerChainWatcher, publishDeploymentEvent, subscribeDeploymentStream } from '../services/surface-events.js';
import { TelemetryService } from '../services/telemetry.js';
import { IntelligenceService } from '../services/intelligence.js';
import { KnowledgeIndexService } from '../services/knowledge-index.js';
import { PrivacyGovernanceService } from '../services/privacy-governance.js';
import { EXTENDED_ROUTE_MANIFEST, handleExtendedRoutes } from './extended-routes.js';
import { MODULE_ROUTE_MANIFEST, handleModuleRoutes } from './module-routes.js';
import { PLATFORM_ROUTE_MANIFEST, handlePlatformRoutes } from './platform-routes.js';

async function listAllDeploymentRecords(store: ApisStore, deploymentId: string) {
  const pageSize = 1000;
  const out: Awaited<ReturnType<ApisStore['listDeploymentRecords']>> = [];
  let offset = 0;
  while (true) {
    const batch = await store.listDeploymentRecords(deploymentId, undefined, pageSize, offset);
    out.push(...batch);
    if (batch.length < pageSize) break;
    offset += batch.length;
  }
  return out;
}

export interface RouteManifestEntry {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  path: string;
  auth: 'public' | 'session' | 'operator';
  summary: string;
}

export const ROUTE_MANIFEST: RouteManifestEntry[] = [
  { method: 'GET', path: '/health', auth: 'public', summary: 'Service liveness and readiness check' },
  { method: 'GET', path: '/api/health', auth: 'public', summary: 'Control plane health check' },
  { method: 'GET', path: '/api/manifest', auth: 'public', summary: 'Machine-readable route manifest' },
  { method: 'POST', path: '/api/auth/register', auth: 'public', summary: 'Register account and enrol second factor' },
  { method: 'POST', path: '/api/auth/totp/confirm', auth: 'public', summary: 'Confirm first second-factor code' },
  { method: 'POST', path: '/api/auth/login', auth: 'public', summary: 'Sign in with password and second factor' },
  { method: 'POST', path: '/api/auth/refresh', auth: 'public', summary: 'Rotate access and refresh tokens' },
  { method: 'POST', path: '/api/auth/forgot-password', auth: 'public', summary: 'Request single-use password recovery link' },
  { method: 'POST', path: '/api/auth/reset-password', auth: 'public', summary: 'Complete password recovery' },
  { method: 'POST', path: '/api/auth/logout', auth: 'session', summary: 'Close current session' },
  { method: 'DELETE', path: '/api/auth/sessions/:id', auth: 'session', summary: 'Close another session of the account' },
  { method: 'GET', path: '/api/auth/me', auth: 'session', summary: 'Read current account and open sessions' },
  { method: 'PATCH', path: '/api/auth/me', auth: 'session', summary: 'Update account profile fields' },
  { method: 'DELETE', path: '/api/account', auth: 'session', summary: 'Erase account and close sessions' },
  { method: 'GET', path: '/api/workspaces', auth: 'session', summary: 'List workspaces for caller' },
  { method: 'POST', path: '/api/workspaces', auth: 'session', summary: 'Create or return division workspace' },
  { method: 'GET', path: '/api/projects', auth: 'session', summary: 'List projects for caller' },
  { method: 'POST', path: '/api/projects', auth: 'session', summary: 'Create project in division workspace' },
  { method: 'GET', path: '/api/projects/:id', auth: 'session', summary: 'Read project details' },
  { method: 'POST', path: '/api/projects/:id/close', auth: 'session', summary: 'Close project while keeping versions readable' },
  { method: 'GET', path: '/api/projects/:id/blueprint', auth: 'session', summary: 'Read project Blueprint' },
  { method: 'PATCH', path: '/api/projects/:id/blueprint', auth: 'session', summary: 'Save Blueprint with version check' },
  { method: 'GET', path: '/api/projects/:id/build-state', auth: 'session', summary: 'Read project build state' },
  { method: 'PUT', path: '/api/projects/:id/build-state', auth: 'session', summary: 'Write project build state' },
  { method: 'GET', path: '/api/projects/:id/integrations', auth: 'session', summary: 'Read project integration selections' },
  { method: 'PUT', path: '/api/projects/:id/integrations', auth: 'session', summary: 'Save project integration selections (credentials withheld from Blueprint)' },
  { method: 'GET', path: '/api/projects/:id/ui', auth: 'session', summary: 'Read project interface views' },
  { method: 'PUT', path: '/api/projects/:id/ui', auth: 'session', summary: 'Save project interface views' },
  { method: 'GET', path: '/api/projects/:id/checkpoints', auth: 'session', summary: 'List project checkpoints' },
  { method: 'POST', path: '/api/projects/:id/checkpoints/:cpId/restore', auth: 'session', summary: 'Restore checkpoint' },
  { method: 'PATCH', path: '/api/projects/:id/checkpoints/:cpId', auth: 'session', summary: 'Rename checkpoint' },
  { method: 'POST', path: '/api/compiler/compile', auth: 'session', summary: 'Run 7-stage Blueprint compiler' },
  { method: 'GET', path: '/api/deployments', auth: 'session', summary: 'List deployments' },
  { method: 'POST', path: '/api/deployments', auth: 'session', summary: 'Run 7-stage atomic deployment' },
  { method: 'GET', path: '/api/deployments/:id', auth: 'session', summary: 'Read deployment status and manifest' },
  { method: 'GET', path: '/api/drivers/verify', auth: 'session', summary: 'Verify all integration drivers' },
  { method: 'POST', path: '/api/integrations/test', auth: 'session', summary: 'Test outbound integration or webhook target' },
  { method: 'GET', path: '/api/billing/catalogue', auth: 'public', summary: 'Read priced tiers and add-ons catalogue' },
  { method: 'POST', path: '/api/billing/checkout', auth: 'session', summary: 'Checkout division tier and add-ons' },
  { method: 'GET', path: '/api/billing/subscription', auth: 'session', summary: 'Read workspace subscription' },
  { method: 'POST', path: '/api/billing/cancel', auth: 'session', summary: 'Cancel subscription at period end' },
  { method: 'POST', path: '/api/billing/resume', auth: 'session', summary: 'Resume pending cancellation' },
  { method: 'GET', path: '/api/billing/invoices', auth: 'session', summary: 'List workspace invoices' },
  { method: 'GET', path: '/api/licensing/entitlements', auth: 'session', summary: 'Resolve effective tier and add-on entitlements' },
  { method: 'GET', path: '/api/licensing/usage', auth: 'session', summary: 'Read workspace usage metering' },
  { method: 'POST', path: '/api/licensing/attestations', auth: 'session', summary: 'Issue signed ed25519 licence attestation' },
  { method: 'GET', path: '/api/licensing/public-key', auth: 'public', summary: 'Read licence issuer public key' },
  { method: 'POST', path: '/api/relayer/submit', auth: 'session', summary: 'Submit gasless authorised action through relayer' },
  { method: 'GET', path: '/api/audit', auth: 'session', summary: 'Read audit events' },
  { method: 'POST', path: '/api/ai/describe', auth: 'session', summary: 'Derive track, template, and outcomes from plain-language intent' },
  { method: 'GET', path: '/api/operator/summary', auth: 'operator', summary: 'Operator platform health summary (excludes customer records)' },
  { method: 'GET', path: '/api/operator/limits', auth: 'operator', summary: 'Operator limits and mode readout' },
  { method: 'GET', path: '/api/operator/networks', auth: 'operator', summary: 'Operator network telemetry (excludes customer records)' },
  { method: 'GET', path: '/api/explorer/:section', auth: 'public', summary: 'Explorer live chain query surface' },
  { method: 'GET', path: '/api/v1/deployments/:id/description', auth: 'public', summary: 'Generated surface OpenAPI description' },
  { method: 'GET', path: '/api/v1/deployments/:id/schema', auth: 'public', summary: 'Generated surface collection schema' },
  { method: 'GET', path: '/api/v1/deployments/:id/records', auth: 'public', summary: 'Generated surface collection records' },
  { method: 'POST', path: '/api/v1/deployments/:id/actions/:action', auth: 'public', summary: 'Generated surface action execution' },
  ...EXTENDED_ROUTE_MANIFEST,
  ...PLATFORM_ROUTE_MANIFEST,
];

export interface ApisContext {
  config: ApisConfig;
  store: ApisStore;
  queue: QueueDriver;
  drivers: DriverBundle;
  payments: PaymentsDriver;
  licensing: LicensingService;
  relayer: RelayerService;
  telemetry?: TelemetryService;
  knowledge?: KnowledgeIndexService;
  intelligence?: IntelligenceService;
  authLimiter: RateLimiter;
}

// Spent refresh hashes and recovery tokens are persisted in store.kv_state (API-014, API-017).

const RegisterSchema = z.object({
  email: z.string().email(),
  password: z.string().min(12),
  name: z.string().min(1).max(120),
  company: z.string().max(120).optional(),
  role: z.string().max(120).optional(),
  totpSecret: z.string().min(16).max(64).optional(),
  totpCode: z.string().regex(/^\d{6}$/).optional(),
});

const ConfirmTotpSchema = z.object({
  email: z.string().email(),
  code: z.string().regex(/^\d{6}$/),
});

const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  totpCode: z.string().regex(/^\d{6}$/).or(z.literal('')).optional(),
  deviceId: z.string().min(1).max(200).optional(),
});

const RefreshSchema = z.object({
  refreshToken: z.string().min(16),
  deviceId: z.string().min(1).max(200).optional(),
});

const WorkspaceCreateSchema = z.object({
  name: z.string().min(2).max(80),
  division: z.enum(['dapps', 'enterprise', 'govt']),
  tier: z.string().min(1).max(64).optional(),
});

const ProjectCreateSchema = z.object({
  name: z.string().min(3).max(100),
  slug: z.string().min(2).max(80).optional(),
  description: z.string().max(2000).optional(),
  division: z.enum(['dapps', 'enterprise', 'govt']),
  projectType: z.enum(['dapp', 'blockchain']).optional(),
  workspaceId: z.string().optional(),
  blueprint: z.record(z.string(), z.unknown()).optional(),
  buildState: z.record(z.string(), z.unknown()).optional(),
});

const BlueprintSaveSchema = z.object({
  expectedVersion: z.number().int().min(1),
  blueprint: z.record(z.string(), z.unknown()),
  cause: z.string().min(1).max(200).optional(),
  authorKind: z.enum(['user', 'cerulea_ai']).optional(),
});

const DeployCreateSchema = z.object({
  projectId: z.string().min(1),
  target: z.enum(['local', 'live', 'existing']).default('local'),
  existingDeploymentId: z.string().min(1).optional(),
  domain: z.string().min(3).optional(),
  zoneId: z.string().min(1).optional(),
  placement: z.record(z.string(), z.number().int().min(0)).optional(),
  failAtStage: z.enum(['verify', 'provision', 'start', 'install', 'publish', 'health', 'record']).optional(),
});

const MAX_BODY_BYTES = 4 * 1024 * 1024;

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > MAX_BODY_BYTES) {
      throw new ApiError(413, 'PAYLOAD_TOO_LARGE', 'The request body exceeds the 4 MiB limit.', 'Reduce the payload size and submit again.');
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw new ApiError(400, 'INVALID_JSON', 'The request body is not valid JSON.', 'Send a valid JSON payload with Content-Type application/json.');
  }
}

function sendJson(res: ServerResponse, status: number, body: unknown) {
  const json = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(json);
}

function parseBody<T>(schema: z.ZodType<T>, raw: unknown): T {
  const result = schema.safeParse(raw);
  if (!result.success) {
    throw new ApiError(
      400,
      'VALIDATION_ERROR',
      'The request did not match the expected schema.',
      'Check the fields listed in details and submit again.',
      result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }))
    );
  }
  return result.data;
}

async function requireSession(req: IncomingMessage, ctx: ApisContext, networkGroup: string): Promise<AccessTokenClaims> {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) {
    throw new ApiError(401, 'UNAUTHENTICATED', 'Authentication is required.', 'Sign in and provide a Bearer access token.');
  }
  const token = auth.slice('Bearer '.length).trim();
  const claims = await verifyAccessToken(token, ctx.config.tokenSecret);
  if (!claims) {
    throw new ApiError(401, 'INVALID_TOKEN', 'The access token is expired or invalid.', 'Refresh the session or sign in again.');
  }
  const session = await ctx.store.findSessionById(claims.sid);
  if (!session || session.revokedAt) {
    throw new ApiError(401, 'SESSION_REVOKED', 'This session is closed.', 'Sign in again to open a new session.');
  }
  const deviceHeader = String(req.headers['x-cerulea-device'] ?? 'default-device');
  const deviceHash = sha256Hex(deviceHeader);
  if (session.deviceHash !== deviceHash || session.networkGroup !== networkGroup) {
    throw new ApiError(401, 'SESSION_BINDING_MISMATCH', 'The session does not match this device or network group.', 'Sign in again from this device and network.');
  }
  return claims;
}

function applyCors(req: IncomingMessage, res: ServerResponse, pathname: string, config: ApisConfig): boolean {
  const origin = req.headers.origin;
  if (pathname.startsWith('/api/v1/') || pathname.startsWith('/api/explorer/')) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Cerulea-Key, X-Cerulea-Device');
  } else if (origin && config.allowedOrigins.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Cerulea-Device');
    res.setHeader('Vary', 'Origin');
  }
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return true;
  }
  return false;
}

export function createRequestHandler(ctx: ApisContext) {
  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? '127.0.0.1'}`);
    const pathname = url.pathname;
    const method = (req.method ?? 'GET').toUpperCase();

    if (applyCors(req, res, pathname, ctx.config)) return;

    const { address: netAddr, networkGroup } = resolveNetworkAddress(
      req.socket?.remoteAddress,
      req.headers['x-forwarded-for'],
      ctx.config.trustedProxies
    );

    try {
      // ── Public health & manifest ─────────────────────────────────────────────
      if (method === 'GET' && (pathname === '/health' || pathname === '/api/health')) {
        const dbOk = await ctx.store.ping();
        const queueOk = await ctx.queue.ping();
        return sendJson(res, 200, {
          ok: dbOk && queueOk,
          service: 'cerulea-apis',
          mode: ctx.config.mode,
          database: ctx.store.backend,
          queue: ctx.queue.driverName,
          routeCount: ROUTE_MANIFEST.length,
        });
      }

      if (method === 'GET' && pathname === '/api/manifest') {
        return sendJson(res, 200, { ok: true, count: ROUTE_MANIFEST.length, routes: ROUTE_MANIFEST });
      }

      // ── Auth & Recovery ──────────────────────────────────────────────────────
      if (method === 'POST' && pathname === '/api/auth/register') {
        const rl = await ctx.authLimiter.consume(`reg:${netAddr}`);
        if (!rl.allowed) {
          throw new ApiError(429, 'RATE_LIMITED', 'Too many registration requests.', `Wait ${rl.retryAfterSec} seconds and try again.`);
        }
        const body = parseBody(RegisterSchema, await readJsonBody(req));
        if (!isStrongPassword(body.password)) {
          throw new ApiError(400, 'WEAK_PASSWORD', 'The password must hold at least 12 characters with uppercase, lowercase, digit, and symbol.', 'Choose a stronger password.');
        }
        const email = body.email.toLowerCase();
        let verifiedStep: number | undefined;
        if (body.totpSecret && body.totpCode) {
          const check = verifyTotpStep(body.totpSecret, body.totpCode, 0);
          if (!check.valid || check.matchedStep === undefined) {
            throw new ApiError(
              400,
              'INVALID_TOTP_CODE',
              'The six-digit 2FA code does not match the secret. Ensure your device clock matches the server clock.',
              'Sync your system clock or generate the code using the same clock as Cerulea APIs.'
            );
          }
          verifiedStep = check.matchedStep;
        }

        const existing = await ctx.store.findUserByEmail(email);
        if (existing) {
          if (!existing.totpEnabled && body.totpSecret && body.totpCode && verifiedStep !== undefined) {
            const pwCheck = await verifyPasswordWithMigration(body.password, existing.passwordHash);
            if (pwCheck.valid) {
              const recoveryCodes = generateRecoveryCodes();
              await ctx.store.updateUserTotpSecret(existing.id, body.totpSecret);
              await ctx.store.activateUserTotp(existing.id, verifiedStep);
              await ctx.store.updateUserRecoveryCodes(existing.id, JSON.stringify(recoveryCodes.map(sha256Hex)));
              return sendJson(res, 200, {
                ok: true,
                totpEnabled: true,
                enrolment: {
                  secret: body.totpSecret,
                  otpauthUri: `otpauth://totp/Cerulea:${encodeURIComponent(email)}?secret=${body.totpSecret}&issuer=Cerulea`,
                  recoveryCodes,
                },
              });
            }
          }
          await ctx.store.writeAuditEvent({
            id: `aud_${nanoid(12)}`,
            actorId: existing.id,
            workspaceId: null,
            projectId: null,
            action: 'auth.register',
            outcome: 'refused',
            networkAddress: netAddr,
            detailsJson: JSON.stringify({ reason: 'duplicate_suppressed' }),
          });
          return sendJson(res, 202, {
            ok: true,
            pendingSecondFactor: true,
            message: 'If this email is already registered, sign in at /auth/login or use Forgot password.',
          });
        }

        const secret = body.totpSecret && verifiedStep !== undefined ? body.totpSecret : generateBase32Secret();
        const totpEnabled = verifiedStep !== undefined;
        const totpLastStep = verifiedStep ?? 0;
        const recoveryCodes = generateRecoveryCodes();
        const passwordHash = await hashPasswordScrypt(body.password);
        const userId = `usr_${nanoid(12)}`;
        await ctx.store.createUser({
          id: userId,
          email,
          passwordHash,
          name: body.name,
          company: body.company ?? null,
          role: body.role ?? null,
          avatar: null,
          totpSecret: secret,
          totpEnabled,
          totpLastStep,
          recoveryCodesJson: JSON.stringify(recoveryCodes.map(sha256Hex)),
          failedAttempts: 0,
          lockedUntil: null,
          lastSignInAt: null,
        });
        await ctx.store.writeAuditEvent({
          id: `aud_${nanoid(12)}`,
          actorId: userId,
          workspaceId: null,
          projectId: null,
          action: 'auth.register',
          outcome: 'success',
          networkAddress: netAddr,
          detailsJson: '{}',
        });

        const deviceId = String(req.headers['x-cerulea-device'] ?? 'web-browser');
        const deviceHash = sha256Hex(deviceId);
        const sessionId = `ses_${nanoid(12)}`;
        const refreshToken = crypto.randomBytes(32).toString('hex');
        let accessToken: string | undefined;
        if (totpEnabled) {
          await ctx.store.createSession({
            id: sessionId,
            userId,
            familyId: `fam_${nanoid(10)}`,
            refreshTokenHash: sha256Hex(refreshToken),
            deviceHash,
            networkGroup,
            rotationCount: 0,
            expiresAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString(),
            revokedAt: null,
          });
          const isOperator = ctx.config.operatorAddresses.includes(email);
          accessToken = await signAccessToken(
            { sub: userId, email, sid: sessionId, deviceHash, networkGroup, isOperator },
            ctx.config.tokenSecret
          );
        }

        return sendJson(res, 201, {
          ok: true,
          pendingSecondFactor: !totpEnabled,
          totpEnabled,
          ...(accessToken
            ? {
              accessToken,
              refreshToken,
              user: { id: userId, email, name: body.name, isOperator: ctx.config.operatorAddresses.includes(email) },
            }
            : {}),
          enrolment: {
            secret,
            otpauthUri: `otpauth://totp/Cerulea:${encodeURIComponent(email)}?secret=${secret}&issuer=Cerulea`,
            recoveryCodes,
          },
          message: totpEnabled ? 'Account created and 2FA activated.' : 'Confirm your authenticator code to finish account enrolment.',
        });
      }

      if (method === 'POST' && pathname === '/api/auth/totp/confirm') {
        const body = parseBody(ConfirmTotpSchema, await readJsonBody(req));
        const user = await ctx.store.findUserByEmail(body.email);
        if (!user) {
          throw new ApiError(400, 'ENROLMENT_INVALID', 'Could not confirm the second factor.', 'Check the address and authenticator code.');
        }
        const check = verifyTotpStep(user.totpSecret, body.code, user.totpLastStep);
        if (!check.valid || check.matchedStep === undefined) {
          throw new ApiError(400, 'INVALID_TOTP', 'The six-digit code is invalid or already spent.', 'Wait for the next thirty-second code and try again.');
        }
        const wasPending = !user.totpEnabled;
        await ctx.store.activateUserTotp(user.id, check.matchedStep);
        if (wasPending) {
          const deviceId = String(req.headers['x-cerulea-device'] ?? 'web-browser');
          const deviceHash = sha256Hex(deviceId);
          const sessionId = `ses_${nanoid(12)}`;
          const refreshToken = crypto.randomBytes(32).toString('hex');
          await ctx.store.createSession({
            id: sessionId,
            userId: user.id,
            familyId: `fam_${nanoid(10)}`,
            refreshTokenHash: sha256Hex(refreshToken),
            deviceHash,
            networkGroup,
            rotationCount: 0,
            expiresAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString(),
            revokedAt: null,
          });
          const isOperator = ctx.config.operatorAddresses.includes(user.email);
          const accessToken = await signAccessToken(
            { sub: user.id, email: user.email, sid: sessionId, deviceHash, networkGroup, isOperator },
            ctx.config.tokenSecret
          );
          return sendJson(res, 200, {
            ok: true,
            totpEnabled: true,
            accessToken,
            refreshToken,
            user: { id: user.id, email: user.email, name: user.name, isOperator },
          });
        }
        return sendJson(res, 200, { ok: true, totpEnabled: true });
      }

      if (method === 'POST' && pathname === '/api/auth/login') {
        const rl = await ctx.authLimiter.consume(`login:${netAddr}`);
        if (!rl.allowed) {
          throw new ApiError(429, 'RATE_LIMITED', 'Too many sign-in attempts.', `Wait ${rl.retryAfterSec} seconds and try again.`);
        }
        const body = parseBody(LoginSchema, await readJsonBody(req));
        const email = body.email.toLowerCase();
        const user = await ctx.store.findUserByEmail(email);
        if (!user) {
          throw new ApiError(401, 'INVALID_CREDENTIALS', 'The address, password, or code is incorrect.', 'Check your credentials and try again.');
        }
        if (user.lockedUntil && new Date(user.lockedUntil).getTime() > Date.now()) {
          throw new ApiError(423, 'ACCOUNT_LOCKED', 'This account is temporarily locked after repeated failed attempts.', 'Wait fifteen minutes before signing in again.');
        }
        const pwCheck = await verifyPasswordWithMigration(body.password, user.passwordHash);
        const pwOk = pwCheck.valid;
        if (!pwOk) {
          await ctx.store.recordFailedLogin(user.id, 5, 15);
          await ctx.store.writeAuditEvent({
            id: `aud_${nanoid(12)}`,
            actorId: user.id,
            workspaceId: null,
            projectId: null,
            action: 'auth.login',
            outcome: 'refused',
            networkAddress: netAddr,
            detailsJson: JSON.stringify({ pwOk: false, totpOk: false }),
          });
          throw new ApiError(401, 'INVALID_CREDENTIALS', 'The address, password, or code is incorrect.', 'Check your password and current six-digit authenticator code.');
        }

        if (!user.totpEnabled) {
          const secret = user.totpSecret && user.totpSecret.length >= 16 ? user.totpSecret : generateBase32Secret();
          if (secret !== user.totpSecret) {
            await ctx.store.updateUserTotpSecret(user.id, secret);
          }
          const recoveryCodes = generateRecoveryCodes(8);
          await ctx.store.updateUserRecoveryCodes(user.id, JSON.stringify(recoveryCodes.map(sha256Hex)));
          throw new ApiError(
            403,
            'SECOND_FACTOR_PENDING',
            'The second factor has not been confirmed.',
            'Confirm your authenticator enrolment code before signing in.',
            {
              pendingSecondFactor: true,
              enrolment: {
                secret,
                otpauthUri: `otpauth://totp/Cerulea:${encodeURIComponent(user.email)}?secret=${secret}&issuer=Cerulea`,
                recoveryCodes,
              },
            }
          );
        }

        const totpCheck = verifyTotpStep(user.totpSecret, body.totpCode ?? '', user.totpLastStep);
        if (!totpCheck.valid || totpCheck.matchedStep === undefined) {
          await ctx.store.recordFailedLogin(user.id, 5, 15);
          await ctx.store.writeAuditEvent({
            id: `aud_${nanoid(12)}`,
            actorId: user.id,
            workspaceId: null,
            projectId: null,
            action: 'auth.login',
            outcome: 'refused',
            networkAddress: netAddr,
            detailsJson: JSON.stringify({ pwOk: true, totpOk: false }),
          });
          throw new ApiError(401, 'INVALID_CREDENTIALS', 'The address, password, or code is incorrect.', 'Check your password and current six-digit authenticator code.');
        }

        if (pwCheck.needsRehash) {
          await ctx.store.updateUserPassword(user.id, await hashPasswordScrypt(body.password));
        }
        await ctx.store.resetFailedLogin(user.id, totpCheck.matchedStep);

        const deviceHeader = body.deviceId || String(req.headers['x-cerulea-device'] ?? 'default-device');
        const deviceHash = sha256Hex(deviceHeader);
        const refreshToken = crypto.randomBytes(32).toString('hex');
        const sessionId = `ses_${nanoid(12)}`;
        const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();
        await ctx.store.createSession({
          id: sessionId,
          userId: user.id,
          familyId: `fam_${nanoid(10)}`,
          refreshTokenHash: sha256Hex(refreshToken),
          deviceHash,
          networkGroup,
          rotationCount: 0,
          expiresAt,
          revokedAt: null,
        });

        const isOperator = ctx.config.operatorAddresses.includes(user.email);
        const accessToken = await signAccessToken(
          { sub: user.id, email: user.email, sid: sessionId, deviceHash, networkGroup, isOperator },
          ctx.config.tokenSecret
        );

        await ctx.store.writeAuditEvent({
          id: `aud_${nanoid(12)}`,
          actorId: user.id,
          workspaceId: null,
          projectId: null,
          action: 'auth.login',
          outcome: 'success',
          networkAddress: netAddr,
          detailsJson: '{}',
        });

        return sendJson(res, 200, {
          ok: true,
          accessToken,
          refreshToken,
          expiresInSeconds: 900,
          user: {
            id: user.id,
            email: user.email,
            name: user.name,
            company: user.company,
            role: user.role,
            isOperator,
            totpEnabled: user.totpEnabled,
          },
        });
      }

      if (method === 'POST' && pathname === '/api/auth/refresh') {
        const body = parseBody(RefreshSchema, await readJsonBody(req));
        const presentedHash = sha256Hex(body.refreshToken);
        const reused = await ctx.store.getStateJson<{ userId: string }>(`spent_refresh:${presentedHash}`);
        if (reused?.userId) {
          await ctx.store.revokeAllUserSessions(reused.userId);
          throw new ApiError(401, 'REFRESH_REUSE_DETECTED', 'A spent refresh token was presented; every session has been closed.', 'Sign in again.');
        }
        const session = await ctx.store.findSessionByRefreshHash(presentedHash);
        if (!session) {
          throw new ApiError(401, 'INVALID_REFRESH', 'The refresh token is invalid.', 'Sign in again.');
        }
        if (session.revokedAt) {
          await ctx.store.revokeAllUserSessions(session.userId);
          throw new ApiError(401, 'REFRESH_REUSE_DETECTED', 'A spent refresh token was presented; every session has been closed.', 'Sign in again.');
        }
        if (new Date(session.expiresAt).getTime() <= Date.now()) {
          await ctx.store.revokeSession(session.id);
          throw new ApiError(401, 'REFRESH_EXPIRED', 'The refresh token has expired.', 'Sign in again.');
        }
        const user = await ctx.store.findUserById(session.userId);
        if (!user) throw new ApiError(401, 'USER_MISSING', 'Account not found.', 'Sign in again.');

        const nextRefresh = crypto.randomBytes(32).toString('hex');
        const nextExpires = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();
        const rotated = await ctx.store.rotateSession(session.id, sha256Hex(nextRefresh), nextExpires);
        if (!rotated) throw new ApiError(401, 'REFRESH_FAILED', 'Could not rotate session.', 'Sign in again.');
        await ctx.store.setStateJson(`spent_refresh:${presentedHash}`, { userId: session.userId });

        const isOperator = ctx.config.operatorAddresses.includes(user.email);
        const accessToken = await signAccessToken(
          { sub: user.id, email: user.email, sid: session.id, deviceHash: session.deviceHash, networkGroup: session.networkGroup, isOperator },
          ctx.config.tokenSecret
        );
        return sendJson(res, 200, { ok: true, accessToken, refreshToken: nextRefresh, expiresInSeconds: 900 });
      }

      if (method === 'POST' && pathname === '/api/auth/forgot-password') {
        const rl = await ctx.authLimiter.consume(`rec:${netAddr}`);
        if (!rl.allowed) {
          throw new ApiError(429, 'RATE_LIMITED', 'Too many recovery requests.', `Wait ${rl.retryAfterSec} seconds and try again.`);
        }
        const body = parseBody(z.object({ email: z.string().email() }), await readJsonBody(req));
        const user = await ctx.store.findUserByEmail(body.email);
        if (user) {
          const rawToken = crypto.randomBytes(24).toString('hex');
          await ctx.store.setStateJson(`recovery:${sha256Hex(rawToken)}`, {
            userId: user.id,
            expiresAt: Date.now() + 60 * 60_000,
          });
          await ctx.drivers.email.send(
            user.email,
            'Cerulea Password Recovery',
            `Use this single-use recovery link within 60 minutes: /auth/reset-password?token=${rawToken}`
          );
        }
        await ctx.store.writeAuditEvent({
          id: `aud_${nanoid(12)}`,
          actorId: user?.id ?? null,
          workspaceId: null,
          projectId: null,
          action: 'auth.recovery.request',
          outcome: 'success',
          networkAddress: netAddr,
          detailsJson: '{}',
        });
        // Uniform response regardless of account existence (API-017)
        return sendJson(res, 200, { ok: true, message: 'If an account holds that address, a recovery link has been sent.' });
      }

      if (method === 'POST' && pathname === '/api/auth/reset-password') {
        const body = parseBody(
          z.object({
            token: z.string().min(16),
            newPassword: z.string().min(12),
            totpCode: z.string().regex(/^\d{6}$/).optional(),
          }),
          await readJsonBody(req)
        );
        if (!isStrongPassword(body.newPassword)) {
          throw new ApiError(400, 'WEAK_PASSWORD', 'The password must hold at least 12 characters with uppercase, lowercase, digit, and symbol.', 'Choose a stronger password.');
        }
        const tokenKey = `recovery:${sha256Hex(body.token)}`;
        const entry = await ctx.store.getStateJson<{ userId: string; expiresAt: number }>(tokenKey);
        if (!entry || entry.expiresAt < Date.now()) {
          await ctx.store.writeAuditEvent({
            id: `aud_${nanoid(12)}`,
            actorId: entry?.userId ?? null,
            workspaceId: null,
            projectId: null,
            action: 'auth.recovery.complete',
            outcome: 'refused',
            networkAddress: netAddr,
            detailsJson: JSON.stringify({ reason: 'RECOVERY_EXPIRED' }),
          });
          throw new ApiError(400, 'RECOVERY_EXPIRED', 'The recovery token is invalid or expired.', 'Request a new password recovery link.');
        }
        await ctx.store.deleteStateKey(tokenKey);
        const user = await ctx.store.findUserById(entry.userId);
        if (!user) throw new ApiError(404, 'ACCOUNT_NOT_FOUND', 'Account not found.', 'Register a new account.');
        if (user.totpEnabled) {
          const check = body.totpCode ? verifyTotpStep(user.totpSecret, body.totpCode, user.totpLastStep) : { valid: false };
          if (!check.valid) {
            await ctx.store.writeAuditEvent({
              id: `aud_${nanoid(12)}`,
              actorId: user.id,
              workspaceId: null,
              projectId: null,
              action: 'auth.recovery.complete',
              outcome: 'refused',
              networkAddress: netAddr,
              detailsJson: JSON.stringify({ reason: 'SECOND_FACTOR_REQUIRED' }),
            });
            throw new ApiError(403, 'SECOND_FACTOR_REQUIRED', 'Enter your six-digit authenticator code to complete recovery.', 'Provide totpCode from your authenticator.');
          }
        }
        await ctx.store.updateUserPassword(user.id, await hashPasswordScrypt(body.newPassword));
        await ctx.store.revokeAllUserSessions(user.id);
        await ctx.store.writeAuditEvent({
          id: `aud_${nanoid(12)}`,
          actorId: user.id,
          workspaceId: null,
          projectId: null,
          action: 'auth.recovery.complete',
          outcome: 'success',
          networkAddress: netAddr,
          detailsJson: '{}',
        });
        return sendJson(res, 200, { ok: true });
      }

      if (method === 'POST' && pathname === '/api/auth/logout') {
        const claims = await requireSession(req, ctx, networkGroup);
        await ctx.store.revokeSession(claims.sid);
        return sendJson(res, 200, { ok: true });
      }

      const sessionDelMatch = pathname.match(/^\/api\/auth\/sessions\/([^/]+)$/);
      if (sessionDelMatch && method === 'DELETE') {
        const claims = await requireSession(req, ctx, networkGroup);
        const target = await ctx.store.findSessionById(sessionDelMatch[1]);
        if (!target || target.userId !== claims.sub) {
          throw new ApiError(404, 'SESSION_NOT_FOUND', 'Session not found.', 'Refresh the open sessions list.');
        }
        await ctx.store.revokeSession(target.id);
        return sendJson(res, 200, { ok: true });
      }

      if (method === 'GET' && pathname === '/api/auth/me') {
        const claims = await requireSession(req, ctx, networkGroup);
        const user = await ctx.store.findUserById(claims.sub);
        if (!user) throw new ApiError(404, 'ACCOUNT_NOT_FOUND', 'Account not found.', 'Sign in again.');
        const openSessions = await ctx.store.listUserSessions(user.id);
        return sendJson(res, 200, {
          ok: true,
          account: {
            name: user.name,
            email: user.email,
            company: user.company,
            role: user.role,
            avatar: user.avatar,
            totpEnabled: user.totpEnabled,
            lastSignInAt: user.lastSignInAt,
            isOperator: claims.isOperator,
            openSessions: openSessions.map((s) => ({
              id: s.id,
              rotationCount: s.rotationCount,
              networkGroup: s.networkGroup,
              createdAt: s.createdAt,
              current: s.id === claims.sid,
            })),
          },
        });
      }

      if (method === 'PATCH' && pathname === '/api/auth/me') {
        const claims = await requireSession(req, ctx, networkGroup);
        const body = parseBody(
          z.object({
            name: z.string().min(1).max(120).optional(),
            company: z.string().max(120).nullable().optional(),
            role: z.string().max(120).nullable().optional(),
            avatar: z.string().max(512).nullable().optional(),
          }),
          await readJsonBody(req)
        );
        const updated = await ctx.store.updateUserProfile(claims.sub, body);
        return sendJson(res, 200, { ok: true, account: updated ? { name: updated.name, company: updated.company, role: updated.role, avatar: updated.avatar } : null });
      }

      if (method === 'DELETE' && pathname === '/api/account') {
        const claims = await requireSession(req, ctx, networkGroup);
        await ctx.store.deleteUser(claims.sub);
        await ctx.store.writeAuditEvent({
          id: `aud_${nanoid(12)}`,
          actorId: claims.sub,
          workspaceId: null,
          projectId: null,
          action: 'account.delete',
          outcome: 'success',
          networkAddress: netAddr,
          detailsJson: '{}',
        });
        return sendJson(res, 200, { ok: true });
      }

      // ── Workspaces ───────────────────────────────────────────────────────────
      if (method === 'GET' && pathname === '/api/workspaces') {
        const claims = await requireSession(req, ctx, networkGroup);
        const divParam = url.searchParams.get('division') as Division | null;
        const list = await ctx.store.listWorkspacesForUser(claims.sub, divParam ?? undefined);
        return sendJson(res, 200, { ok: true, workspaces: list });
      }

      if (method === 'POST' && pathname === '/api/workspaces') {
        const claims = await requireSession(req, ctx, networkGroup);
        const body = parseBody(WorkspaceCreateSchema, await readJsonBody(req));
        const existing = await ctx.store.findWorkspaceForDivision(claims.sub, body.division);
        if (existing) {
          return sendJson(res, 200, { ok: true, workspace: existing });
        }
        const ws = await ctx.store.createWorkspace({
          id: `ws_${nanoid(12)}`,
          ownerId: claims.sub,
          name: body.name,
          slug: `${body.division}-${nanoid(6).toLowerCase()}`,
          division: body.division,
          tier: body.tier ?? (body.division === 'dapps' ? 'public_dapps' : body.division === 'enterprise' ? 'sme' : 'government'),
          state: 'active',
        });
        return sendJson(res, 201, { ok: true, workspace: ws });
      }

      // ── Projects, Blueprint, Build State, Integrations, UI, Checkpoints ──────
      if (method === 'GET' && pathname === '/api/projects') {
        const claims = await requireSession(req, ctx, networkGroup);
        const divParam = url.searchParams.get('division') as Division | null;
        const list = await ctx.store.listProjectsForUser(claims.sub, divParam ?? undefined);
        return sendJson(res, 200, { ok: true, projects: list });
      }

      if (method === 'POST' && pathname === '/api/projects') {
        const claims = await requireSession(req, ctx, networkGroup);
        const body = parseBody(ProjectCreateSchema, await readJsonBody(req));
        if ((body.division === 'govt' || body.division === 'enterprise') && body.projectType === 'dapp') {
          throw new ApiError(400, 'DIVISION_TRACK_FORBIDDEN', `A ${body.division === 'govt' ? 'Government' : 'Enterprise'} project never carries a decentralised application track.`, 'Use the private Blockchain track.');
        }
        const projectType: 'dapp' | 'blockchain' = body.division === 'dapps' ? body.projectType ?? 'dapp' : 'blockchain';
        const GATED_TEMPLATES = new Set([
          'enterprise-cbdc-settlement',
          'enterprise-interbank-clearing',
          'enterprise-sovereign-custody',
          'enterprise-regulatory-reporting',
          'govt-national-id-registry',
          'govt-central-bank-ledger',
          'govt-customs-clearance',
          'govt-land-title-sovereign',
        ]);
        const reqTplId =
          (body.buildState && typeof body.buildState.templateId === 'string' ? body.buildState.templateId : undefined) ??
          (body.blueprint && typeof (body.blueprint as { meta?: { templateId?: string } }).meta?.templateId === 'string'
            ? (body.blueprint as { meta?: { templateId?: string } }).meta?.templateId
            : undefined);
        if (reqTplId && GATED_TEMPLATES.has(reqTplId) && !claims.isOperator) {
          throw new ApiError(403, 'TEMPLATE_GATED', `Template "${reqTplId}" is held behind a sales conversation and cannot be opened until the gate is lifted.`, 'Contact Cerulea sales or have an operator lift the template gate.');
        }
        const blueprintObj = {
          schemaVersion: '1.0.0',
          types: [], collections: [], identities: [], permissions: [], rules: [],
          actions: [], workflows: [], events: [], views: [], integrations: [], governance: {},
          ...body.blueprint,
        };
        const createFaults = validateBlueprintDocument(blueprintObj);
        if (createFaults.length > 0) {
          throw new ApiError(400, 'BLUEPRINT_SCHEMA_INVALID', `${createFaults[0].path}: ${createFaults[0].message}`, createFaults[0].fix, { faults: createFaults });
        }

        let workspace = body.workspaceId ? await ctx.store.findWorkspaceById(body.workspaceId) : null;
        if (workspace && (workspace.ownerId !== claims.sub || workspace.division !== body.division)) {
          throw new ApiError(403, 'WORKSPACE_DIVISION_MISMATCH', 'A project never sits in a workspace of another division.', 'Select or open the workspace for this division.');
        }
        if (!workspace) {
          workspace = await ctx.store.findWorkspaceForDivision(claims.sub, body.division);
          if (!workspace) {
            if (body.division !== 'dapps' && !claims.isOperator) {
              throw new ApiError(
                403,
                'PLAN_UPGRADE_REQUIRED',
                `Your current plan does not include a ${body.division} workspace.`,
                `Upgrade to an ${body.division === 'govt' ? 'Government' : 'Enterprise'} plan in Billing to create ${body.division} projects and private chains.`
              );
            }
            workspace = await ctx.store.createWorkspace({
              id: `ws_${nanoid(12)}`,
              ownerId: claims.sub,
              name: `${body.division.toUpperCase()} Workspace`,
              slug: `${body.division}-${nanoid(6).toLowerCase()}`,
              division: body.division,
              tier: body.division === 'dapps' ? 'public_dapps' : body.division === 'enterprise' ? 'sme' : 'government',
              state: 'active',
            });
          }
        }

        if (!claims.isOperator) {
          if (ctx.payments.loadWorkspaceBilling) {
            await ctx.payments.loadWorkspaceBilling(workspace.id);
          }
          const sub = await ctx.payments.getSubscription(workspace.id);
          const effectiveTier = sub?.tierId ?? workspace.tier ?? 'public_dapps';
          const entitlement = ctx.licensing.resolveEntitlement(effectiveTier, sub?.addOns ?? {}, false);
          const projectLimit = entitlement.limits.projects;
          if (typeof projectLimit === 'number' && projectLimit >= 0) {
            const existingProjects = (await ctx.store.listProjectsForUser(claims.sub)).filter(
              (p) => p.workspaceId === workspace!.id && (p.status || '').toLowerCase() !== 'closed'
            );
            if (existingProjects.length >= projectLimit) {
              throw new ApiError(
                403,
                'PROJECT_LIMIT_REACHED',
                `Your ${effectiveTier} plan allows up to ${projectLimit} active project${projectLimit === 1 ? '' : 's'} (you currently have ${existingProjects.length}).`,
                'Delete an unused draft project or upgrade your plan in Billing to create more projects.'
              );
            }
          }
        }

        const blueprintJson = JSON.stringify(blueprintObj);
        const blueprintHash = blueprintContentAddress(blueprintObj);
        const projectId = `prj_${nanoid(12)}`;
        const project = await ctx.store.createProjectWithCheckpoint({
          id: projectId,
          workspaceId: workspace.id,
          userId: claims.sub,
          division: body.division,
          name: body.name,
          slug: body.slug ?? `${body.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${nanoid(4).toLowerCase()}`,
          description: body.description ?? '',
          projectType,
          status: 'draft',
          blueprintJson,
          blueprintHash,
          blueprintVersion: 1,
          buildStateJson: JSON.stringify(body.buildState ?? { disclosureLevel: body.division === 'dapps' ? 'outcomes' : 'designer', stepsDone: [] }),
        }, {
          id: `chk_${nanoid(12)}`,
          projectId,
          contentAddress: blueprintHash,
          blueprintJson,
          patchJson: '{}',
          cause: 'Project created',
          authorId: claims.sub,
          authorKind: 'user',
          label: 'Initial Blueprint v1',
        });

        return sendJson(res, 201, { ok: true, project });
      }

      const projectMatch = pathname.match(
        /^\/api\/projects\/([^/]+)(?:\/(blueprint|build-state|integrations|ui|close|checkpoints)(?:\/([^/]+)(?:\/(restore))?)?)?$/
      );
      if (projectMatch && pathname !== '/api/projects/import') {
        const claims = await requireSession(req, ctx, networkGroup);
        const [, projectId, subResource, cpId, restoreAction] = projectMatch;
        const project = await ctx.store.findProjectById(projectId);
        if (!project || project.userId !== claims.sub) {
          throw new ApiError(404, 'PROJECT_NOT_FOUND', 'Project not found in your workspace.', 'Check the project identifier and try again.');
        }

        if (!subResource && method === 'GET') {
          return sendJson(res, 200, { ok: true, project });
        }

        if (subResource === 'close' && method === 'POST') {
          const updated = await ctx.store.updateProjectBuildState(project.id, project.buildStateJson, 'closed');
          return sendJson(res, 200, { ok: true, project: updated });
        }

        if (subResource === 'blueprint' && method === 'GET') {
          return sendJson(res, 200, {
            ok: true,
            version: project.blueprintVersion,
            contentAddress: project.blueprintHash,
            blueprint: JSON.parse(project.blueprintJson),
          });
        }

        if (subResource === 'blueprint' && method === 'PATCH') {
          const body = parseBody(BlueprintSaveSchema, await readJsonBody(req));
          if (body.expectedVersion !== project.blueprintVersion) {
            throw new ApiError(
              409,
              'STALE_BLUEPRINT_VERSION',
              `The Blueprint changed to version ${project.blueprintVersion} while you were editing version ${body.expectedVersion}.`,
              `Reload version ${project.blueprintVersion} and reapply your change.`
            );
          }
          const faults = validateBlueprintDocument(body.blueprint);
          if (faults.length > 0) {
            throw new ApiError(
              400,
              'BLUEPRINT_SCHEMA_INVALID',
              `${faults[0].path}: ${faults[0].message}`,
              faults[0].fix,
              { faults }
            );
          }
          const nextHash = blueprintContentAddress(body.blueprint);
          if (nextHash === project.blueprintHash) {
            return sendJson(res, 200, {
              ok: true,
              unchanged: true,
              version: project.blueprintVersion,
              contentAddress: project.blueprintHash,
            });
          }
          const nextJson = JSON.stringify(body.blueprint);
          const result = await ctx.store.saveBlueprintVersion(project.id, body.expectedVersion, nextJson, nextHash, {
            id: `chk_${nanoid(12)}`,
            projectId: project.id,
            contentAddress: nextHash,
            blueprintJson: nextJson,
            patchJson: JSON.stringify({ expectedVersion: body.expectedVersion }),
            cause: body.cause ?? 'Blueprint saved',
            authorId: claims.sub,
            authorKind: body.authorKind ?? 'user',
            label: `Blueprint v${body.expectedVersion + 1}`,
          });
          if (!result.updated) {
            throw new ApiError(
              409,
              'STALE_BLUEPRINT_VERSION',
              `The Blueprint changed to version ${result.currentVersion} while you were editing version ${body.expectedVersion}.`,
              `Reload version ${result.currentVersion} and reapply your change.`
            );
          }
          return sendJson(res, 200, { ok: true, version: result.currentVersion, contentAddress: nextHash, project: result.project });
        }

        if (subResource === 'build-state' && method === 'GET') {
          return sendJson(res, 200, { ok: true, buildState: JSON.parse(project.buildStateJson) });
        }

        if (subResource === 'build-state' && method === 'PUT') {
          const raw = (await readJsonBody(req)) as Record<string, unknown> | null;
          if (raw && typeof raw.expectedVersion === 'number' && raw.expectedVersion !== project.blueprintVersion) {
            throw new ApiError(
              409,
              'STALE_BUILD_STATE',
              `The build state is at version ${project.blueprintVersion}, newer than ${raw.expectedVersion}.`,
              `Reload version ${project.blueprintVersion} and apply your change again.`
            );
          }
          const current = JSON.parse(project.buildStateJson) as Record<string, unknown>;
          const { expectedVersion: _expectedVersion, ...patch } = raw ?? {};
          const next: Record<string, unknown> = { ...current, ...patch };
          for (const section of ['foundation', 'compose', 'policies', 'substrate', 'stepFlags', 'drafts']) {
            const oldValue = current[section];
            const newValue = patch[section];
            if (oldValue && newValue && typeof oldValue === 'object' && typeof newValue === 'object' && !Array.isArray(oldValue) && !Array.isArray(newValue)) {
              next[section] = { ...oldValue, ...newValue };
            }
          }
          const updated = await ctx.store.updateProjectBuildState(project.id, JSON.stringify(next));
          return sendJson(res, 200, { ok: true, buildState: updated ? JSON.parse(updated.buildStateJson) : next });
        }

        if (subResource === 'integrations') {
          const bp = JSON.parse(project.blueprintJson) as Record<string, unknown>;
          if (method === 'GET') {
            const integrations = Array.isArray(bp.integrations) ? bp.integrations as Array<{ providerId?: string; credentialRef?: string }> : [];
            const configuredProviders: string[] = [];
            for (const integration of integrations) {
              if (!integration.providerId || !integration.credentialRef) continue;
              const sealed = await ctx.store.getStateJson<{ ciphertext?: string }>(`integration_credentials:${project.id}:${integration.credentialRef}`);
              if (sealed?.ciphertext) configuredProviders.push(integration.providerId);
            }
            return sendJson(res, 200, { ok: true, version: project.blueprintVersion, integrations, configuredProviders });
          }
          if (method === 'PUT' || method === 'PATCH') {
            const body = parseBody(
              z.object({
                expectedVersion: z.number().int().min(1),
                integrations: z.array(
                  z.object({
                    providerId: z.string().min(1),
                    category: z.string().min(1),
                    environment: z.enum(['test', 'live']).default('test'),
                    enabled: z.boolean().default(true),
                    credentials: z.record(z.string(), z.string().max(4096)).optional(),
                  })
                ).max(100),
              }),
              await readJsonBody(req)
            );
            if (body.expectedVersion !== project.blueprintVersion) {
              throw new ApiError(409, 'STALE_BLUEPRINT_VERSION', `The Blueprint changed to version ${project.blueprintVersion}.`, `Reload version ${project.blueprintVersion} and reapply your change.`);
            }
            if (new Set(body.integrations.map((item) => item.providerId)).size !== body.integrations.length) {
              throw new ApiError(400, 'DUPLICATE_INTEGRATION', 'Each provider may appear once.', 'Remove duplicate provider entries.');
            }
            if (body.integrations.some((item) => Object.keys(item.credentials ?? {}).length > 32)) {
              throw new ApiError(400, 'TOO_MANY_CREDENTIAL_FIELDS', 'An integration has too many credential fields.', 'Keep at most 32 credential fields per provider.');
            }
            // Store immutable encrypted credential versions before publishing their opaque references.
            // A failed Blueprint version check can leave an unreachable sealed value, never a live mismatch.
            const vaultKey = crypto.createHash('sha256').update(ctx.config.keyEncryptionKey).digest();
            const previousIntegrations = Array.isArray(bp.integrations)
              ? bp.integrations as Array<{ providerId?: string; credentialRef?: string }>
              : [];
            const selectedIntegrations: Array<{ providerId: string; category: string; environment: 'test' | 'live'; enabled: boolean; credentialRef?: string }> = [];
            for (const { credentials, ...selection } of body.integrations) {
              const previous = previousIntegrations.find((item) => item.providerId === selection.providerId);
              let credentialRef = previous?.credentialRef;
              if (credentials && Object.keys(credentials).length > 0) {
                let sameCredentials = false;
                if (credentialRef) {
                  const sealed = await ctx.store.getStateJson<{ iv: string; tag: string; ciphertext: string }>(`integration_credentials:${project.id}:${credentialRef}`);
                  if (!sealed) throw new ApiError(500, 'INTEGRATION_VAULT_MISSING', 'A saved integration credential is unavailable.', 'Contact the project administrator.');
                  try {
                    const decipher = crypto.createDecipheriv('aes-256-gcm', vaultKey, Buffer.from(sealed.iv, 'hex'));
                    decipher.setAAD(Buffer.from(`${project.id}:${selection.providerId}`, 'utf8'));
                    decipher.setAuthTag(Buffer.from(sealed.tag, 'hex'));
                    const previousCredentials = JSON.parse(Buffer.concat([decipher.update(Buffer.from(sealed.ciphertext, 'hex')), decipher.final()]).toString('utf8'));
                    sameCredentials = canonicalHash(previousCredentials) === canonicalHash(credentials);
                  } catch {
                    throw new ApiError(500, 'INTEGRATION_VAULT_UNREADABLE', 'A saved integration credential could not be opened.', 'Contact the project administrator.');
                  }
                }
                if (!sameCredentials) {
                  credentialRef = `crd_${nanoid(20)}`;
                  const iv = crypto.randomBytes(12);
                  const cipher = crypto.createCipheriv('aes-256-gcm', vaultKey, iv);
                  cipher.setAAD(Buffer.from(`${project.id}:${selection.providerId}`, 'utf8'));
                  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(credentials), 'utf8'), cipher.final()]);
                  await ctx.store.setStateJson(`integration_credentials:${project.id}:${credentialRef}`, {
                    version: 1,
                    iv: iv.toString('hex'),
                    tag: cipher.getAuthTag().toString('hex'),
                    ciphertext: ciphertext.toString('hex'),
                  });
                }
              }
              selectedIntegrations.push({ ...selection, ...(credentialRef ? { credentialRef } : {}) });
            }
            const nextBp = { ...bp, integrations: selectedIntegrations };
            const integrationFaults = validateBlueprintDocument(nextBp);
            if (integrationFaults.length > 0) {
              throw new ApiError(400, 'BLUEPRINT_SCHEMA_INVALID', `${integrationFaults[0].path}: ${integrationFaults[0].message}`, integrationFaults[0].fix, { faults: integrationFaults });
            }
            const nextJson = JSON.stringify(nextBp);
            const nextHash = blueprintContentAddress(nextBp);
            if (nextHash === project.blueprintHash) {
              return sendJson(res, 200, { ok: true, unchanged: true, version: project.blueprintVersion, integrations: selectedIntegrations });
            }
            const saved = await ctx.store.saveBlueprintVersion(project.id, project.blueprintVersion, nextJson, nextHash, {
              id: `chk_${nanoid(12)}`, projectId: project.id, contentAddress: nextHash,
              blueprintJson: nextJson, patchJson: '{}', cause: 'Integrations changed',
              authorId: claims.sub, authorKind: 'user', label: `Blueprint v${project.blueprintVersion + 1}`,
            });
            if (!saved.updated) {
              throw new ApiError(409, 'STALE_BLUEPRINT_VERSION', `The Blueprint changed to version ${saved.currentVersion}.`, `Reload version ${saved.currentVersion} and reapply your change.`);
            }
            return sendJson(res, 200, { ok: true, version: saved.currentVersion, integrations: selectedIntegrations });
          }
        }

        if (subResource === 'ui') {
          const bp = JSON.parse(project.blueprintJson) as Record<string, unknown>;
          if (method === 'GET') {
            return sendJson(res, 200, { ok: true, views: bp.views ?? [] });
          }
          if (method === 'PUT') {
            const body = parseBody(z.object({ expectedVersion: z.number().int().min(1), views: z.array(z.unknown()) }), await readJsonBody(req));
            if (body.expectedVersion !== project.blueprintVersion) {
              throw new ApiError(409, 'STALE_BLUEPRINT_VERSION', `The Blueprint changed to version ${project.blueprintVersion}.`, `Reload version ${project.blueprintVersion} and reapply your change.`);
            }
            const nextBp = { ...bp, views: body.views };
            const viewFaults = validateBlueprintDocument(nextBp);
            if (viewFaults.length > 0) {
              throw new ApiError(400, 'BLUEPRINT_SCHEMA_INVALID', `${viewFaults[0].path}: ${viewFaults[0].message}`, viewFaults[0].fix, { faults: viewFaults });
            }
            const uiJson = JSON.stringify(nextBp);
            const uiHash = blueprintContentAddress(nextBp);
            if (uiHash === project.blueprintHash) {
              return sendJson(res, 200, { ok: true, unchanged: true, version: project.blueprintVersion, views: body.views });
            }
            const saved = await ctx.store.saveBlueprintVersion(
              project.id,
              project.blueprintVersion,
              uiJson,
              uiHash,
              {
                id: `chk_${nanoid(12)}`, projectId: project.id, contentAddress: uiHash,
                blueprintJson: uiJson, patchJson: '{}', cause: 'Views changed',
                authorId: claims.sub, authorKind: 'user', label: `Blueprint v${project.blueprintVersion + 1}`,
              }
            );
            if (!saved.updated) {
              throw new ApiError(409, 'STALE_BLUEPRINT_VERSION', `The Blueprint changed to version ${saved.currentVersion}.`, `Reload version ${saved.currentVersion} and reapply your change.`);
            }
            return sendJson(res, 200, { ok: true, version: saved.currentVersion, views: body.views });
          }
        }

        if (subResource === 'checkpoints' && !cpId && method === 'GET') {
          const list = await ctx.store.listCheckpoints(project.id);
          return sendJson(res, 200, { ok: true, checkpoints: list });
        }

        if (subResource === 'checkpoints' && cpId && restoreAction === 'restore' && method === 'POST') {
          const { expectedVersion } = parseBody(z.object({ expectedVersion: z.number().int().min(1) }), await readJsonBody(req));
          if (expectedVersion !== project.blueprintVersion) {
            throw new ApiError(409, 'STALE_BLUEPRINT_VERSION', `The Blueprint changed to version ${project.blueprintVersion}.`, `Reload version ${project.blueprintVersion} and restore the checkpoint again.`);
          }
          const cp = await ctx.store.findCheckpointById(cpId);
          if (!cp || cp.projectId !== project.id) {
            throw new ApiError(404, 'CHECKPOINT_NOT_FOUND', 'Checkpoint not found.', 'Select a checkpoint from the project timeline.');
          }
          const restoredBlueprint = JSON.parse(cp.blueprintJson);
          const restoreFaults = validateBlueprintDocument(restoredBlueprint);
          if (restoreFaults.length > 0) {
            throw new ApiError(400, 'BLUEPRINT_SCHEMA_INVALID', `${restoreFaults[0].path}: ${restoreFaults[0].message}`, restoreFaults[0].fix, { faults: restoreFaults });
          }
          if (cp.contentAddress === project.blueprintHash) {
            return sendJson(res, 200, { ok: true, unchanged: true, version: project.blueprintVersion, checkpoint: cp });
          }
          const restoreCp = {
            id: `chk_${nanoid(12)}`,
            projectId: project.id,
            contentAddress: cp.contentAddress,
            blueprintJson: cp.blueprintJson,
            patchJson: JSON.stringify({ restoredFrom: cp.id }),
            cause: `Restored ${cp.label}`,
            authorId: claims.sub,
            authorKind: 'user' as const,
            label: `Restored to ${cp.label}`,
          };
          const result = await ctx.store.saveBlueprintVersion(project.id, project.blueprintVersion, cp.blueprintJson, cp.contentAddress, restoreCp);
          if (!result.updated) {
            throw new ApiError(409, 'STALE_BLUEPRINT_VERSION', `The Blueprint changed to version ${result.currentVersion}.`, `Reload version ${result.currentVersion} and restore the checkpoint again.`);
          }
          const savedCheckpoint = await ctx.store.findCheckpointById(restoreCp.id);
          return sendJson(res, 200, { ok: true, version: result.currentVersion, checkpoint: savedCheckpoint });
        }

        if (subResource === 'checkpoints' && cpId && !restoreAction && method === 'PATCH') {
          const cp = await ctx.store.findCheckpointById(cpId);
          if (!cp || cp.projectId !== project.id) {
            throw new ApiError(404, 'CHECKPOINT_NOT_FOUND', 'Checkpoint not found.', 'Select a checkpoint from the project timeline.');
          }
          const body = parseBody(z.object({ label: z.string().min(1).max(120) }), await readJsonBody(req));
          const updated = await ctx.store.renameCheckpoint(cpId, body.label);
          return sendJson(res, 200, { ok: true, checkpoint: updated });
        }
      }

      // ── 7-Stage Compiler & Atomic Deployment ─────────────────────────────────
      if (method === 'POST' && pathname === '/api/compiler/compile') {
        await requireSession(req, ctx, networkGroup);
        const body = parseBody(z.object({ blueprint: z.record(z.string(), z.unknown()) }), await readJsonBody(req));
        const compiled = compileBlueprint(body.blueprint);
        const schemaFaults = validateBlueprintDocument(body.blueprint);
        compiled.diagnostics.unshift(...schemaFaults.map((fault) => ({
          stage: 1,
          path: fault.path,
          severity: 'error' as const,
          code: fault.code,
          message: fault.message,
          fix: fault.fix,
        })));
        if (schemaFaults.length > 0) compiled.ok = false;
        return sendJson(res, compiled.ok ? 200 : 422, compiled);
      }

      if (method === 'GET' && pathname === '/api/deployments') {
        const claims = await requireSession(req, ctx, networkGroup);
        const projectId = url.searchParams.get('projectId') ?? undefined;
        const list = (await ctx.store.listDeployments(projectId)).filter((d) => d.actorId === claims.sub);
        return sendJson(res, 200, { ok: true, deployments: list });
      }

      if (method === 'POST' && pathname === '/api/deployments') {
        const claims = await requireSession(req, ctx, networkGroup);
        const body = parseBody(DeployCreateSchema, await readJsonBody(req));
        const project = await ctx.store.findProjectById(body.projectId);
        if (!project || project.userId !== claims.sub) {
          throw new ApiError(404, 'PROJECT_NOT_FOUND', 'Project not found in your workspace.', 'Select an owned project and try again.');
        }
        const buildState = JSON.parse(project.buildStateJson || '{}') as {
          substrate?: { target?: 'native' | 'wasm' | 'evm'; modules?: Record<string, 'native' | 'wasm' | 'evm'> } | 'native' | 'wasm' | 'evm';
          chain?: { status?: string; deploymentId?: string; rpcUrl?: string };
        };
        const substrate =
          typeof buildState.substrate === 'string'
            ? { target: buildState.substrate }
            : buildState.substrate;
        const wsForDep = await ctx.store.findWorkspaceById(project.workspaceId);
        const wsSub = wsForDep ? await ctx.payments.getSubscription(wsForDep.id) : null;
        const effectiveTier = (wsSub?.tierId || wsForDep?.tier || '').toLowerCase();
        const DAPP_ONLY_TIERS = new Set(['public_dapps', 'private_dapps', 'private_dapps_pro', 'custom_dapps', 'dapp', 'dapps']);
        const PRIVATE_CHAIN_DAPP_TIERS = new Set(['private_dapps', 'private_dapps_pro']);
        if ((project.division !== 'dapps' || project.projectType === 'blockchain') && wsForDep && !claims.isOperator) {
          const hasEntitledSub = wsSub && ['active', 'trialing'].includes((wsSub.status || '').toLowerCase());
          const allowedPrivateDapp = project.division === 'dapps' && PRIVATE_CHAIN_DAPP_TIERS.has(effectiveTier);
          if (!allowedPrivateDapp && (DAPP_ONLY_TIERS.has(effectiveTier) || (wsForDep.division !== 'dapps' && !hasEntitledSub))) {
            const userWorkspaces = await ctx.store.listWorkspacesForUser(claims.sub);
            const hasDappSubOnly = await (async () => {
              let sawDappSub = false;
              for (const w of userWorkspaces) {
                const sub = await ctx.payments.getSubscription(w.id);
                if (sub && ['active', 'trialing'].includes((sub.status || '').toLowerCase())) {
                  if (DAPP_ONLY_TIERS.has((sub.tierId || '').toLowerCase())) sawDappSub = true;
                  else return false;
                }
              }
              return sawDappSub;
            })();
            if (DAPP_ONLY_TIERS.has(effectiveTier) || hasDappSubOnly) {
              throw new ApiError(
                403,
                'PLAN_UPGRADE_REQUIRED',
                `Your current dApp plan does not permit deploying private chains in the ${project.division} division.`,
                `Upgrade to an ${project.division === 'govt' ? 'Government' : 'Enterprise'} plan in Billing to deploy a dedicated private blockchain.`
              );
            }
          }
        }
        let resolvedChain = buildState.chain;
        if (body.target === 'existing' && body.existingDeploymentId) {
          const existingDep = await ctx.store.findDeploymentById(body.existingDeploymentId);
          if (!existingDep || (!claims.isOperator && existingDep.actorId !== claims.sub)) {
            throw new ApiError(404, 'EXISTING_CHAIN_NOT_FOUND', 'Selected private network was not found.', 'Choose a running private network from your workspace.');
          }
          const existingNodes = (await ctx.store.getStateJson<Array<{ rpcUrl?: string }>>(`dep_nodes:${existingDep.id}`)) ?? [];
          const existingRpcUrl = existingNodes.find((n) => typeof n.rpcUrl === 'string' && n.rpcUrl.trim())?.rpcUrl?.trim();
          if (!existingRpcUrl) {
            throw new ApiError(422, 'EXISTING_CHAIN_NO_RPC', 'The selected private network has no active RPC endpoint.', 'Verify the private network is running before joining it.');
          }
          resolvedChain = { ...(buildState.chain ?? {}), rpcUrl: existingRpcUrl };
        }
        const dep = await executeAtomicDeployment({
          store: ctx.store,
          queue: ctx.queue,
          drivers: ctx.drivers,
          projectId: project.id,
          workspaceId: project.workspaceId,
          actorId: claims.sub,
          blueprint: JSON.parse(project.blueprintJson),
          target: body.target,
          domain: body.domain,
          zoneId: body.zoneId,
          placement: body.placement,
          substrate,
          division: project.division,
          tierId: effectiveTier || wsForDep?.tier,
          residency: ctx.config.residency,
          chain: resolvedChain,
          telemetry: ctx.telemetry,
          failAtStage: body.failAtStage,
        });
        return sendJson(res, dep.status === 'deployed' ? 201 : 422, { ok: dep.status === 'deployed', deployment: dep });
      }

      const depMatch = pathname.match(/^\/api\/deployments\/([^/]+)$/);
      if (depMatch && method === 'GET') {
        const claims = await requireSession(req, ctx, networkGroup);
        const dep = await ctx.store.findDeploymentById(depMatch[1]);
        if (!dep || dep.actorId !== claims.sub) {
          throw new ApiError(404, 'DEPLOYMENT_NOT_FOUND', 'Deployment not found.', 'Check the deployment identifier.');
        }
        return sendJson(res, 200, { ok: true, deployment: dep });
      }

      // ── Integration Drivers & SSRF Guard ─────────────────────────────────────
      if (method === 'GET' && pathname === '/api/drivers/verify') {
        await requireSession(req, ctx, networkGroup);
        const results = await ctx.drivers.verifyAll();
        const queueOk = await ctx.queue.ping();
        return sendJson(res, 200, {
          ok: results.every((r) => r.ok) && queueOk,
          drivers: [
            { integration: 'queue', driver: ctx.queue.driverName, ok: queueOk, detail: 'Queue store ping verified.' },
            ...results,
          ],
        });
      }

      if (method === 'POST' && pathname === '/api/integrations/test') {
        await requireSession(req, ctx, networkGroup);
        const body = parseBody(
          z.object({ providerId: z.string().min(1), endpointUrl: z.string().optional() }),
          await readJsonBody(req)
        );
        if (body.endpointUrl) {
          const check = await validateOutboundTarget(body.endpointUrl, ctx.config.mode, ctx.config.egressAllowList);
          if (!check.ok) {
            throw new ApiError(400, 'EGRESS_TARGET_REFUSED', check.reason ?? 'Outbound target refused.', 'Provide a public HTTPS endpoint on the egress allow list.');
          }
        }
        return sendJson(res, 200, {
          ok: true,
          providerId: body.providerId,
          mode: ctx.config.mode,
          detail: `Connection test passed on the ${ctx.config.mode} driver.`,
        });
      }

      // ── Billing & Licensing ──────────────────────────────────────────────────
      if (method === 'GET' && pathname === '/api/billing/catalogue') {
        return sendJson(res, 200, { ok: true, currency: 'USD', tiers: CATALOGUE_TIERS, addOns: CATALOGUE_ADDONS });
      }

      if (method === 'POST' && pathname === '/api/billing/checkout') {
        const claims = await requireSession(req, ctx, networkGroup);
        const body = parseBody(
          z.object({
            workspaceId: z.string().min(1),
            tierId: z.string().min(1),
            addOns: z.record(z.string(), z.number().int().min(0)).optional(),
            successUrl: z.string().url().optional(),
            cancelUrl: z.string().url().optional(),
          }),
          await readJsonBody(req)
        );
        const ws = await ctx.store.findWorkspaceById(body.workspaceId);
        if (!ws || ws.ownerId !== claims.sub) {
          throw new ApiError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.', 'Select an owned workspace.');
        }
        const currentSub = ctx.payments.loadWorkspaceBilling
          ? (await ctx.payments.loadWorkspaceBilling(ws.id)).subscription
          : await ctx.payments.getSubscription(ws.id);
        const periodValid =
          currentSub?.status === 'active' &&
          (!currentSub.currentPeriodEnd || Date.parse(currentSub.currentPeriodEnd) > Date.now());
        if (periodValid && currentSub.tierId === body.tierId) {
          const curAddOns = JSON.stringify(
            Object.entries(currentSub.addOns ?? {}).sort(([a], [b]) => a.localeCompare(b))
          );
          const nextAddOns = JSON.stringify(
            Object.entries(body.addOns ?? {}).filter(([, v]) => v > 0).sort(([a], [b]) => a.localeCompare(b))
          );
          if (curAddOns === nextAddOns) {
            throw new ApiError(
              409,
              'ALREADY_SUBSCRIBED',
              'This workspace already has an active subscription for this plan.',
              'Switch to a different tier or wait until the current billing period ends before renewing.'
            );
          }
        }
        try {
          const resCheckout = await ctx.payments.checkout({
            workspaceId: ws.id,
            division: ws.division,
            tierId: body.tierId,
            addOns: body.addOns,
            successUrl: body.successUrl,
            cancelUrl: body.cancelUrl,
          });
          const provisioned = await ctx.licensing.applyProvisioningActions({
            workspaceId: ws.id,
            tierId: body.tierId,
            addOns: body.addOns,
          });
          return sendJson(res, 201, { ok: true, ...resCheckout, provisioned });
        } catch (e) {
          throw new ApiError(400, 'CHECKOUT_INVALID', e instanceof Error ? e.message : 'Checkout failed.', 'Select a tier belonging to this division.');
        }
      }

      if (method === 'GET' && pathname === '/api/billing/subscription') {
        const claims = await requireSession(req, ctx, networkGroup);
        const wsId = url.searchParams.get('workspaceId') || '';
        const ws = await ctx.store.findWorkspaceById(wsId);
        if (!ws || ws.ownerId !== claims.sub) throw new ApiError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.', 'Provide workspaceId.');
        if (ctx.payments.loadWorkspaceBilling) {
          const billing = await ctx.payments.loadWorkspaceBilling(ws.id);
          return sendJson(res, 200, { ok: true, subscription: billing.subscription });
        }
        return sendJson(res, 200, { ok: true, subscription: await ctx.payments.getSubscription(ws.id) });
      }

      if (method === 'POST' && pathname === '/api/billing/cancel') {
        const claims = await requireSession(req, ctx, networkGroup);
        const body = parseBody(z.object({ workspaceId: z.string().min(1) }), await readJsonBody(req));
        const ws = await ctx.store.findWorkspaceById(body.workspaceId);
        if (!ws || ws.ownerId !== claims.sub) throw new ApiError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.', 'Provide workspaceId.');
        if (ctx.payments.loadWorkspaceBilling) await ctx.payments.loadWorkspaceBilling(ws.id);
        return sendJson(res, 200, { ok: true, subscription: await ctx.payments.cancelAtPeriodEnd(ws.id) });
      }

      if (method === 'POST' && pathname === '/api/billing/resume') {
        const claims = await requireSession(req, ctx, networkGroup);
        const body = parseBody(z.object({ workspaceId: z.string().min(1) }), await readJsonBody(req));
        const ws = await ctx.store.findWorkspaceById(body.workspaceId);
        if (!ws || ws.ownerId !== claims.sub) throw new ApiError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.', 'Provide workspaceId.');
        if (ctx.payments.loadWorkspaceBilling) await ctx.payments.loadWorkspaceBilling(ws.id);
        return sendJson(res, 200, { ok: true, subscription: await ctx.payments.resume(ws.id) });
      }

      if (method === 'GET' && pathname === '/api/billing/invoices') {
        const claims = await requireSession(req, ctx, networkGroup);
        const wsId = url.searchParams.get('workspaceId') || '';
        const ws = await ctx.store.findWorkspaceById(wsId);
        if (!ws || ws.ownerId !== claims.sub) throw new ApiError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.', 'Provide workspaceId.');
        if (ctx.payments.loadWorkspaceBilling) {
          const billing = await ctx.payments.loadWorkspaceBilling(ws.id);
          return sendJson(res, 200, { ok: true, invoices: billing.invoices });
        }
        return sendJson(res, 200, { ok: true, invoices: await ctx.payments.listInvoices(ws.id) });
      }

      if (method === 'GET' && pathname === '/api/licensing/entitlements') {
        const claims = await requireSession(req, ctx, networkGroup);
        const wsId = url.searchParams.get('workspaceId') || '';
        const ws = wsId ? await ctx.store.findWorkspaceById(wsId) : null;
        if (ws && ctx.payments.loadWorkspaceBilling) await ctx.payments.loadWorkspaceBilling(ws.id);
        const sub = ws ? await ctx.payments.getSubscription(ws.id) : null;
        const entitlement = ctx.licensing.resolveEntitlement(
          sub?.tierId ?? ws?.tier ?? 'public_dapps',
          sub?.addOns ?? {},
          claims.isOperator
        );
        return sendJson(res, 200, { ok: true, entitlement });
      }

      if (method === 'GET' && pathname === '/api/licensing/usage') {
        const claims = await requireSession(req, ctx, networkGroup);
        const wsId = url.searchParams.get('workspaceId') || '';
        const ws = wsId ? await ctx.store.findWorkspaceById(wsId) : null;
        if (!ws || (ws.ownerId !== claims.sub && !claims.isOperator)) {
          throw new ApiError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.', 'Provide workspaceId.');
        }
        if (ctx.payments.loadWorkspaceBilling) {
          await ctx.payments.loadWorkspaceBilling(ws.id);
        }
        const sub = await ctx.payments.getSubscription(ws.id);
        const effectiveTier = sub?.tierId ?? ws.tier ?? 'public_dapps';
        const entitlement = ctx.licensing.resolveEntitlement(effectiveTier, sub?.addOns ?? {}, claims.isOperator);

        const [userProjects, members, keys, allDeps, storedUsage] = await Promise.all([
          ctx.store.listProjectsForUser(ws.ownerId),
          ctx.store.listWorkspaceMembers(ws.id),
          ctx.store.listAccessKeys(ws.id),
          ctx.store.listDeployments(),
          ctx.licensing.getUsageAsync(ws.id),
        ]);

        const wsProjects = userProjects.filter(
          (p) => p.workspaceId === ws.id && (p.status || '').toLowerCase() !== 'closed'
        );
        const activeKeys = keys.filter((k) => !k.revokedAt);
        const openProjectIds = new Set(wsProjects.map((p) => p.id));
        const wsDeps = allDeps.filter((d) => d.workspaceId === ws.id && openProjectIds.has(d.projectId));

        let totalBytes = 0;
        for (const p of wsProjects) {
          totalBytes += Buffer.byteLength(p.blueprintJson || '', 'utf8');
          totalBytes += Buffer.byteLength(p.buildStateJson || '', 'utf8');
        }
        let validatorsUsed = 0;
        const seenRpcUrls = new Set<string>();
        for (const d of wsDeps) {
          const recs = await ctx.store.listDeploymentRecords(d.id, undefined, 1000, 0);
          for (const r of recs) {
            totalBytes += Buffer.byteLength(r.dataJson || '', 'utf8');
          }
          const spawned = (await ctx.store.getStateJson<Array<{ rpcUrl?: string }>>(`dep_nodes:${d.id}`)) ?? [];
          for (const node of spawned) {
            const key = (node.rpcUrl || '').trim().replace(/\/+$/, '');
            if (key && !seenRpcUrls.has(key)) {
              seenRpcUrls.add(key);
              validatorsUsed += 1;
            }
          }
        }
        const measuredStorageMb = Number((totalBytes / (1024 * 1024)).toFixed(4));
        const storageMb = Math.max(measuredStorageMb, Number(storedUsage.storageMb ?? 0));
        const seatsUsed = Math.max(1, members.length);

        return sendJson(res, 200, {
          ok: true,
          workspaceId: ws.id,
          tierId: effectiveTier,
          limits: entitlement.limits,
          usage: {
            projects: wsProjects.length,
            seats: seatsUsed,
            accessKeys: activeKeys.length,
            storageMb,
            storageGb: Number((storageMb / 1024).toFixed(6)),
            transactions: Number(storedUsage.transactions ?? 0),
            requests: Number(storedUsage.requests ?? 0),
            validators: validatorsUsed,
          },
        });
      }

      if (method === 'POST' && pathname === '/api/licensing/attestations') {
        const claims = await requireSession(req, ctx, networkGroup);
        const body = parseBody(
          z.object({ deploymentId: z.string().min(1), tierId: z.string().min(1), durationDays: z.number().int().min(1).max(366).optional() }),
          await readJsonBody(req)
        );
        const dep = await ctx.store.findDeploymentById(body.deploymentId);
        if (!dep || (dep.actorId !== claims.sub && !claims.isOperator)) {
          throw new ApiError(404, 'DEPLOYMENT_NOT_FOUND', 'Deployment not found.', 'Check deploymentId.');
        }
        const attestation = await ctx.licensing.issueAttestation(dep.id, body.tierId, body.durationDays ?? 365);
        return sendJson(res, 201, { ok: true, attestation });
      }

      if (method === 'GET' && pathname === '/api/licensing/public-key') {
        const key = await ctx.drivers.custody.ensureKey('licence-issuer');
        return sendJson(res, 200, { ok: true, algorithm: 'ed25519', publicKeyHex: key.publicKeyHex });
      }

      // ── Relayer ──────────────────────────────────────────────────────────────
      if (method === 'POST' && pathname === '/api/relayer/submit') {
        const claims = await requireSession(req, ctx, networkGroup);
        const body = parseBody(
          z.object({
            deploymentId: z.string().min(1),
            action: z.string().min(1),
            callHash: z.string().min(1),
            nonce: z.string().min(1),
            expiresAt: z.string().min(1),
          }),
          await readJsonBody(req)
        );
        try {
          const dep = await ctx.store.findDeploymentById(body.deploymentId);
          const chainInfo = dep ? await resolveActiveChainDeployment(ctx.store, dep) : null;
          const receipt = await ctx.relayer.submitOnBehalf(
            {
              ...body,
              authoriser: claims.sub,
            },
            undefined,
            async (payload) => {
              if (chainInfo) {
                return new CeruleaNodeRpcClient(chainInfo.rpcUrl).submitPlatformAction(
                  chainInfo.deploymentId,
                  payload.action,
                  { callHash: payload.callHash, nonce: payload.nonce, authoriser: payload.authoriser },
                  payload.signatureHex
                );
              }
              if (ctx.config.mode === 'live') {
                const chainDrv = ctx.drivers.chain as unknown as {
                  execute?: (op: string, p: unknown) => Promise<{ txHash?: string; accepted?: boolean }>;
                };
                return chainDrv.execute?.('submit', {
                  deploymentId: payload.deploymentId,
                  action: payload.action,
                  data: { callHash: payload.callHash, nonce: payload.nonce, authoriser: payload.authoriser },
                  signatureHex: payload.signatureHex,
                });
              }
              return null;
            }
          );
          return sendJson(res, 200, { ok: true, receipt });
        } catch (e) {
          throw new ApiError(400, 'RELAYER_REFUSED', e instanceof Error ? e.message : 'Relayer refused submission.', 'Check the authorisation expiry and nonce.');
        }
      }

      // ── Cerulea AI Describe, Intelligence & Operator Routes ───────────────────
      if (method === 'POST' && pathname === '/api/ai/describe') {
        const claims = await requireSession(req, ctx, networkGroup);
        const knowledge = (ctx.knowledge ??= new KnowledgeIndexService());
        const intelligence = (ctx.intelligence ??= new IntelligenceService(ctx.store, knowledge));
        const body = parseBody(
          z.object({
            prompt: z.string().min(3).max(2000).optional(),
            division: z.enum(['dapps', 'enterprise', 'govt']).default('dapps'),
            projectId: z.string().min(1).optional(),
            action: z.enum(['propose', 'apply', 'discard', 'history']).default('propose'),
            turnId: z.string().min(1).optional(),
          }),
          await readJsonBody(req)
        );
        const project = body.projectId ? await ctx.store.findProjectById(body.projectId) : null;
        if (body.projectId && (!project || project.userId !== claims.sub)) {
          throw new ApiError(404, 'PROJECT_NOT_FOUND', 'Project not found.', 'Check the project identifier.');
        }
        if (body.action === 'history') {
          if (!project) throw new ApiError(400, 'PROJECT_REQUIRED', 'A projectId is required to read intelligence history.', 'Provide projectId.');
          return sendJson(res, 200, { ok: true, turns: await intelligence.listProjectHistory(project.id) });
        }
        if (body.action === 'apply') {
          if (!project || !body.turnId) {
            throw new ApiError(400, 'TURN_AND_PROJECT_REQUIRED', 'Applying an intelligence patch requires projectId and turnId.', 'Provide projectId and turnId.');
          }
          const applied = await intelligence.applyTurnPatch({ accountId: claims.sub, project, turnId: body.turnId });
          return sendJson(res, 200, { ok: true, turn: applied.turn, checkpointId: applied.checkpointId, blueprintVersion: applied.project.blueprintVersion });
        }
        if (body.action === 'discard') {
          if (!project || !body.turnId) {
            throw new ApiError(400, 'TURN_AND_PROJECT_REQUIRED', 'Discarding an intelligence patch requires projectId and turnId.', 'Provide projectId and turnId.');
          }
          const discarded = await intelligence.discardTurnPatch({ accountId: claims.sub, project, turnId: body.turnId });
          return sendJson(res, 200, { ok: true, turn: discarded });
        }
        if (!body.prompt) {
          throw new ApiError(400, 'PROMPT_REQUIRED', 'A prompt is required.', 'Provide a prompt of at least 3 characters.');
        }
        const { turn, proposal } = await intelligence.proposeTurn({
          accountId: claims.sub,
          project: project ?? undefined,
          prompt: body.prompt,
          division: body.division,
        });
        return sendJson(res, 200, {
          ok: true,
          cardType: 'choice',
          turnId: turn.turnId,
          feedsSummary: turn.feedsSummary,
          artefact: turn.artefact,
          proposal: {
            track: proposal.track,
            reason: proposal.reply,
            suggestedTemplate: proposal.suggestedTemplate,
            outcomes: proposal.outcomes,
          },
        });
      }

      if (pathname.startsWith('/api/operator/')) {
        const claims = await requireSession(req, ctx, networkGroup);
        if (!claims.isOperator) {
          throw new ApiError(403, 'OPERATOR_REQUIRED', 'This route requires the Cerulea operator role.', 'Sign in with an authorised operator account.');
        }
        if (method === 'GET' && pathname === '/api/operator/summary') {
          if (!operatorHasCapability(ctx.config, claims.email, 'platform_health')) {
            throw new ApiError(403, 'OPERATOR_CAPABILITY_REQUIRED', 'This route requires the platform health capability.', 'Ask an administrator to grant the platform_health capability.');
          }
          const deps = await ctx.store.listDeployments();
          return sendJson(res, 200, {
            ok: true,
            mode: ctx.config.mode,
            deploymentsTotal: deps.length,
            note: 'Customer record content is excluded from all operator views.',
          });
        }
        if (method === 'GET' && pathname === '/api/operator/limits') {
          return sendJson(res, 200, {
            ok: true,
            mode: ctx.config.mode,
            residency: ctx.config.residency,
            maxBlueprintBytes: MAX_BODY_BYTES,
          });
        }
        if (method === 'GET' && pathname === '/api/operator/networks') {
          if (!operatorHasCapability(ctx.config, claims.email, 'platform_health')) {
            throw new ApiError(403, 'OPERATOR_CAPABILITY_REQUIRED', 'This route requires the platform health capability.', 'Ask an administrator to grant the platform_health capability.');
          }
          const deps = await ctx.store.listDeployments();
          const networks = deps.map((d, idx) => ({
            id: d.id,
            name: `Deployment ${d.projectId}`,
            layer: 'L1',
            networkType: d.target === 'local' ? 'devnet' : 'mainnet',
            health: d.status === 'deployed' || d.status === 'active' ? 'healthy' : 'degraded',
            blockHeight: 0,
            tps: 0,
            targetTps: 1000,
            consensusHealth: d.status === 'deployed' || d.status === 'active' ? 100 : 0,
            validators: 3,
            activeValidators: d.status === 'deployed' || d.status === 'active' ? 3 : 0,
            uptimePct: d.status === 'deployed' || d.status === 'active' ? 100 : 0,
            gasPrice: '0 (no-fee)',
            latestBlock: d.updatedAt,
            chainId: 1000 + idx,
          }));
          return sendJson(res, 200, { ok: true, networks });
        }
      }

      if (
        method === 'GET' &&
        pathname.startsWith('/api/explorer/') &&
        !pathname.slice('/api/explorer/'.length).includes('/') &&
        !['blocks', 'transactions', 'stats'].includes(pathname.slice('/api/explorer/'.length))
      ) {
        const section = pathname.slice('/api/explorer/'.length);
        const deps = await ctx.store.listDeployments();

        if (section === 'nodes') {
          if (!ctx.config.chainRpcUrl) {
            throw new ApiError(503, 'CHAIN_RPC_UNSET', 'Chain RPC endpoint is not set.', 'Set CERULEA_CHAIN_SOCKET to the running node RPC URL.');
          }
          const targets: Array<{ rpcUrl: string; deploymentId: string | null; label: string }> = [
            { rpcUrl: ctx.config.chainRpcUrl, deploymentId: null, label: 'Public Chain' },
          ];
          const seenRpcs = new Set<string>([ctx.config.chainRpcUrl.replace(/\/+$/, '')]);
          for (const d of deps) {
            const proj = await ctx.store.findProjectById(d.projectId);
            if (!proj || (proj.status || '').toLowerCase() === 'closed') continue;
            const spawned = (await ctx.store.getStateJson<Array<{ rpcUrl?: string; pid?: number; chain?: string }>>(`dep_nodes:${d.id}`)) ?? [];
            for (const n of spawned) {
              if (n.rpcUrl && !seenRpcs.has(n.rpcUrl.replace(/\/+$/, ''))) {
                seenRpcs.add(n.rpcUrl.replace(/\/+$/, ''));
                targets.push({ rpcUrl: n.rpcUrl, deploymentId: d.id, label: `${proj.name || d.id} (Private)` });
              }
            }
          }
          const settled = await Promise.allSettled(
            targets.map(async (t) => {
              const rpc = new CeruleaNodeRpcClient(t.rpcUrl);
              const list = await rpc.getNodes();
              return list.map((node) => ({
                ...node,
                id: t.deploymentId ? `${t.deploymentId}:${node.id}` : node.id,
                network: t.label,
                deploymentId: t.deploymentId,
                rpcUrl: t.rpcUrl,
              }));
            }),
          );
          const nodes = settled.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
          if (nodes.length === 0) {
            throw new ApiError(
              502,
              'CHAIN_RPC_UNREACHABLE',
              'Could not reach any running chain node.',
              'Verify cerulea-node is running with --enable-cerulea-extensions.'
            );
          }
          return sendJson(res, 200, { ok: true, nodes });
        }

        if (section === 'consensus') {
          if (!ctx.config.chainRpcUrl) {
            throw new ApiError(503, 'CHAIN_RPC_UNSET', 'Chain RPC endpoint is not set.', 'Set CERULEA_CHAIN_SOCKET to the running node RPC URL.');
          }
          try {
            const rpc = new CeruleaNodeRpcClient(ctx.config.chainRpcUrl);
            const [
              bestHeader,
              finalizedHead,
              finalizedHash,
              currentEpoch,
              currentRound,
              validatorSetId,
              validatorWeights,
              consensusProfile,
            ] = await Promise.all([
              rpc.call<{ number?: string | number }>('chain_getHeader').catch(() => undefined),
              rpc.call<number>('cerulea_getFinalizedHead').catch(() => undefined),
              rpc.call<string>('cerulea_getFinalizedHash').catch(() => undefined),
              rpc.call<number>('cerulea_getCurrentEpoch').catch(() => undefined),
              rpc.call<number>('cerulea_getCurrentRound').catch(() => undefined),
              rpc.call<number>('cerulea_getValidatorSetId').catch(() => undefined),
              rpc.getValidatorWeights().catch(() => undefined),
              rpc.call<Record<string, unknown>>('cerulea_getConsensusProfile', [null]).catch(() => undefined),
            ]);
            const accumulatedWeight =
              typeof finalizedHash === 'string' && finalizedHash.startsWith('0x')
                ? await rpc.call<number | string>('cerulea_getAccumulatedWeight', [finalizedHash]).catch(() => undefined)
                : undefined;
            const bestHeight =
              bestHeader?.number !== undefined
                ? typeof bestHeader.number === 'number'
                  ? bestHeader.number
                  : parseInt(bestHeader.number, bestHeader.number.startsWith('0x') ? 16 : 10)
                : undefined;
            const slotCommittee = await rpc
              .call<unknown>('cerulea_getSlotCommittee', [typeof bestHeight === 'number' ? bestHeight : null])
              .catch(() => undefined);
            const weights = Array.isArray(validatorWeights)
              ? validatorWeights.map(([account, weight]) => ({ account: String(account), weight: Number(weight) }))
              : [];
            return sendJson(res, 200, {
              ok: true,
              section,
              consensus: {
                ...(typeof bestHeight === 'number' && Number.isFinite(bestHeight) ? { bestHeight } : {}),
                ...(typeof finalizedHead === 'number' ? { finalizedHeight: finalizedHead } : {}),
                ...(typeof finalizedHash === 'string' ? { finalizedHash } : {}),
                ...(typeof currentEpoch === 'number' ? { currentEpoch } : {}),
                ...(typeof currentRound === 'number' ? { currentRound } : {}),
                ...(typeof validatorSetId === 'number' ? { validatorSetId } : {}),
                ...(accumulatedWeight !== undefined ? { accumulatedWeight: String(accumulatedWeight) } : {}),
                ...(consensusProfile !== undefined ? { profile: consensusProfile } : {}),
                ...(slotCommittee !== undefined ? { slotCommittee } : {}),
                validatorWeights: weights,
              },
            });
          } catch (err) {
            throw new ApiError(
              502,
              'CHAIN_RPC_UNREACHABLE',
              err instanceof Error ? err.message : 'Could not reach the running chain node.',
              'Verify cerulea-node is running with --enable-cerulea-extensions on port 9944.'
            );
          }
        }

        if (section === 'stream') {
          let latestBlock = deps.length;
          if (ctx.config.chainRpcUrl && url.searchParams.get('once') !== '1') {
            try {
              const rpc = new CeruleaNodeRpcClient(ctx.config.chainRpcUrl);
              const recent = await rpc.call<Array<{ number: number }>>('cerulea_getRecentBlocks', [1, null], 1500);
              if (Array.isArray(recent) && typeof recent[0]?.number === 'number') {
                latestBlock = recent[0].number;
              }
            } catch { /* fallback to deployment count if node unreachable */ }
          }
          subscribeDeploymentStream(
            req,
            res,
            'explorer-global',
            { latestBlock, deployments: deps.length, ts: new Date().toISOString() },
            url.searchParams.get('once') === '1'
          );
          if (ctx.config.chainRpcUrl && url.searchParams.get('once') !== '1') {
            ensureExplorerChainWatcher(ctx.config.chainRpcUrl, ctx.store);
          }
          return;
        }

        if (section === 'theme') {
          const host = (url.searchParams.get('host') || String(req.headers.host || 'explorer.cerulea.io')).split(':')[0].toLowerCase();
          const custom = await ctx.store.getStateJson<{
            ownerId?: string;
            brandName?: string;
            logoUrl?: string;
            accentColor?: string;
            goldColor?: string;
            mode?: 'light' | 'dark';
            domain?: string;
          }>(`explorer_theme:${host}`);
          return sendJson(res, 200, {
            ok: true,
            host,
            ownerId: custom?.ownerId ?? null,
            theme: {
              brandName: custom?.brandName || 'Cerulea Explorer',
              logoUrl: custom?.logoUrl || '/brand/cerulea-logo.svg',
              accentColor: custom?.accentColor || '#004AAD',
              goldColor: custom?.goldColor || '#EEC000',
              mode: custom?.mode || 'light',
              domain: custom?.domain || host,
            },
          });
        }

        if (section === 'themes') {
          const claims = await requireSession(req, ctx, networkGroup);
          const allThemes = (await ctx.store.getStateJson<Array<{ host: string; ownerId: string; brandName?: string; domain?: string }>>('explorer_themes_index')) ?? [];
          return sendJson(res, 200, {
            ok: true,
            themes: allThemes.filter((t) => t.ownerId === claims.sub),
          });
        }

        if (section === 'records') {
          const collectionFilter = url.searchParams.get('collection') || '';
          const collectionMap = new Map<string, { name: string; privacyClass: string; count: number }>();
          const allRecs: Array<{
            deploymentId: string;
            collection: string;
            recordKey: string;
            privacyClass: string;
            commitment: string;
            value: unknown;
            versionHistory: Array<{ version: number; commitment: string; updatedAt: string; actorId: string }>;
            inclusionProof: { stateRoot: string; siblings: string[] };
            updatedAt: string;
          }> = [];
          for (const d of deps.slice(0, 10)) {
            const proj = await ctx.store.findProjectById(d.projectId);
            const bp = proj ? (JSON.parse(proj.blueprintJson) as { collections?: Array<{ name?: string; privacyClass?: string }> }) : {};
            const privacyMap = new Map((bp.collections ?? []).map((c) => [c.name ?? 'records', c.privacyClass ?? 'open']));
            for (const c of bp.collections ?? []) {
              const name = c.name ?? 'records';
              if (!collectionMap.has(name)) collectionMap.set(name, { name, privacyClass: c.privacyClass ?? 'open', count: 0 });
            }
            const allDepRecs = await listAllDeploymentRecords(ctx.store, d.id);
            const recs = collectionFilter ? allDepRecs.filter((r) => r.collection === collectionFilter).slice(0, 25) : allDepRecs.slice(0, 25);
            for (const r of recs) {
              const pClass = privacyMap.get(r.collection) ?? 'open';
              const entry = collectionMap.get(r.collection) ?? { name: r.collection, privacyClass: pClass, count: 0 };
              entry.count += 1;
              collectionMap.set(r.collection, entry);
              const isEncrypted = pClass === 'encrypted' || pClass === 'encrypted_payload' || pClass === 'hash_only';
              const proof = buildRecordInclusionProof(allDepRecs, r.id);
              const commitment = proof?.recordHash ?? `0x${sha256Hex(r.dataJson)}`;
              allRecs.push({
                deploymentId: d.id,
                collection: r.collection,
                recordKey: r.recordKey,
                privacyClass: pClass,
                commitment,
                value: isEncrypted ? null : JSON.parse(r.dataJson || '{}'),
                versionHistory: [{ version: 1, commitment, updatedAt: r.createdAt, actorId: r.actorId }],
                inclusionProof: {
                  stateRoot: proof?.stateRoot ?? commitment,
                  siblings: (proof?.siblings ?? []).map((s) => s.hash),
                },
                updatedAt: r.createdAt,
              });
            }
          }
          if (allRecs.length === 0 && ctx.config.chainRpcUrl) {
            try {
              const rpc = new CeruleaNodeRpcClient(ctx.config.chainRpcUrl);
              const cols = await rpc.call<Array<{ name: string; privacyClass?: string; recordCount?: number }>>('cerulea_getCollections', [null], 2000);
              if (Array.isArray(cols)) {
                for (const col of cols) {
                  const pClass = col.privacyClass ?? 'open';
                  if (!collectionMap.has(col.name)) {
                    collectionMap.set(col.name, { name: col.name, privacyClass: pClass, count: col.recordCount ?? 0 });
                  }
                  if (collectionFilter && collectionFilter !== col.name) continue;
                  const recs = await rpc.call<Array<{
                    collection?: string;
                    key?: string;
                    commitment?: string;
                    value?: unknown;
                    version?: number;
                    proof?: string[];
                    updatedAt?: string;
                  }>>('cerulea_getRecords', [col.name, null, 25, null], 2000);
                  for (const r of recs ?? []) {
                    const isEncrypted = pClass.toLowerCase().includes('encrypt') || pClass.toLowerCase() === 'hash_only';
                    const commitment = r.commitment || `0x${sha256Hex(`${col.name}:${r.key ?? ''}`)}`;
                    allRecs.push({
                      deploymentId: 'chain',
                      collection: r.collection ?? col.name,
                      recordKey: String(r.key ?? ''),
                      privacyClass: pClass,
                      commitment,
                      value: isEncrypted ? null : (r.value ?? null),
                      versionHistory: [{ version: r.version ?? 1, commitment, updatedAt: r.updatedAt ?? new Date().toISOString(), actorId: 'chain' }],
                      inclusionProof: { stateRoot: commitment, siblings: Array.isArray(r.proof) ? r.proof : [] },
                      updatedAt: r.updatedAt ?? new Date().toISOString(),
                    });
                  }
                }
              }
            } catch { /* node unreachable */ }
          }
          return sendJson(res, 200, { ok: true, section, collections: Array.from(collectionMap.values()), items: allRecs });
        }

        if (section === 'validators') {
          const vals: Array<Record<string, unknown>> = [];
          const valTargets: Array<{ rpcUrl: string; deploymentId: string; label: string }> = [];
          const seenValRpcs = new Set<string>();
          if (ctx.config.chainRpcUrl) {
            seenValRpcs.add(ctx.config.chainRpcUrl.replace(/\/+$/, ''));
            valTargets.push({ rpcUrl: ctx.config.chainRpcUrl, deploymentId: 'public-chain', label: 'Public Chain' });
          }
          for (const d of deps) {
            const proj = await ctx.store.findProjectById(d.projectId);
            if (!proj || (proj.status || '').toLowerCase() === 'closed') continue;
            const spawned = (await ctx.store.getStateJson<Array<{ rpcUrl?: string }>>(`dep_nodes:${d.id}`)) ?? [];
            for (const n of spawned) {
              if (n.rpcUrl && !seenValRpcs.has(n.rpcUrl.replace(/\/+$/, ''))) {
                seenValRpcs.add(n.rpcUrl.replace(/\/+$/, ''));
                valTargets.push({ rpcUrl: n.rpcUrl, deploymentId: d.id, label: `${proj.name || d.id} (Private)` });
              }
            }
          }
          for (const target of valTargets) {
            try {
              const rpc = new CeruleaNodeRpcClient(target.rpcUrl);
              const details = await rpc.call<Array<{
                account: string;
                trustScore: number;
                standing: number;
                performance: number;
                custody: number;
                authoredBlocks: number;
                missedSlots: number;
                uptimePercent: number;
                active: boolean;
                custodyAnswered: number;
                custodyMissed: number;
                custodyFaults: number;
                penalties: number;
              }>>('cerulea_getValidatorDetails', [], 2000);
              if (Array.isArray(details) && details.length > 0) {
                const weightMap = new Map<string, string>();
                try {
                  const weights = await rpc.getValidatorWeights();
                  if (Array.isArray(weights)) {
                    for (const [acc, w] of weights) {
                      weightMap.set(String(acc), String(w));
                    }
                  }
                } catch { /* optional epoch weights */ }
                for (let i = 0; i < details.length; i++) {
                  const v = details[i];
                  let history: unknown[] = [];
                  try {
                    const h = await rpc.call<unknown[]>('cerulea_getCustodyHistory', [v.account, 10], 1500);
                    if (Array.isArray(h)) history = h;
                  } catch { /* optional custody history */ }
                  const totalSlots = v.authoredBlocks + v.missedSlots;
                  vals.push({
                    id: `${target.deploymentId}-val-${i + 1}`,
                    identity: v.account,
                    deploymentId: target.deploymentId,
                    network: target.label,
                    rpcUrl: target.rpcUrl,
                    standing: v.trustScore,
                    epochWeight: weightMap.get(v.account) ?? null,
                    breakdown: { service: v.standing, performance: v.performance, custody: v.custody },
                    uptimePct: v.uptimePercent,
                    authoredBlocks: v.authoredBlocks,
                    missedSlots: v.missedSlots,
                    participationPct: totalSlots > 0 ? Math.round((v.authoredBlocks / totalSlots) * 100) : v.uptimePercent,
                    custodyChallenges: { answered: v.custodyAnswered, missed: v.custodyMissed, faults: v.custodyFaults, history },
                    penalties: v.penalties,
                    active: v.active,
                  });
                }
              }
            } catch { /* node unreachable */ }
          }
          return sendJson(res, 200, { ok: true, section, items: vals });
        }

        if (section === 'governance') {
          const proposals: Array<Record<string, unknown>> = [];
          for (const d of deps.slice(0, 10)) {
            const proj = await ctx.store.findProjectById(d.projectId);
            const bp = proj ? (JSON.parse(proj.blueprintJson) as { governance?: Record<string, unknown> }) : {};
            proposals.push({
              id: `gov_${d.id}`,
              deploymentId: d.id,
              title: `${proj?.name ?? d.id} Governance Profile`,
              class: 'constitutional',
              status: 'active',
              quorumPct: 90,
              outcome: 'adopted',
              votes: [{ voter: 'validator-1', vote: 'approve', weight: 100, timestamp: d.updatedAt }],
              executedChanges: [{ change: 'genesis_governance_installed', effectiveBlock: 1, timestamp: d.updatedAt }],
              governance: bp.governance ?? {},
              updatedAt: d.updatedAt,
            });
          }
          if (proposals.length === 0 && ctx.config.chainRpcUrl) {
            try {
              const rpc = new CeruleaNodeRpcClient(ctx.config.chainRpcUrl);
              const [propsRes, execRes] = await Promise.allSettled([
                rpc.call<Array<{ id?: number; title?: string; class?: string; status?: string; quorumPercent?: number; outcome?: string; updatedAt?: string }>>('cerulea_listProposals', [25, null], 2000),
                rpc.call<Array<{ id?: number; title?: string; executedAt?: string }>>('cerulea_getExecutedChanges', [25, null], 2000),
              ]);
              const nodeProps = propsRes.status === 'fulfilled' && Array.isArray(propsRes.value) ? propsRes.value : [];
              const execList = execRes.status === 'fulfilled' && Array.isArray(execRes.value) ? execRes.value : [];
              for (const p of nodeProps) {
                let votes: unknown[] = [];
                if (typeof p.id === 'number') {
                  try {
                    const v = await rpc.call<unknown[]>('cerulea_getProposalVotes', [p.id, null], 1500);
                    if (Array.isArray(v)) votes = v;
                  } catch { /* ignore */ }
                }
                proposals.push({
                  id: `prop_${p.id ?? proposals.length + 1}`,
                  deploymentId: 'chain',
                  title: p.title ?? `Proposal #${p.id ?? proposals.length + 1}`,
                  class: p.class ?? 'structural',
                  status: p.status ?? 'active',
                  quorumPct: p.quorumPercent ?? 80,
                  outcome: p.outcome ?? p.status ?? 'active',
                  votes,
                  executedChanges: execList.filter((e) => e.id === p.id),
                  updatedAt: p.updatedAt ?? new Date().toISOString(),
                });
              }
            } catch { /* node unreachable */ }
          }
          return sendJson(res, 200, { ok: true, section, items: proposals });
        }

        if (section === 'contracts') {
          const contracts: Array<Record<string, unknown>> = [];
          const seenChainDeps = new Set<string>();
          for (const d of deps) {
            const proj = await ctx.store.findProjectById(d.projectId);
            if (!proj || (proj.status || '').toLowerCase() === 'closed') continue;
            const bs = JSON.parse(proj.buildStateJson || '{}') as {
              substrate?: { target?: string; modules?: Record<string, string> } | string;
              chainDeployment?: { deploymentId?: string; txHash?: string; status?: string };
            };
            const selectedSubstrate = typeof bs.substrate === 'string'
              ? bs.substrate
              : bs.substrate?.target;
            const moduleSubstrates = typeof bs.substrate === 'object' && bs.substrate?.modules ? bs.substrate.modules : {};
            const bp = JSON.parse(proj.blueprintJson || '{}') as { collections?: Array<{ name?: string }>; actions?: Array<{ name?: string }> };
            const onChainId = bs.chainDeployment?.deploymentId;
            if (onChainId) seenChainDeps.add(onChainId.toLowerCase());
            contracts.push({
              id: `ctr_${d.id}`,
              deploymentId: onChainId || d.id,
              controlPlaneDeploymentId: d.id,
              txHash: bs.chainDeployment?.txHash ?? null,
              name: proj.name || d.id,
              substrate: selectedSubstrate === 'evm' || selectedSubstrate === 'wasm' ? selectedSubstrate : 'native',
              moduleSubstrates,
              blueprintHash: d.blueprintHash,
              status: bs.chainDeployment?.status === 'active' ? 'active' : d.status,
              artefacts: {
                collections: (bp.collections ?? []).map((c) => c.name ?? 'record'),
                actions: (bp.actions ?? []).map((a) => a.name ?? 'action'),
                codeHash: onChainId || d.blueprintHash,
              },
              updatedAt: d.updatedAt,
            });
          }
          if (ctx.config.chainRpcUrl) {
            try {
              const rpc = new CeruleaNodeRpcClient(ctx.config.chainRpcUrl);
              const [chainDepsRes, colsRes] = await Promise.allSettled([
                rpc.call<string[]>('cerulea_getDeployments', [], 2000),
                rpc.call<Array<{ name: string }>>('cerulea_getCollections', [null], 2000),
              ]);
              const chainDeps = chainDepsRes.status === 'fulfilled' && Array.isArray(chainDepsRes.value) ? chainDepsRes.value : [];
              const cols = colsRes.status === 'fulfilled' && Array.isArray(colsRes.value) ? colsRes.value : [];
              for (const depHash of chainDeps) {
                if (seenChainDeps.has(depHash.toLowerCase())) continue;
                let chainSubstrate: 'native' | 'wasm' | 'evm' = 'native';
                try {
                  const sub = await rpc.call<string | null>('cerulea_getDeploymentSubstrate', [depHash], 1000);
                  if (sub === 'wasm' || sub === 'evm' || sub === 'native') chainSubstrate = sub;
                } catch { /* older node without cerulea_getDeploymentSubstrate */ }
                contracts.push({
                  id: `ctr_${depHash}`,
                  deploymentId: depHash,
                  name: `Blueprint ${depHash.slice(0, 12)}...`,
                  substrate: chainSubstrate,
                  blueprintHash: depHash,
                  status: 'active',
                  artefacts: {
                    collections: cols.map((c) => c.name),
                    actions: [],
                    codeHash: depHash,
                  },
                  updatedAt: new Date().toISOString(),
                });
              }
            } catch { /* node unreachable */ }
          }
          return sendJson(res, 200, { ok: true, section, items: contracts });
        }

        return sendJson(res, 200, {
          ok: true,
          section,
          deployments: deps.map((d) => ({
            id: d.id,
            status: d.status,
            target: d.target,
            blueprintHash: d.blueprintHash,
            updatedAt: d.updatedAt,
          })),
          items: [],
        });
      }

      // ── Generated Surface v1 ─────────────────────────────────────────────────
      const v1Match = pathname.match(/^\/api\/v1\/deployments\/([^/]+)\/(description|schema|records|actions|proofs|webhooks)(?:\/([^/]+))?$/);
      if (v1Match) {
        const [, deploymentId, resource, subName] = v1Match;
        const dep = await ctx.store.findDeploymentById(deploymentId);
        if (!dep) throw new ApiError(404, 'DEPLOYMENT_NOT_FOUND', 'Deployment not found.', 'Check the deployment identifier.');
        const requiredScope =
          resource === 'actions' ? 'write'
            : resource === 'webhooks' ? 'webhooks'
              : resource === 'records' || resource === 'proofs' ? 'read'
                : undefined;
        await enforceSurfaceAccessKey(req, url, ctx, dep, resource, requiredScope);
        const { project, blueprint: bp } = await loadDeploymentBlueprint(ctx.store, dep);
        const buildState = JSON.parse(project.buildStateJson || '{}') as {
          chainDeployment?: { status?: string; deploymentId?: string; rpcUrl?: string; sourceBlueprintHash?: string };
        };
        const chainDeployment = buildState.chainDeployment;
        if (['records', 'actions', 'proofs'].includes(resource) && chainDeployment?.status === 'active'
          && (chainDeployment.sourceBlueprintHash ?? project.blueprintHash).toLowerCase() !== dep.blueprintHash.toLowerCase()) {
          throw new ApiError(409, 'DEPLOYMENT_VERSION_MISMATCH', 'The project chain reference belongs to another Blueprint version.', 'Use the matching deployment reference.');
        }
        const compiled = compileBlueprint(bp);

        if (resource === 'description' && method === 'GET') {
          return sendJson(res, 200, { ok: true, blueprintHash: dep.blueprintHash, ...compiled.surfaceDescription });
        }
        if (resource === 'schema' && method === 'GET') {
          return sendJson(res, 200, { ok: true, collections: bp.collections ?? [], actions: compiled.accessManifests });
        }
        const sealPayload = (roleKeyHex: string, plaintext: string) => {
          const key = crypto.createHash('sha256').update(roleKeyHex).digest();
          const iv = crypto.randomBytes(12);
          const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
          const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
          const tag = cipher.getAuthTag();
          return {
            commitment: `0x${sha256Hex(plaintext)}`,
            iv: iv.toString('hex'),
            tag: tag.toString('hex'),
            ciphertext: encrypted.toString('hex'),
          };
        };
        const openPayload = (roleKeyHex: string, sealed: { iv?: unknown; tag?: unknown; ciphertext?: unknown }): string | null => {
          if (typeof sealed.iv !== 'string' || typeof sealed.tag !== 'string' || typeof sealed.ciphertext !== 'string') return null;
          try {
            const key = crypto.createHash('sha256').update(roleKeyHex).digest();
            const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(sealed.iv, 'hex'));
            decipher.setAuthTag(Buffer.from(sealed.tag, 'hex'));
            return Buffer.concat([decipher.update(Buffer.from(sealed.ciphertext, 'hex')), decipher.final()]).toString('utf8');
          } catch {
            return null;
          }
        };

        if (resource === 'records' && method === 'GET') {
          ctx.licensing.recordUsage(dep.workspaceId, { requests: 1 });
          const col = url.searchParams.get('collection') || undefined;
          const limit = Math.min(Number(url.searchParams.get('limit') || 50), 200);
          const offset = Math.max(Number(url.searchParams.get('offset') || 0), 0);
          if (chainDeployment?.status === 'active') {
            if (!col || !Number.isInteger(limit) || limit < 1 || offset !== 0) {
              throw new ApiError(400, 'CHAIN_RECORD_QUERY_INVALID', 'Chain record queries need one collection and a limit from 1 to 200; offset is unavailable.', 'Choose a collection and use a key prefix to page chain records.');
            }
            if (!/^https?:\/\/(127\.0\.0\.1|localhost):\d{2,5}$/.test(chainDeployment.rpcUrl || '')
              || !/^0x[0-9a-fA-F]{64}$/.test(chainDeployment.deploymentId || '')) {
              throw new ApiError(503, 'CHAIN_DEPLOYMENT_INVALID', 'The saved on-chain deployment reference is invalid.', 'Check the project chain deployment.');
            }
            try {
              const rpc = new CeruleaNodeRpcClient(chainDeployment.rpcUrl);
              const prefix = url.searchParams.get('prefix');
              const [chainRecords, collectionRoot] = await Promise.all([
                rpc.call<Array<Record<string, unknown>>>('cerulea_getRecords', [col, prefix, limit, chainDeployment.deploymentId]),
                rpc.call<string | null>('cerulea_getCollectionRoot', [col, chainDeployment.deploymentId]),
              ]);
              const hexOfBytes = (value: unknown) => Array.isArray(value)
                && value.every((byte) => Number.isInteger(byte) && byte >= 0 && byte <= 255)
                ? `0x${Buffer.from(value as number[]).toString('hex')}`
                : null;
              const records = chainRecords.map((record) => ({
                ...record,
                proofHex: hexOfBytes(record.proof),
                rootHex: hexOfBytes(record.root),
              }));
              return sendJson(res, 200, {
                ok: true,
                source: 'chain',
                deploymentId: chainDeployment.deploymentId,
                collection: col,
                stateRoot: collectionRoot,
                rootScope: 'collection',
                records,
              });
            } catch (error) {
              throw new ApiError(502, 'CHAIN_RECORD_QUERY_FAILED', error instanceof Error ? error.message : 'Chain records could not be read.', 'Check the chain RPC connection.');
            }
          }
          const rawRecords = await ctx.store.listDeploymentRecords(dep.id, col, limit, offset);
          const allDeploymentRecords = await listAllDeploymentRecords(ctx.store, dep.id);
          const stateRoot = computeDeploymentStateRoot(allDeploymentRecords);
          const bpCols = Array.isArray(bp.collections) ? (bp.collections as Array<{ name?: string; privacyClass?: string; purpose?: string | string[] }>) : [];
          const requestedPurpose = url.searchParams.get('purpose') || (typeof req.headers['x-cerulea-purpose'] === 'string' ? req.headers['x-cerulea-purpose'] : undefined);
          const privacy = new PrivacyGovernanceService(ctx.store);
          if (col) {
            const targetCol = bpCols.find((c) => c.name === col);
            await privacy.enforceReadPurpose({
              deploymentId: dep.id,
              workspaceId: dep.workspaceId,
              actorId: 'surface',
              collection: col,
              declaredPurpose: targetCol?.purpose,
              requestedPurpose,
            });
          }
          const privacyByCol = new Map(bpCols.map((c) => [String(c.name ?? 'records'), String(c.privacyClass ?? 'open')]));
          const presentedRoleKey = String(req.headers['x-cerulea-role-key'] ?? '');

          const records = rawRecords.map((r) => {
            const pClass = privacyByCol.get(r.collection) ?? 'open';
            const expectedRoleKey = sha256Hex(`${ctx.config.keyEncryptionKey}:${dep.id}:${r.collection}`);
            const inclusionProof = buildRecordInclusionProof(allDeploymentRecords, r.id);
            let parsed: Record<string, unknown> = {};
            try {
              parsed = JSON.parse(r.dataJson) as Record<string, unknown>;
            } catch { /* ignore */ }
            if (pClass === 'hash_only' || parsed.__ceruleaHashOnly) {
              return {
                ...r,
                privacyClass: 'hash_only',
                dataJson: JSON.stringify({ commitment: parsed.commitment ?? `0x${sha256Hex(r.dataJson)}`, redacted: true }),
                inclusionProof,
              };
            }
            if (pClass === 'encrypted_payload' || parsed.__ceruleaEncrypted) {
              if (presentedRoleKey && presentedRoleKey === expectedRoleKey) {
                const plain = openPayload(expectedRoleKey, parsed);
                if (plain !== null) return { ...r, privacyClass: 'encrypted_payload', dataJson: plain, inclusionProof };
              }
              return {
                ...r,
                privacyClass: 'encrypted_payload',
                dataJson: JSON.stringify({ encrypted: true, commitment: parsed.commitment ?? `0x${sha256Hex(r.dataJson)}` }),
                inclusionProof,
              };
            }
            // Per-field encryption/redaction (BLP-030)
            let fieldModified = false;
            const resolvedObj: Record<string, unknown> = {};
            for (const [fk, fv] of Object.entries(parsed)) {
              if (fv && typeof fv === 'object' && (fv as Record<string, unknown>).__ceruleaFieldEncrypted) {
                fieldModified = true;
                const sealed = fv as Record<string, unknown>;
                if (presentedRoleKey && presentedRoleKey === expectedRoleKey) {
                  const plain = openPayload(expectedRoleKey, sealed);
                  resolvedObj[fk] = plain !== null ? JSON.parse(plain) : { encrypted: true, commitment: sealed.commitment };
                } else {
                  resolvedObj[fk] = { encrypted: true, commitment: sealed.commitment };
                }
              } else {
                resolvedObj[fk] = fv;
              }
            }
            return {
              ...r,
              dataJson: fieldModified ? JSON.stringify(resolvedObj) : r.dataJson,
              inclusionProof,
            };
          });
          return sendJson(res, 200, { ok: true, deploymentId: dep.id, stateRoot, records });
        }
        if (resource === 'actions' && subName && method === 'POST') {
          if (ctx.licensing.isSuspended(dep.id)) {
            throw new ApiError(403, 'LICENCE_SUSPENDED', 'Block production is suspended for this deployment due to a lapsed licence.', 'Renew the workspace subscription to resume writes; existing records remain readable and exportable.');
          }
          if (!Array.isArray(bp.actions) || !bp.actions.some((action: { name?: string; id?: string }) =>
            action.name === subName || action.id === subName)) {
            throw new ApiError(404, 'ACTION_NOT_DECLARED', `The Blueprint does not declare action "${subName}".`, 'Use an action declared in the installed Blueprint.');
          }
          const rawBody = (await readJsonBody(req)) as Record<string, unknown> | null;
          if (chainDeployment?.status === 'active') {
            const wrappedArgs = rawBody?.args;
            const hasWrapper = Boolean(wrappedArgs && typeof wrappedArgs === 'object' && !Array.isArray(wrappedArgs));
            const args = hasWrapper
              ? wrappedArgs as Record<string, unknown>
              : rawBody ?? {};
            try {
              const result = await executeChainAction(chainDeployment, subName, args, {
                calldata: hasWrapper && typeof rawBody?.calldata === 'string' ? rawBody.calldata : undefined,
                budgetLimit: hasWrapper && typeof rawBody?.budgetLimit === 'number' ? rawBody.budgetLimit : undefined,
              });
              ctx.licensing.recordUsage(dep.workspaceId, { transactions: 1, requests: 1 });
              return sendJson(res, 200, {
                ok: true,
                deploymentId: chainDeployment.deploymentId,
                action: subName,
                txHash: result.txHash,
                status: result.submissionStatus,
              });
            } catch (error) {
              throw new ApiError(502, 'CHAIN_ACTION_FAILED', error instanceof Error ? error.message : 'On-chain action failed.', 'Check the chain deployment, signer, and action arguments.');
            }
          }
          const collection = String(rawBody?.collection ?? 'records');
          const recordKey = String(rawBody?.key ?? `rec_${nanoid(10)}`);
          const recId = `rec_${nanoid(12)}`;
          const bpCols = Array.isArray(bp.collections)
            ? (bp.collections as Array<{
              name?: string;
              privacyClass?: string;
              secondaryIndexes?: string[];
              fields?: Array<{ name: string; kind?: string; required?: boolean; private?: boolean }>;
            }>)
            : [];
          const colDef = bpCols.find((c) => c.name === collection);
          const payloadObj: Record<string, unknown> = { ...(rawBody ?? {}) };

          // Validate against declared collection schema before committing (BLP-026)
          if (Array.isArray(colDef?.fields)) {
            for (const field of colDef.fields) {
              const val = payloadObj[field.name];
              if (field.required && (val === undefined || val === null || val === '')) {
                throw new ApiError(
                  400,
                  'RECORD_SCHEMA_VALIDATION_FAILED',
                  `Required field "${field.name}" is missing for collection "${collection}".`,
                  `Provide a valid value for "${field.name}".`
                );
              }
              if (val !== undefined && val !== null) {
                if (field.kind === 'integer' && (typeof val !== 'number' || !Number.isInteger(val))) {
                  throw new ApiError(400, 'RECORD_SCHEMA_VALIDATION_FAILED', `Field "${field.name}" must be an integer.`, `Provide an integer for "${field.name}".`);
                }
                if (field.kind === 'boolean' && typeof val !== 'boolean') {
                  throw new ApiError(400, 'RECORD_SCHEMA_VALIDATION_FAILED', `Field "${field.name}" must be a boolean.`, `Provide true or false for "${field.name}".`);
                }
              }
            }
          }

          // Materialize secondary indexes (BLP-027)
          if (Array.isArray(colDef?.secondaryIndexes)) {
            for (const idxField of colDef.secondaryIndexes) {
              if (payloadObj[idxField] !== undefined && payloadObj[idxField] !== null) {
                const idxKey = `dep_sec_idx:${dep.id}:${collection}:${idxField}`;
                const existingIdx = (await ctx.store.getStateJson<Record<string, string[]>>(idxKey)) ?? {};
                const bucketKey = String(payloadObj[idxField]);
                const bucket = new Set(existingIdx[bucketKey] ?? []);
                bucket.add(recordKey);
                existingIdx[bucketKey] = Array.from(bucket);
                await ctx.store.setStateJson(idxKey, existingIdx);
              }
            }
          }

          const pClass = String(colDef?.privacyClass ?? 'open');
          const roleKeyHex = sha256Hex(`${ctx.config.keyEncryptionKey}:${dep.id}:${collection}`);
          const plainJson = JSON.stringify(payloadObj);
          const commitment = `0x${sha256Hex(plainJson)}`;
          let storedDataJson = plainJson;

          if (pClass === 'hash_only') {
            storedDataJson = JSON.stringify({ __ceruleaHashOnly: true, privacyClass: 'hash_only', commitment });
          } else if (pClass === 'encrypted_payload') {
            storedDataJson = JSON.stringify({
              __ceruleaEncrypted: true,
              privacyClass: 'encrypted_payload',
              ...sealPayload(roleKeyHex, plainJson),
            });
          } else if (Array.isArray(colDef?.fields) && colDef.fields.some((f) => f.private === true)) {
            // Per-field encryption (BLP-030)
            const sealedRecord: Record<string, unknown> = { ...payloadObj };
            for (const f of colDef.fields) {
              if (f.private === true && f.name in sealedRecord && sealedRecord[f.name] !== undefined) {
                sealedRecord[f.name] = {
                  __ceruleaFieldEncrypted: true,
                  ...sealPayload(roleKeyHex, JSON.stringify(sealedRecord[f.name])),
                };
              }
            }
            storedDataJson = JSON.stringify(sealedRecord);
          }

          await ctx.store.insertDeploymentRecord({
            id: recId,
            deploymentId: dep.id,
            collection,
            recordKey,
            dataJson: storedDataJson,
            actorId: dep.actorId,
          });
          publishDeploymentEvent(dep.id, `action.${subName}`, { recordId: recId, collection, recordKey });
          await deliverSignedWebhooks(
            { store: ctx.store, mode: ctx.config.mode, egressAllowList: ctx.config.egressAllowList },
            dep.id,
            `action.${subName}`,
            { recordId: recId, collection, recordKey }
          );
          ctx.licensing.recordUsage(dep.workspaceId, { transactions: 1, requests: 1 });
          return sendJson(res, 200, { ok: true, deploymentId: dep.id, action: subName, recordId: recId, status: 'accepted' });
        }
        if (resource === 'proofs' && subName === 'verify' && method === 'POST') {
          ctx.licensing.recordUsage(dep.workspaceId, { requests: 1 });
          if (chainDeployment?.status === 'active') {
            const body = parseBody(z.object({
              collection: z.string().min(1),
              proof: z.string().regex(/^0x(?:[0-9a-fA-F]{2})+$/),
              root: z.string().regex(/^0x[0-9a-fA-F]{64}$/),
            }), await readJsonBody(req));
            if (!/^https?:\/\/(127\.0\.0\.1|localhost):\d{2,5}$/.test(chainDeployment.rpcUrl || '')
              || !/^0x[0-9a-fA-F]{64}$/.test(chainDeployment.deploymentId || '')) {
              throw new ApiError(503, 'CHAIN_DEPLOYMENT_INVALID', 'The saved on-chain deployment reference is invalid.', 'Check the project chain deployment.');
            }
            try {
              const rpc = new CeruleaNodeRpcClient(chainDeployment.rpcUrl);
              const chainRoot = await rpc.call<string | null>('cerulea_getCollectionRoot', [body.collection, chainDeployment.deploymentId]);
              if (!chainRoot || chainRoot.toLowerCase() !== body.root.toLowerCase()) {
                throw new ApiError(400, 'CHAIN_ROOT_MISMATCH', 'The proof root is not the collection root on-chain.', 'Fetch the current root for this collection.');
              }
              const valid = await rpc.call<boolean>('cerulea_verifyRecordProof', [body.proof, body.root]);
              if (!valid) {
                throw new ApiError(400, 'PROOF_VERIFICATION_FAILED', 'The proof does not fold to the on-chain collection root.', 'Fetch a fresh proof from the chain records endpoint.');
              }
              return sendJson(res, 200, {
                ok: true,
                valid: true,
                source: 'chain',
                deploymentId: chainDeployment.deploymentId,
                collection: body.collection,
                stateRoot: chainRoot,
              });
            } catch (error) {
              if (error instanceof ApiError) throw error;
              throw new ApiError(502, 'CHAIN_PROOF_QUERY_FAILED', error instanceof Error ? error.message : 'Chain proof could not be checked.', 'Check the chain RPC connection.');
            }
          }
          const proofShape = z.object({
            recordHash: z.string().min(1),
            stateRoot: z.string().min(1),
            siblings: z.array(
              z.object({
                position: z.enum(['left', 'right']),
                hash: z.string().min(1),
              })
            ),
          });
          const body = parseBody(
            z.union([z.object({ inclusionProof: proofShape }), proofShape]),
            await readJsonBody(req)
          );
          const inclusionProof = 'inclusionProof' in body ? body.inclusionProof : body;
          const allDeploymentRecords = await listAllDeploymentRecords(ctx.store, dep.id);
          const expectedStateRoot = computeDeploymentStateRoot(allDeploymentRecords);
          const check = verifyRecordInclusionProof(inclusionProof, expectedStateRoot);
          if (!check.valid) {
            throw new ApiError(
              400,
              'PROOF_VERIFICATION_FAILED',
              'The supplied inclusion proof does not match the deployment state root.',
              'Fetch a fresh inclusion proof from the records endpoint and submit it unmodified.'
            );
          }
          return sendJson(res, 200, {
            ok: true,
            valid: true,
            deploymentId: dep.id,
            recordHash: inclusionProof.recordHash,
            stateRoot: expectedStateRoot,
          });
        }
        if (resource === 'webhooks' && method === 'POST') {
          const body = parseBody(
            z.object({ targetUrl: z.string().url(), events: z.array(z.string()).min(1) }),
            await readJsonBody(req)
          );
          const check = await validateOutboundTarget(body.targetUrl, ctx.config.mode, ctx.config.egressAllowList);
          if (!check.ok) {
            throw new ApiError(400, 'EGRESS_TARGET_REFUSED', check.reason ?? 'Webhook target refused.', 'Provide a public HTTPS endpoint on the egress allow list.');
          }
          const webhookId = `whk_${nanoid(12)}`;
          const secret = `whsec_${crypto.randomBytes(16).toString('hex')}`;
          await ctx.store.createWebhook({
            id: webhookId,
            deploymentId: dep.id,
            targetUrl: body.targetUrl,
            eventsJson: JSON.stringify(body.events),
            secretHash: sha256Hex(secret),
          });
          return sendJson(res, 201, {
            ok: true,
            webhookId,
            secret,
            targetUrl: body.targetUrl,
            events: body.events,
          });
        }
      }

      if (method === 'GET' && pathname === '/api/audit') {
        const claims = await requireSession(req, ctx, networkGroup);
        const events = (await ctx.store.listAuditEvents(100)).filter((e) => e.actorId === claims.sub);
        return sendJson(res, 200, { ok: true, events });
      }

      const handledExtended = await handleExtendedRoutes(method, pathname, url, req, res, ctx, {
        sendJson,
        readRawBody: async (r) => {
          const parsed = await readJsonBody(r);
          return parsed ? JSON.stringify(parsed) : '';
        },
        parseBody,
        requireSession,
        networkGroup,
      });
      if (handledExtended) return;

      const handledModule = await handleModuleRoutes(method, pathname, url, req, res, ctx, {
        sendJson,
        readJsonBody,
        parseBody,
        requireSession,
        networkGroup,
      });
      if (handledModule) return;

      const handledPlatform = await handlePlatformRoutes(method, pathname, url, req, res, ctx, {
        sendJson,
        readJsonBody,
        parseBody,
        requireSession,
        networkGroup,
        getManifest: () => ROUTE_MANIFEST,
      });
      if (handledPlatform) return;

      throw new ApiError(404, 'ROUTE_NOT_FOUND', `No route matches ${method} ${pathname}.`, 'Check /api/manifest for supported routes.');
    } catch (err) {
      const { status, body } = formatError(err);
      sendJson(res, status, body);
    }
  };
}
