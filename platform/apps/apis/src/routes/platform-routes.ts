import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { nanoid } from 'nanoid';
import { z } from 'zod';
import { validateBlueprintDocument } from '../schema/blueprint-schema.js';
import { CATALOGUE_ADDONS, CATALOGUE_TIERS } from '../drivers/payments.js';
import { CeruleaNodeRpcClient, computeChainMetrics, type RecentBlockSummary } from '../drivers/chain-rpc.js';
import { ApiError } from '../errors.js';
import { activeChainDeployment as resolveActiveChainDeployment, loadDeploymentBlueprint } from '../services/deployment-blueprint.js';
import { KnowledgeIndexService } from '../services/knowledge-index.js';
import { PrivacyGovernanceService } from '../services/privacy-governance.js';
import {
  GOVERNMENT_MODULES,
  GOVERNMENT_TEMPLATES,
  buildGovernmentTemplateBlueprint,
} from '../services/government-catalog.js';
import {
  buildCustomerExitExport,
  decryptSnapshotPayload,
  runEncryptedBackupSnapshot,
  runVersionTransition,
} from '../services/ops-recovery.js';
import {
  blueprintContentAddress,
  generateBase32Secret,
  generateRecoveryCodes,
  canonicalHash,
  hashPasswordScrypt,
  isStrongPassword,
  sha256Hex,
  verifyPasswordWithMigration,
} from '../security/crypto.js';

async function saveProjectMutation(
  ctx: ApisContext,
  project: { id: string; blueprintVersion: number; blueprintHash: string },
  blueprintJson: string,
  authorId: string,
  cause: string,
  expectedVersion: number
): Promise<void> {
  if (expectedVersion !== project.blueprintVersion) {
    throw new ApiError(409, 'STALE_BLUEPRINT_VERSION', `The Blueprint changed to version ${project.blueprintVersion}.`, `Reload version ${project.blueprintVersion} and reapply your change.`);
  }
  const blueprint = JSON.parse(blueprintJson);
  const faults = validateBlueprintDocument(blueprint);
  if (faults.length > 0) {
    throw new ApiError(400, 'BLUEPRINT_SCHEMA_INVALID', `${faults[0].path}: ${faults[0].message}`, faults[0].fix, { faults });
  }
  const contentAddress = blueprintContentAddress(blueprint);
  if (contentAddress === project.blueprintHash) return;
  const result = await ctx.store.saveBlueprintVersion(project.id, project.blueprintVersion, blueprintJson, contentAddress, {
    id: `chk_${nanoid(12)}`,
    projectId: project.id,
    contentAddress,
    blueprintJson,
    patchJson: '{}',
    cause,
    authorId,
    authorKind: 'user',
    label: `Blueprint v${project.blueprintVersion + 1}`,
  });
  if (!result.updated) {
    throw new ApiError(409, 'STALE_BLUEPRINT_VERSION', `The Blueprint changed to version ${result.currentVersion}.`, `Reload version ${result.currentVersion} and reapply your change.`);
  }
}

async function createProjectVersion(
  ctx: ApisContext,
  project: Parameters<ApisContext['store']['createProject']>[0],
  authorId: string,
  cause: string
) {
  return ctx.store.createProjectWithCheckpoint(project, {
    id: `chk_${nanoid(12)}`,
    projectId: project.id,
    contentAddress: project.blueprintHash,
    blueprintJson: project.blueprintJson,
    patchJson: '{}',
    cause,
    authorId,
    authorKind: 'user',
    label: 'Initial Blueprint v1',
  });
}
import { enforceSurfaceAccessKey } from '../security/surface-auth.js';
import { runAccessibilityGate } from '../services/app-engine.js';
import { compileBlueprint } from '../services/compiler.js';
import { inspectPoint, maxFaulty, solveDcfProfiles } from '../services/dcf-solver.js';
import { deliverSignedWebhooks } from '../services/surface-events.js';
import type { AccessTokenClaims } from '../security/crypto.js';
import type { ApisContext, RouteManifestEntry } from './router.js';

export interface PlatformRouteHelpers {
  sendJson: (res: ServerResponse, status: number, body: unknown) => void;
  readJsonBody: (req: IncomingMessage) => Promise<unknown>;
  parseBody: <T>(schema: z.ZodType<T>, raw: unknown) => T;
  requireSession: (req: IncomingMessage, ctx: ApisContext, networkGroup: string) => Promise<AccessTokenClaims>;
  networkGroup: string;
  getManifest: () => RouteManifestEntry[];
}

export const PLATFORM_ROUTE_MANIFEST: RouteManifestEntry[] = [
  // 1. System, OpenAPI & Health (6)
  { method: 'GET', path: '/api/ready', auth: 'public', summary: 'Readiness probe for database and queue' },
  { method: 'GET', path: '/api/version', auth: 'public', summary: 'API version and build metadata' },
  { method: 'GET', path: '/api/openapi.json', auth: 'public', summary: 'OpenAPI 3.1 specification generated from route manifest' },
  { method: 'GET', path: '/api/docs', auth: 'public', summary: 'Interactive API documentation HTML' },
  { method: 'GET', path: '/api/metrics', auth: 'public', summary: 'Service metrics snapshot' },
  { method: 'GET', path: '/api/status', auth: 'public', summary: 'Subsystem operational status' },

  // 2. Auth, Sessions & Account Security (12)
  { method: 'GET', path: '/api/auth/sessions', auth: 'session', summary: 'List active sessions for current account' },
  { method: 'DELETE', path: '/api/auth/sessions', auth: 'session', summary: 'Revoke all sessions except current' },
  { method: 'POST', path: '/api/auth/password/change', auth: 'session', summary: 'Change account password' },
  { method: 'POST', path: '/api/auth/totp/rotate', auth: 'session', summary: 'Rotate second-factor TOTP secret' },
  { method: 'GET', path: '/api/auth/recovery-codes', auth: 'session', summary: 'Count remaining recovery codes' },
  { method: 'POST', path: '/api/auth/recovery-codes/regenerate', auth: 'session', summary: 'Regenerate single-use recovery codes' },
  { method: 'GET', path: '/api/auth/devices', auth: 'session', summary: 'List trusted devices for account' },
  { method: 'DELETE', path: '/api/auth/devices/:deviceId', auth: 'session', summary: 'Revoke trusted device' },
  { method: 'GET', path: '/api/account/export', auth: 'session', summary: 'Export account profile and workspace metadata' },
  { method: 'POST', path: '/api/account/preferences', auth: 'session', summary: 'Save account preferences' },
  { method: 'GET', path: '/api/account/preferences', auth: 'session', summary: 'Read account preferences' },
  { method: 'GET', path: '/api/account/notifications', auth: 'session', summary: 'List account notifications' },

  // 3. Workspaces, Invites, Roles, Quotas & Audit (16)
  { method: 'GET', path: '/api/workspaces/:id', auth: 'session', summary: 'Read workspace details' },
  { method: 'PATCH', path: '/api/workspaces/:id', auth: 'session', summary: 'Update workspace metadata' },
  { method: 'GET', path: '/api/workspaces/:id/quotas', auth: 'session', summary: 'Read workspace tier quotas' },
  { method: 'GET', path: '/api/workspaces/:id/usage', auth: 'session', summary: 'Read workspace usage summary' },
  { method: 'GET', path: '/api/workspaces/:id/audit', auth: 'session', summary: 'Read workspace audit log' },
  { method: 'GET', path: '/api/workspaces/:id/invites', auth: 'session', summary: 'List workspace invitations' },
  { method: 'POST', path: '/api/workspaces/:id/invites', auth: 'session', summary: 'Create workspace invitation' },
  { method: 'DELETE', path: '/api/workspaces/:id/invites/:inviteId', auth: 'session', summary: 'Revoke workspace invitation' },
  { method: 'POST', path: '/api/workspaces/:id/invites/:inviteId/accept', auth: 'session', summary: 'Accept workspace invitation' },
  { method: 'GET', path: '/api/workspaces/:id/roles', auth: 'session', summary: 'List workspace custom roles' },
  { method: 'POST', path: '/api/workspaces/:id/roles', auth: 'session', summary: 'Create workspace custom role' },
  { method: 'PATCH', path: '/api/workspaces/:id/roles/:roleId', auth: 'session', summary: 'Update workspace custom role' },
  { method: 'DELETE', path: '/api/workspaces/:id/roles/:roleId', auth: 'session', summary: 'Delete workspace custom role' },
  { method: 'POST', path: '/api/workspaces/:id/keys/:keyId/rotate', auth: 'session', summary: 'Rotate workspace access key' },
  { method: 'GET', path: '/api/workspaces/:id/settings', auth: 'session', summary: 'Read workspace settings' },
  { method: 'PUT', path: '/api/workspaces/:id/settings', auth: 'session', summary: 'Save workspace settings' },

  // 4. Projects, Blueprints, Collections, Actions, Permissions, Logic, Drafts & Checkpoints (26)
  { method: 'PATCH', path: '/api/projects/:id', auth: 'session', summary: 'Update project metadata' },
  { method: 'DELETE', path: '/api/projects/:id', auth: 'session', summary: 'Delete project' },
  { method: 'POST', path: '/api/projects/:id/duplicate', auth: 'session', summary: 'Duplicate project and Blueprint' },
  { method: 'POST', path: '/api/projects/:id/reopen', auth: 'session', summary: 'Reopen closed project' },
  { method: 'GET', path: '/api/projects/:id/collections', auth: 'session', summary: 'List Blueprint collections' },
  { method: 'POST', path: '/api/projects/:id/collections', auth: 'session', summary: 'Add Blueprint collection' },
  { method: 'PATCH', path: '/api/projects/:id/collections/:name', auth: 'session', summary: 'Update Blueprint collection' },
  { method: 'DELETE', path: '/api/projects/:id/collections/:name', auth: 'session', summary: 'Remove Blueprint collection' },
  { method: 'GET', path: '/api/projects/:id/actions', auth: 'session', summary: 'List Blueprint actions' },
  { method: 'POST', path: '/api/projects/:id/actions', auth: 'session', summary: 'Add Blueprint action' },
  { method: 'PATCH', path: '/api/projects/:id/actions/:name', auth: 'session', summary: 'Update Blueprint action' },
  { method: 'DELETE', path: '/api/projects/:id/actions/:name', auth: 'session', summary: 'Remove Blueprint action' },
  { method: 'GET', path: '/api/projects/:id/permissions', auth: 'session', summary: 'Read Blueprint permissions matrix' },
  { method: 'PUT', path: '/api/projects/:id/permissions', auth: 'session', summary: 'Replace Blueprint permissions matrix' },
  { method: 'GET', path: '/api/projects/:id/logic', auth: 'session', summary: 'Read Blueprint logic flows' },
  { method: 'PUT', path: '/api/projects/:id/logic', auth: 'session', summary: 'Save Blueprint logic flows' },
  { method: 'GET', path: '/api/projects/:id/draft', auth: 'session', summary: 'Read unsaved Studio draft' },
  { method: 'PUT', path: '/api/projects/:id/draft', auth: 'session', summary: 'Save Studio draft' },
  { method: 'DELETE', path: '/api/projects/:id/draft', auth: 'session', summary: 'Discard Studio draft' },
  { method: 'POST', path: '/api/projects/:id/checkpoints', auth: 'session', summary: 'Create named Blueprint checkpoint' },
  { method: 'GET', path: '/api/projects/:id/checkpoints/:cpId/diff', auth: 'session', summary: 'Diff checkpoint against current Blueprint' },
  { method: 'GET', path: '/api/projects/:id/export', auth: 'session', summary: 'Export project Blueprint bundle' },
  { method: 'POST', path: '/api/projects/import', auth: 'session', summary: 'Import project from Blueprint bundle' },
  { method: 'GET', path: '/api/projects/:id/validation', auth: 'session', summary: 'Validate project Blueprint' },
  { method: 'GET', path: '/api/projects/:id/history', auth: 'session', summary: 'Read project revision history' },

  // 5. Templates, Presets & Studio Tracks (10)
  { method: 'GET', path: '/api/templates', auth: 'public', summary: 'List Studio project templates' },
  { method: 'GET', path: '/api/templates/:id', auth: 'public', summary: 'Read Studio template details' },
  { method: 'POST', path: '/api/templates/:id/instantiate', auth: 'session', summary: 'Create project from template' },
  { method: 'GET', path: '/api/presets/modules', auth: 'public', summary: 'List reusable module presets' },
  { method: 'GET', path: '/api/presets/modules/:id', auth: 'public', summary: 'Read module preset details' },
  { method: 'GET', path: '/api/presets/dcf-profiles', auth: 'public', summary: 'List DCF consensus profiles' },
  { method: 'POST', path: '/api/presets/dcf-profiles/solve', auth: 'public', summary: 'Solve 5-question DCF consensus profile' },
  { method: 'GET', path: '/api/presets/tracks', auth: 'public', summary: 'List Studio track definitions' },
  { method: 'GET', path: '/api/presets/logic-palette', auth: 'public', summary: 'List visual logic block palette' },
  { method: 'GET', path: '/api/presets/currencies', auth: 'public', summary: 'List supported settlement currencies' },

  // 6. Compiler & Codegen (8)
  { method: 'POST', path: '/api/compiler/validate', auth: 'session', summary: 'Validate Blueprint without full emission' },
  { method: 'POST', path: '/api/compiler/diff', auth: 'session', summary: 'Compute schema migration diff between Blueprints' },
  { method: 'POST', path: '/api/compiler/gas-estimate', auth: 'session', summary: 'Estimate gas/weight for compiled actions' },
  { method: 'POST', path: '/api/compiler/security-scan', auth: 'session', summary: 'Run static security checks on Blueprint' },
  { method: 'POST', path: '/api/compiler/export-contracts', auth: 'session', summary: 'Export generated ink!/Rust contract artefacts' },
  { method: 'POST', path: '/api/compiler/export-client', auth: 'session', summary: 'Export typed TypeScript client module' },
  { method: 'POST', path: '/api/compiler/accessibility-gate', auth: 'session', summary: 'Run WCAG AA gate on generated HTML' },
  { method: 'GET', path: '/api/compiler/stages', auth: 'public', summary: 'List 7-stage compiler pipeline metadata' },

  // 7. Deployments, Nodes, Validators, Snapshots & Rollbacks (18)
  { method: 'PATCH', path: '/api/deployments/:id', auth: 'session', summary: 'Update deployment metadata' },
  { method: 'DELETE', path: '/api/deployments/:id', auth: 'session', summary: 'Tear down deployment' },
  { method: 'POST', path: '/api/deployments/:id/pause', auth: 'session', summary: 'Pause deployment surface' },
  { method: 'POST', path: '/api/deployments/:id/resume', auth: 'session', summary: 'Resume paused deployment' },
  { method: 'POST', path: '/api/deployments/:id/rollback', auth: 'session', summary: 'Roll back deployment to previous build' },
  { method: 'POST', path: '/api/deployments/:id/upgrade', auth: 'session', summary: 'Upgrade deployment runtime' },
  { method: 'GET', path: '/api/deployments/:id/logs', auth: 'session', summary: 'Read deployment logs' },
  { method: 'GET', path: '/api/deployments/:id/metrics', auth: 'session', summary: 'Read deployment telemetry metrics' },
  { method: 'GET', path: '/api/deployments/:id/events', auth: 'session', summary: 'List deployment lifecycle events' },
  { method: 'GET', path: '/api/deployments/:id/nodes', auth: 'session', summary: 'List deployment nodes' },
  { method: 'POST', path: '/api/deployments/:id/nodes', auth: 'session', summary: 'Provision node on deployment' },
  { method: 'DELETE', path: '/api/deployments/:id/nodes/:nodeId', auth: 'session', summary: 'Decommission node' },
  { method: 'GET', path: '/api/deployments/:id/validators', auth: 'session', summary: 'List deployment validators' },
  { method: 'POST', path: '/api/deployments/:id/validators', auth: 'session', summary: 'Register validator on deployment' },
  { method: 'GET', path: '/api/deployments/:id/snapshots', auth: 'session', summary: 'List deployment state snapshots' },
  { method: 'GET', path: '/api/deployments/:id/migrations', auth: 'session', summary: 'List deployment migration history and rollback windows' },
  { method: 'POST', path: '/api/deployments/:id/snapshots', auth: 'session', summary: 'Create deployment state snapshot' },
  { method: 'POST', path: '/api/deployments/:id/snapshots/:snapId/restore', auth: 'session', summary: 'Restore deployment snapshot' },
  { method: 'GET', path: '/api/deployments/:id/genesis', auth: 'session', summary: 'Read deployment genesis specification' },

  // 8. Billing, Payment Methods, Tax & Licensing (14)
  { method: 'GET', path: '/api/billing/invoices/:id', auth: 'session', summary: 'Read single invoice summary' },
  { method: 'GET', path: '/api/billing/payment-methods', auth: 'session', summary: 'List workspace payment methods' },
  { method: 'POST', path: '/api/billing/payment-methods', auth: 'session', summary: 'Attach payment method to workspace' },
  { method: 'DELETE', path: '/api/billing/payment-methods/:pmId', auth: 'session', summary: 'Detach payment method' },
  { method: 'POST', path: '/api/billing/preview-proration', auth: 'session', summary: 'Preview tier change proration' },
  { method: 'POST', path: '/api/billing/dunning/run', auth: 'session', summary: 'Run dunning step for overdue workspace' },
  { method: 'GET', path: '/api/billing/tax-estimate', auth: 'session', summary: 'Estimate tax for tier checkout' },
  { method: 'GET', path: '/api/billing/add-ons', auth: 'public', summary: 'List available billing add-ons' },
  { method: 'POST', path: '/api/licensing/usage', auth: 'session', summary: 'Record workspace usage delta' },
  { method: 'GET', path: '/api/licensing/attestations', auth: 'session', summary: 'List issued licence attestations' },
  { method: 'POST', path: '/api/licensing/attestations/verify', auth: 'public', summary: 'Verify ed25519 licence attestation signature' },
  { method: 'POST', path: '/api/licensing/deployments/:id/suspend', auth: 'session', summary: 'Suspend deployment licence' },
  { method: 'POST', path: '/api/licensing/deployments/:id/resume', auth: 'session', summary: 'Resume deployment licence' },
  { method: 'GET', path: '/api/licensing/deployments/:id/status', auth: 'session', summary: 'Check deployment licence suspension status' },

  // 9. Relayer, Integrations & Drivers (12)
  { method: 'GET', path: '/api/relayer/quotas', auth: 'session', summary: 'Read relayer quota limits' },
  { method: 'GET', path: '/api/relayer/receipts', auth: 'session', summary: 'List relayer submission receipts' },
  { method: 'GET', path: '/api/relayer/receipts/:txHash', auth: 'session', summary: 'Read relayer receipt by txHash' },
  { method: 'POST', path: '/api/relayer/estimate', auth: 'session', summary: 'Estimate relayer sponsorship cost' },
  { method: 'GET', path: '/api/relayer/sponsor-keys', auth: 'session', summary: 'List sponsor public keys' },
  { method: 'POST', path: '/api/relayer/sponsor-keys/rotate', auth: 'session', summary: 'Rotate deployment sponsor key' },
  { method: 'GET', path: '/api/integrations/providers/:id', auth: 'public', summary: 'Read integration provider recipe' },
  { method: 'GET', path: '/api/integrations/categories', auth: 'public', summary: 'List integration provider categories' },
  { method: 'POST', path: '/api/integrations/recipes/validate', auth: 'session', summary: 'Validate integration recipe parameters' },
  { method: 'GET', path: '/api/drivers/status', auth: 'session', summary: 'Read integration driver status' },
  { method: 'POST', path: '/api/drivers/:name/verify', auth: 'session', summary: 'Verify single integration driver' },
  { method: 'GET', path: '/api/queues/stats', auth: 'session', summary: 'Read background queue statistics' },

  // 10. Explorer, Support, Operator & AI (14)
  { method: 'GET', path: '/api/explorer/blocks', auth: 'public', summary: 'List recent chain blocks' },
  { method: 'GET', path: '/api/explorer/blocks/:height', auth: 'public', summary: 'Read block by height' },
  { method: 'GET', path: '/api/explorer/transactions', auth: 'public', summary: 'List recent chain transactions' },
  { method: 'GET', path: '/api/explorer/transactions/:hash', auth: 'public', summary: 'Read transaction by hash' },
  { method: 'GET', path: '/api/explorer/accounts/:address', auth: 'public', summary: 'Read account chain state' },
  { method: 'GET', path: '/api/explorer/stats', auth: 'public', summary: 'Read chain explorer summary statistics' },
  { method: 'GET', path: '/api/support/:id', auth: 'session', summary: 'Read support request details' },
  { method: 'PATCH', path: '/api/support/:id', auth: 'session', summary: 'Update support request status' },
  { method: 'POST', path: '/api/support/:id/messages', auth: 'session', summary: 'Append message to support request' },
  { method: 'GET', path: '/api/operator/workspaces', auth: 'operator', summary: 'Operator workspace metadata list' },
  { method: 'GET', path: '/api/operator/invoices', auth: 'operator', summary: 'Operator invoice metadata list' },
  { method: 'POST', path: '/api/operator/deployments/:id/suspend', auth: 'operator', summary: 'Operator emergency deployment suspension' },
  { method: 'POST', path: '/api/ai/suggest-schema', auth: 'session', summary: 'Suggest collection fields from entity description' },
  { method: 'POST', path: '/api/ai/explain-error', auth: 'session', summary: 'Explain API or compiler error code' },

  // 11. Generated Surface v1 (16)
  { method: 'GET', path: '/api/v1/deployments/:id/health', auth: 'public', summary: 'Generated deployment surface health' },
  { method: 'GET', path: '/api/v1/deployments/:id/metrics', auth: 'public', summary: 'Generated deployment surface metrics' },
  { method: 'GET', path: '/api/v1/deployments/:id/records/:collection/:key', auth: 'public', summary: 'Read single generated record' },
  { method: 'POST', path: '/api/v1/deployments/:id/records', auth: 'public', summary: 'Create generated record' },
  { method: 'PUT', path: '/api/v1/deployments/:id/records/:collection/:key', auth: 'public', summary: 'Upsert generated record' },
  { method: 'DELETE', path: '/api/v1/deployments/:id/records/:collection/:key', auth: 'public', summary: 'Delete generated record' },
  { method: 'POST', path: '/api/v1/deployments/:id/records/query', auth: 'public', summary: 'Query generated records with filters' },
  { method: 'POST', path: '/api/v1/deployments/:id/records/export', auth: 'public', summary: 'Export generated records' },
  { method: 'GET', path: '/api/v1/deployments/:id/actions', auth: 'public', summary: 'List generated surface actions' },
  { method: 'POST', path: '/api/v1/deployments/:id/actions/:action/simulate', auth: 'public', summary: 'Simulate generated action without committing' },
  { method: 'GET', path: '/api/v1/deployments/:id/webhooks', auth: 'public', summary: 'List registered deployment webhooks' },
  { method: 'DELETE', path: '/api/v1/deployments/:id/webhooks/:whId', auth: 'public', summary: 'Delete deployment webhook' },
  { method: 'POST', path: '/api/v1/deployments/:id/webhooks/:whId/test', auth: 'public', summary: 'Send test delivery to webhook' },
  { method: 'GET', path: '/api/v1/deployments/:id/proofs/:collection/:key', auth: 'public', summary: 'Generate inclusion proof for record' },
  { method: 'GET', path: '/api/v1/deployments/:id/assets/manifest.json', auth: 'public', summary: 'Generated application web manifest' },
  { method: 'GET', path: '/api/v1/deployments/:id/client.ts', auth: 'public', summary: 'Generated TypeScript client module for deployment' },
];

const GATED_TEMPLATE_IDS = new Set([
  'enterprise-cbdc-settlement',
  'enterprise-interbank-clearing',
  'enterprise-sovereign-custody',
  'enterprise-regulatory-reporting',
  'govt-national-id-registry',
  'govt-central-bank-ledger',
  'govt-customs-clearance',
  'govt-land-title-sovereign',
]);

const TEMPLATES = [
  { id: 'supply-chain', name: 'Supply Chain Provenance', division: 'enterprise', track: 'Supply & Trade', collections: ['shipments', 'checkpoints'], actions: ['createShipment', 'recordCheckpoint'] },
  { id: 'public-registry', name: 'Public Registry & Permits', division: 'govt', track: 'Public Sector', collections: ['permits', 'audits'], actions: ['issuePermit', 'revokePermit'] },
  { id: 'token-treasury', name: 'DAO & Token Treasury', division: 'dapps', track: 'Web3 & Dapps', collections: ['proposals', 'transfers'], actions: ['submitProposal', 'executeTransfer'] },
  ...GOVERNMENT_TEMPLATES,
];

const MODULE_PRESETS = [
  { id: 'kyc-gate', name: 'KYC Verification Gate', category: 'Compliance', fields: ['subjectId', 'status', 'verifiedAt'] },
  { id: 'escrow-vault', name: 'Escrow Settlement Vault', category: 'Finance', fields: ['payer', 'payee', 'amount', 'released'] },
  { id: 'audit-trail', name: 'Immutable Audit Trail', category: 'Governance', fields: ['actor', 'action', 'digest', 'recordedAt'] },
  ...GOVERNMENT_MODULES,
];

const DCF_PROFILES = [
  { id: 'dcf-fast', name: 'Fast Finality', finalityMs: 1200, minValidators: 3, quorumPct: 67 },
  { id: 'dcf-balanced', name: 'Balanced Quorum', finalityMs: 2500, minValidators: 5, quorumPct: 67 },
  { id: 'dcf-high-assurance', name: 'High Assurance', finalityMs: 4000, minValidators: 7, quorumPct: 80 },
];

function requireOp(claims: AccessTokenClaims, ctx: ApisContext) {
  if (!ctx.config.operatorAddresses.includes(claims.email.toLowerCase())) {
    throw new ApiError(403, 'FORBIDDEN', 'Operator clearance required.', 'Sign in with an operator account.');
  }
}

async function getProjectOwned(ctx: ApisContext, projectId: string, userId: string) {
  const proj = await ctx.store.findProjectById(projectId);
  if (!proj || proj.userId !== userId) {
    throw new ApiError(404, 'PROJECT_NOT_FOUND', 'Project not found.', 'Check the project identifier.');
  }
  return proj;
}

async function getDep(ctx: ApisContext, depId: string) {
  const dep = await ctx.store.findDeploymentById(depId);
  if (!dep) throw new ApiError(404, 'DEPLOYMENT_NOT_FOUND', 'Deployment not found.', 'Check the deployment identifier.');
  return dep;
}

async function activeChainDeployment(ctx: ApisContext, dep: Awaited<ReturnType<typeof getDep>>) {
  return resolveActiveChainDeployment(ctx.store, dep);
}

function chainBytesHex(value: unknown): string | null {
  return Array.isArray(value) && value.every((byte) => Number.isInteger(byte) && byte >= 0 && byte <= 255)
    ? `0x${Buffer.from(value as number[]).toString('hex')}`
    : null;
}

export async function handlePlatformRoutes(
  method: string,
  pathname: string,
  url: URL,
  req: IncomingMessage,
  res: ServerResponse,
  ctx: ApisContext,
  h: PlatformRouteHelpers
): Promise<boolean> {
  const { sendJson, readJsonBody, parseBody, requireSession, networkGroup, getManifest } = h;

  // ── 1. System, OpenAPI & Health ─────────────────────────────────────────────
  if (method === 'GET' && pathname === '/api/ready') {
    const db = await ctx.store.ping();
    const queue = await ctx.queue.ping();
    return sendJson(res, db && queue ? 200 : 503, { ok: db && queue, db, queue }), true;
  }
  if (method === 'GET' && pathname === '/api/version') {
    return sendJson(res, 200, { ok: true, name: 'cerulea-apis', version: '0.1.0', mode: ctx.config.mode }), true;
  }
  if (method === 'GET' && pathname === '/api/openapi.json') {
    const paths: Record<string, Record<string, unknown>> = {};
    for (const r of getManifest()) {
      const oaPath = r.path.replace(/:([A-Za-z0-9_]+)/g, '{$1}');
      paths[oaPath] ??= {};
      paths[oaPath][r.method.toLowerCase()] = { summary: r.summary, security: r.auth === 'public' ? [] : [{ bearerAuth: [] }] };
    }
    return sendJson(res, 200, { openapi: '3.1.0', info: { title: 'Cerulea Control Plane API', version: '0.1.0' }, paths }), true;
  }
  if (method === 'GET' && pathname === '/api/docs') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><html lang="en"><head><title>Cerulea API Docs</title></head><body><h1>Cerulea Control Plane API</h1><p><a href="/api/openapi.json">OpenAPI 3.1 Spec</a></p></body></html>');
    return true;
  }
  if (method === 'GET' && pathname === '/api/metrics') {
    const deps = await ctx.store.listDeployments();
    return sendJson(res, 200, { ok: true, routes: getManifest().length, deployments: deps.length, uptimeSec: Math.floor(process.uptime()) }), true;
  }
  if (method === 'GET' && pathname === '/api/status') {
    return sendJson(res, 200, { ok: true, status: 'operational', backend: ctx.store.backend, queue: ctx.queue.driverName }), true;
  }

  // ── 2. Auth, Sessions & Account Security ────────────────────────────────────
  if (method === 'GET' && pathname === '/api/auth/sessions') {
    const claims = await requireSession(req, ctx, networkGroup);
    const sessions = await ctx.store.listUserSessions(claims.sub);
    return sendJson(res, 200, { ok: true, sessions: sessions.map((s) => ({ id: s.id, networkGroup: s.networkGroup, revokedAt: s.revokedAt, current: s.id === claims.sid })) }), true;
  }
  if (method === 'DELETE' && pathname === '/api/auth/sessions') {
    const claims = await requireSession(req, ctx, networkGroup);
    const sessions = await ctx.store.listUserSessions(claims.sub);
    for (const s of sessions) {
      if (s.id !== claims.sid && !s.revokedAt) await ctx.store.revokeSession(s.id);
    }
    return sendJson(res, 200, { ok: true }), true;
  }
  if (method === 'POST' && pathname === '/api/auth/password/change') {
    const claims = await requireSession(req, ctx, networkGroup);
    const body = parseBody(z.object({ currentPassword: z.string().min(1), newPassword: z.string().min(12) }), await readJsonBody(req));
    if (!isStrongPassword(body.newPassword)) {
      throw new ApiError(400, 'WEAK_PASSWORD', 'New password does not meet strength rules.', 'Use at least 12 characters with upper, lower, digit, and symbol.');
    }
    const user = await ctx.store.findUserById(claims.sub);
    if (!user) throw new ApiError(401, 'INVALID_CREDENTIALS', 'Current password is incorrect.', 'Check your current password.');
    const check = await verifyPasswordWithMigration(body.currentPassword, user.passwordHash);
    if (!check.valid) {
      throw new ApiError(401, 'INVALID_CREDENTIALS', 'Current password is incorrect.', 'Check your current password.');
    }
    await ctx.store.updateUserPassword(user.id, await hashPasswordScrypt(body.newPassword));
    return sendJson(res, 200, { ok: true }), true;
  }
  if (method === 'POST' && pathname === '/api/auth/totp/rotate') {
    const claims = await requireSession(req, ctx, networkGroup);
    const secret = generateBase32Secret();
    await ctx.store.updateUserTotpSecret(claims.sub, secret);
    return sendJson(res, 200, { ok: true, secret }), true;
  }
  if (method === 'GET' && pathname === '/api/auth/recovery-codes') {
    const claims = await requireSession(req, ctx, networkGroup);
    const user = await ctx.store.findUserById(claims.sub);
    const codes = JSON.parse(user?.recoveryCodesJson ?? '[]') as string[];
    return sendJson(res, 200, { ok: true, remaining: codes.length }), true;
  }
  if (method === 'POST' && pathname === '/api/auth/recovery-codes/regenerate') {
    const claims = await requireSession(req, ctx, networkGroup);
    const plain = generateRecoveryCodes(8);
    await ctx.store.updateUserRecoveryCodes(claims.sub, JSON.stringify(plain.map(sha256Hex)));
    return sendJson(res, 200, { ok: true, recoveryCodes: plain }), true;
  }
  if (method === 'GET' && pathname === '/api/auth/devices') {
    const claims = await requireSession(req, ctx, networkGroup);
    const sessions = await ctx.store.listUserSessions(claims.sub);
    return sendJson(res, 200, { ok: true, devices: sessions.map((s) => ({ deviceId: s.deviceHash.slice(0, 12), networkGroup: s.networkGroup })) }), true;
  }
  const delDevice = pathname.match(/^\/api\/auth\/devices\/([^/]+)$/);
  if (method === 'DELETE' && delDevice) {
    const claims = await requireSession(req, ctx, networkGroup);
    const sessions = await ctx.store.listUserSessions(claims.sub);
    for (const s of sessions) {
      if (s.deviceHash.startsWith(delDevice[1])) await ctx.store.revokeSession(s.id);
    }
    return sendJson(res, 200, { ok: true }), true;
  }
  if (method === 'GET' && pathname === '/api/account/export') {
    const claims = await requireSession(req, ctx, networkGroup);
    const user = await ctx.store.findUserById(claims.sub);
    const workspaces = await ctx.store.listWorkspacesForUser(claims.sub);
    return sendJson(res, 200, { ok: true, account: { id: user?.id, email: user?.email, name: user?.name }, workspaces }), true;
  }
  if (method === 'POST' && pathname === '/api/account/preferences') {
    const claims = await requireSession(req, ctx, networkGroup);
    const body = parseBody(z.object({ theme: z.string().optional(), locale: z.string().optional() }), await readJsonBody(req));
    await ctx.store.setStateJson(`prefs:${claims.sub}`, body);
    return sendJson(res, 200, { ok: true, preferences: body }), true;
  }
  if (method === 'GET' && pathname === '/api/account/preferences') {
    const claims = await requireSession(req, ctx, networkGroup);
    const prefs = (await ctx.store.getStateJson(`prefs:${claims.sub}`)) ?? { theme: 'system', locale: 'en' };
    return sendJson(res, 200, { ok: true, preferences: prefs }), true;
  }
  if (method === 'GET' && pathname === '/api/account/notifications') {
    const claims = await requireSession(req, ctx, networkGroup);
    const items = (await ctx.store.getStateJson<unknown[]>(`notifications:${claims.sub}`)) ?? [];
    return sendJson(res, 200, { ok: true, notifications: items }), true;
  }

  // ── 3. Workspaces, Invites, Roles, Quotas & Audit ───────────────────────────
  const wsMatch = pathname.match(/^\/api\/workspaces\/([^/]+)$/);
  if (wsMatch && (method === 'GET' || method === 'PATCH')) {
    const claims = await requireSession(req, ctx, networkGroup);
    const ws = await ctx.store.findWorkspaceById(wsMatch[1]);
    if (!ws || ws.ownerId !== claims.sub) throw new ApiError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.', 'Check workspace ID.');
    if (method === 'GET') return sendJson(res, 200, { ok: true, workspace: ws }), true;
    const body = parseBody(z.object({ name: z.string().min(1).max(120) }), await readJsonBody(req));
    await ctx.store.setStateJson(`ws_meta:${ws.id}`, body);
    return sendJson(res, 200, { ok: true, workspace: { ...ws, name: body.name } }), true;
  }
  const wsSub = pathname.match(/^\/api\/workspaces\/([^/]+)\/(quotas|usage|audit|invites|roles|settings)$/);
  if (wsSub) {
    const claims = await requireSession(req, ctx, networkGroup);
    const [, wsId, sub] = wsSub;
    const ws = await ctx.store.findWorkspaceById(wsId);
    if (!ws) throw new ApiError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.', 'Check workspace ID.');
    if (sub === 'quotas' && method === 'GET') return sendJson(res, 200, { ok: true, entitlement: ctx.licensing.resolveEntitlement(ws.tier) }), true;
    if (sub === 'usage' && method === 'GET') return sendJson(res, 200, { ok: true, usage: await ctx.licensing.getUsageAsync(wsId) }), true;
    if (sub === 'audit' && method === 'GET') return sendJson(res, 200, { ok: true, events: (await ctx.store.listAuditEvents(100)).filter((e) => e.actorId === claims.sub) }), true;
    if (sub === 'invites') {
      if (method === 'GET') return sendJson(res, 200, { ok: true, invites: await ctx.store.listWorkspaceInvites(wsId) }), true;
      if (method === 'POST') {
        const body = parseBody(z.object({ email: z.string().email(), role: z.string().default('builder') }), await readJsonBody(req));
        const inv = { id: `inv_${nanoid(8)}`, email: body.email, role: body.role, status: 'pending' };
        await ctx.store.createWorkspaceInvite({ id: inv.id, workspaceId: wsId, email: body.email, role: body.role });
        return sendJson(res, 201, { ok: true, invite: inv }), true;
      }
    }
    if (sub === 'roles') {
      if (method === 'GET') return sendJson(res, 200, { ok: true, roles: await ctx.store.listWorkspaceRoles(wsId) }), true;
      if (method === 'POST') {
        const body = parseBody(z.object({ name: z.string().min(1), scopes: z.array(z.string()).default([]) }), await readJsonBody(req));
        const role = { id: `rol_${nanoid(8)}`, name: body.name, scopes: body.scopes };
        await ctx.store.createWorkspaceRole({ id: role.id, workspaceId: wsId, name: body.name, scopes: body.scopes });
        return sendJson(res, 201, { ok: true, role }), true;
      }
    }
    if (sub === 'settings') {
      if (method === 'GET') return sendJson(res, 200, { ok: true, settings: await ctx.store.getWorkspaceSettings(wsId) }), true;
      if (method === 'PUT') {
        const body = parseBody(z.record(z.string(), z.unknown()), await readJsonBody(req));
        await ctx.store.upsertWorkspaceSettings(wsId, body);
        return sendJson(res, 200, { ok: true, settings: body }), true;
      }
    }
  }
  const wsInvAct = pathname.match(/^\/api\/workspaces\/([^/]+)\/invites\/([^/]+)(\/accept)?$/);
  if (wsInvAct) {
    const claims = await requireSession(req, ctx, networkGroup);
    const [, wsId, invId, accept] = wsInvAct;
    if (method === 'DELETE' && !accept) {
      await ctx.store.deleteWorkspaceInvite(wsId, invId);
      return sendJson(res, 200, { ok: true }), true;
    }
    if (method === 'POST' && accept) {
      await ctx.store.acceptWorkspaceInvite(wsId, invId, claims.sub);
      return sendJson(res, 200, { ok: true }), true;
    }
  }
  const wsRoleItem = pathname.match(/^\/api\/workspaces\/([^/]+)\/roles\/([^/]+)$/);
  if (wsRoleItem && (method === 'PATCH' || method === 'DELETE')) {
    await requireSession(req, ctx, networkGroup);
    const [, wsId, roleId] = wsRoleItem;
    if (method === 'DELETE') {
      await ctx.store.deleteWorkspaceRole(wsId, roleId);
      return sendJson(res, 200, { ok: true }), true;
    }
    const body = parseBody(z.object({ name: z.string().optional(), scopes: z.array(z.string()).optional() }), await readJsonBody(req));
    const role = await ctx.store.updateWorkspaceRole(wsId, roleId, body);
    return sendJson(res, 200, { ok: true, role }), true;
  }
  const wsKeyRotate = pathname.match(/^\/api\/workspaces\/([^/]+)\/keys\/([^/]+)\/rotate$/);
  if (method === 'POST' && wsKeyRotate) {
    await requireSession(req, ctx, networkGroup);
    const [, wsId, keyId] = wsKeyRotate;
    await ctx.store.revokeAccessKey(keyId, wsId);
    const rawKey = `ck_${nanoid(24)}`;
    const newId = `key_${nanoid(10)}`;
    await ctx.store.createAccessKey({
      id: newId,
      workspaceId: wsId,
      name: `rotated-${keyId}`,
      keyHash: sha256Hex(rawKey),
      prefix: rawKey.slice(0, 8),
      scopesJson: '["records:read"]',
      rateLimit: 1000,
      expiresAt: null,
    });
    return sendJson(res, 200, { ok: true, keyId: newId, token: rawKey }), true;
  }

  // ── 4. Projects, Blueprints, Collections, Actions, Permissions, Logic, Drafts & Checkpoints ──
  if (method === 'POST' && pathname === '/api/projects/import') {
    const claims = await requireSession(req, ctx, networkGroup);
    const body = parseBody(z.object({ name: z.string().min(1), division: z.enum(['dapps', 'enterprise', 'govt']).default('dapps'), blueprint: z.record(z.string(), z.unknown()) }), await readJsonBody(req));
    const ws = (await ctx.store.listWorkspacesForUser(claims.sub))[0];
    const importedBlueprint = {
      schemaVersion: '1.0.0',
      types: [], collections: [], identities: [], permissions: [], rules: [],
      actions: [], workflows: [], events: [], views: [], integrations: [], governance: {},
      ...body.blueprint,
    };
    const faults = validateBlueprintDocument(importedBlueprint);
    if (faults.length > 0) {
      throw new ApiError(400, 'BLUEPRINT_SCHEMA_INVALID', `${faults[0].path}: ${faults[0].message}`, faults[0].fix, { faults });
    }
    const bpJson = JSON.stringify(importedBlueprint);
    const proj = await createProjectVersion(ctx, {
      id: `prj_${nanoid(10)}`,
      workspaceId: ws?.id ?? `ws_${claims.sub}`,
      userId: claims.sub,
      division: body.division,
      name: body.name,
      slug: body.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      status: 'active',
      description: '',
      projectType: 'dapp',
      blueprintJson: bpJson,
      blueprintHash: blueprintContentAddress(importedBlueprint),
      blueprintVersion: 1,
      buildStateJson: '{}',
    }, claims.sub, 'Project imported');
    return sendJson(res, 201, { ok: true, project: proj }), true;
  }
  const projItem = pathname.match(/^\/api\/projects\/([^/]+)$/);
  if (projItem && (method === 'PATCH' || method === 'DELETE')) {
    const claims = await requireSession(req, ctx, networkGroup);
    const proj = await getProjectOwned(ctx, projItem[1], claims.sub);
    if (method === 'DELETE') {
      await ctx.store.updateProjectBuildState(proj.id, proj.buildStateJson, 'closed');
      return sendJson(res, 200, { ok: true, deleted: true }), true;
    }
    const body = parseBody(z.object({ name: z.string().min(1).max(120) }), await readJsonBody(req));
    await ctx.store.setStateJson(`proj_meta:${proj.id}`, body);
    return sendJson(res, 200, { ok: true, project: { ...proj, name: body.name } }), true;
  }
  const projSimple = pathname.match(/^\/api\/projects\/([^/]+)\/(duplicate|reopen|permissions|logic|draft|checkpoints|export|validation|history|collections|actions)$/);
  if (projSimple) {
    const claims = await requireSession(req, ctx, networkGroup);
    const [, projId, sub] = projSimple;
    const proj = await getProjectOwned(ctx, projId, claims.sub);
    const bp = JSON.parse(proj.blueprintJson || '{}') as Record<string, unknown>;
    if (sub === 'duplicate' && method === 'POST') {
      const copy = await createProjectVersion(ctx, {
        id: `prj_${nanoid(10)}`,
        workspaceId: proj.workspaceId,
        userId: claims.sub,
        division: proj.division,
        name: `${proj.name} Copy`,
        slug: `${proj.slug}-copy-${nanoid(4)}`,
        status: 'active',
        description: proj.description,
        projectType: proj.projectType,
        blueprintJson: proj.blueprintJson,
        blueprintHash: proj.blueprintHash,
        blueprintVersion: 1,
        buildStateJson: proj.buildStateJson,
      }, claims.sub, 'Project duplicated');
      return sendJson(res, 201, { ok: true, project: copy }), true;
    }
    if (sub === 'reopen' && method === 'POST') {
      await ctx.store.setStateJson(`proj_reopened:${proj.id}`, { reopenedAt: new Date().toISOString() });
      return sendJson(res, 200, { ok: true, status: 'active' }), true;
    }
    if (sub === 'collections') {
      const cols = Array.isArray(bp.collections) ? bp.collections : [];
      if (method === 'GET') return sendJson(res, 200, { ok: true, collections: cols }), true;
      if (method === 'POST') {
        const body = parseBody(z.object({ expectedVersion: z.number().int().min(1), name: z.string().min(1), personalData: z.boolean().default(false) }), await readJsonBody(req));
        const { expectedVersion, ...collection } = body;
        const nextJson = JSON.stringify({ ...bp, collections: [...cols, collection] });
        await saveProjectMutation(ctx, proj, nextJson, claims.sub, 'Collection added', expectedVersion);
        return sendJson(res, 201, { ok: true, collection }), true;
      }
    }
    if (sub === 'actions') {
      const acts = Array.isArray(bp.actions) ? bp.actions : [];
      if (method === 'GET') return sendJson(res, 200, { ok: true, actions: acts }), true;
      if (method === 'POST') {
        const body = parseBody(z.object({ expectedVersion: z.number().int().min(1), name: z.string().min(1), writes: z.array(z.string()).default([]), transactionClass: z.string().default('routine') }), await readJsonBody(req));
        const { expectedVersion, ...action } = body;
        const nextJson = JSON.stringify({ ...bp, actions: [...acts, action] });
        await saveProjectMutation(ctx, proj, nextJson, claims.sub, 'Action added', expectedVersion);
        return sendJson(res, 201, { ok: true, action }), true;
      }
    }
    if (sub === 'permissions') {
      if (method === 'GET') return sendJson(res, 200, { ok: true, permissions: bp.permissions ?? [] }), true;
      if (method === 'PUT') {
        const body = parseBody(z.object({ expectedVersion: z.number().int().min(1), permissions: z.array(z.unknown()) }), await readJsonBody(req));
        const nextJson = JSON.stringify({ ...bp, permissions: body.permissions });
        await saveProjectMutation(ctx, proj, nextJson, claims.sub, 'Permissions changed', body.expectedVersion);
        return sendJson(res, 200, { ok: true, permissions: body.permissions }), true;
      }
    }
    if (sub === 'logic') {
      if (method === 'GET') return sendJson(res, 200, { ok: true, logic: await ctx.store.getProjectLogic(proj.id) }), true;
      if (method === 'PUT') {
        const body = parseBody(z.object({ flows: z.array(z.unknown()) }), await readJsonBody(req));
        await ctx.store.upsertProjectLogic(proj.id, body.flows);
        return sendJson(res, 200, { ok: true, logic: body.flows }), true;
      }
    }
    if (sub === 'draft') {
      if (method === 'GET') return sendJson(res, 200, { ok: true, draft: await ctx.store.getProjectDraft(proj.id), version: proj.blueprintVersion }), true;
      if (method === 'PUT') {
        const body = parseBody(z.object({ step: z.number().int().nonnegative(), payload: z.unknown(), expectedVersion: z.number().int().nonnegative() }), await readJsonBody(req));
        if (body.expectedVersion !== proj.blueprintVersion) {
          throw new ApiError(
            409,
            'STALE_BLUEPRINT_VERSION',
            `The Blueprint changed to version ${proj.blueprintVersion} while you were editing version ${body.expectedVersion}.`,
            `Reload version ${proj.blueprintVersion} and reapply your change.`
          );
        }
        await ctx.store.upsertProjectDraft(proj.id, body);
        return sendJson(res, 200, { ok: true, draft: body, version: proj.blueprintVersion }), true;
      }
      if (method === 'DELETE') {
        await ctx.store.upsertProjectDraft(proj.id, null);
        return sendJson(res, 200, { ok: true }), true;
      }
    }
    if (sub === 'checkpoints' && method === 'POST') {
      const body = parseBody(z.object({ label: z.string().min(1) }), await readJsonBody(req));
      const cpId = `cp_${nanoid(8)}`;
      await ctx.store.createCheckpoint({
        id: cpId,
        projectId: proj.id,
        label: body.label,
        contentAddress: proj.blueprintHash,
        blueprintJson: proj.blueprintJson,
        patchJson: '{}',
        cause: 'manual',
        authorId: claims.sub,
        authorKind: 'user',
      });
      return sendJson(res, 201, { ok: true, checkpoint: { id: cpId, label: body.label } }), true;
    }
    if (sub === 'export' && method === 'GET') return sendJson(res, 200, { ok: true, name: proj.name, division: proj.division, blueprint: bp }), true;
    if (sub === 'validation' && method === 'GET') {
      const compiled = compileBlueprint(bp);
      return sendJson(res, 200, { ok: compiled.diagnostics.length === 0, diagnostics: compiled.diagnostics }), true;
    }
    if (sub === 'history' && method === 'GET') return sendJson(res, 200, { ok: true, version: proj.blueprintVersion, checkpoints: await ctx.store.listCheckpoints(proj.id) }), true;
  }
  const projNamedItem = pathname.match(/^\/api\/projects\/([^/]+)\/(collections|actions)\/([^/]+)$/);
  if (projNamedItem && (method === 'PATCH' || method === 'DELETE')) {
    const claims = await requireSession(req, ctx, networkGroup);
    const [, projId, kind, itemName] = projNamedItem;
    const proj = await getProjectOwned(ctx, projId, claims.sub);
    const bp = JSON.parse(proj.blueprintJson || '{}') as Record<string, Array<Record<string, unknown>>>;
    const arr = Array.isArray(bp[kind]) ? bp[kind] : [];
    if (method === 'DELETE') {
      const { expectedVersion } = parseBody(z.object({ expectedVersion: z.number().int().min(1) }), await readJsonBody(req));
      const nextJson = JSON.stringify({ ...bp, [kind]: arr.filter((x) => x.name !== itemName) });
      await saveProjectMutation(ctx, proj, nextJson, claims.sub, `${kind} removed`, expectedVersion);
      return sendJson(res, 200, { ok: true }), true;
    }
    const body = parseBody(z.object({ expectedVersion: z.number().int().min(1) }).catchall(z.unknown()), await readJsonBody(req));
    const { expectedVersion, ...changes } = body;
    const next = arr.map((x) => (x.name === itemName ? { ...x, ...changes } : x));
    const nextJson = JSON.stringify({ ...bp, [kind]: next });
    await saveProjectMutation(ctx, proj, nextJson, claims.sub, `${kind} changed`, expectedVersion);
    return sendJson(res, 200, { ok: true }), true;
  }
  const cpItem = pathname.match(/^\/api\/projects\/([^/]+)\/checkpoints\/([^/]+)(\/diff)?$/);
  if (cpItem) {
    const claims = await requireSession(req, ctx, networkGroup);
    const [, projId, cpId, diff] = cpItem;
    const proj = await getProjectOwned(ctx, projId, claims.sub);
    if (method === 'DELETE' && !diff) {
      throw new ApiError(
        405,
        'CHECKPOINT_IMMUTABLE',
        'Checkpoints are renamed and never deleted.',
        'Use PATCH to rename a checkpoint instead.'
      );
    }
    if (method === 'GET' && diff) {
      const cps = await ctx.store.listCheckpoints(proj.id);
      const cp = cps.find((c) => c.id === cpId);
      return sendJson(res, 200, { ok: true, changed: cp ? cp.blueprintJson !== proj.blueprintJson : false }), true;
    }
  }

  // ── 5. Templates, Presets & Studio Tracks ───────────────────────────────────
  if (method === 'GET' && pathname === '/api/templates') {
    const division = url.searchParams.get('division');
    const templates = division
      ? [...TEMPLATES].sort((a, b) => (a.division === division ? 0 : 1) - (b.division === division ? 0 : 1))
      : TEMPLATES;
    return sendJson(res, 200, { ok: true, templates }), true;
  }
  const tplMatch = pathname.match(/^\/api\/templates\/([^/]+)(\/instantiate)?$/);
  if (tplMatch) {
    const [, tplId, inst] = tplMatch;
    if (method === 'POST' && inst) {
      const claims = await requireSession(req, ctx, networkGroup);
      if (GATED_TEMPLATE_IDS.has(tplId) && !claims.isOperator) {
        const lifted = (await ctx.store.getStateJson<string[]>(`lifted_template_gates:${claims.sub}`)) ?? [];
        if (!lifted.includes(tplId)) {
          throw new ApiError(403, 'TEMPLATE_GATED', `Template "${tplId}" is held behind a sales conversation and cannot be opened until the gate is lifted.`, 'Contact Cerulea sales or have an operator lift the template gate.');
        }
      }
    }
    const tpl = TEMPLATES.find((t) => t.id === tplId);
    if (!tpl) throw new ApiError(404, 'TEMPLATE_NOT_FOUND', 'Template not found.', 'Check template ID.');
    if (method === 'GET' && !inst) return sendJson(res, 200, { ok: true, template: tpl }), true;
    if (method === 'POST' && inst) {
      const claims = await requireSession(req, ctx, networkGroup);
      if ((tpl as { gated?: boolean }).gated && !claims.isOperator) {
        const lifted = (await ctx.store.getStateJson<string[]>(`lifted_template_gates:${claims.sub}`)) ?? [];
        if (!lifted.includes(tplId)) {
          throw new ApiError(403, 'TEMPLATE_GATED', `Template "${tplId}" is held behind a sales conversation and cannot be opened until the gate is lifted.`, 'Contact Cerulea sales or have an operator lift the template gate.');
        }
      }
      const ws = (await ctx.store.listWorkspacesForUser(claims.sub))[0];
      const govTpl = GOVERNMENT_TEMPLATES.find((g) => g.id === tpl.id);
      const templateBlueprint = govTpl
        ? buildGovernmentTemplateBlueprint(govTpl)
        : {
            schemaVersion: '1.0.0',
            types: [],
            collections: tpl.collections.map((name) => ({ name })),
            identities: [], permissions: [], rules: [],
            actions: tpl.actions.map((name) => ({ name })),
            workflows: [], events: [], views: [], integrations: [], governance: {},
          };
      const templateFaults = validateBlueprintDocument(templateBlueprint);
      if (templateFaults.length > 0) {
        throw new ApiError(400, 'BLUEPRINT_SCHEMA_INVALID', `${templateFaults[0].path}: ${templateFaults[0].message}`, templateFaults[0].fix, { faults: templateFaults });
      }
      const bpJson = JSON.stringify(templateBlueprint);
      const proj = await createProjectVersion(ctx, {
        id: `prj_${nanoid(10)}`,
        workspaceId: ws?.id ?? `ws_${claims.sub}`,
        userId: claims.sub,
        division: tpl.division as 'dapps' | 'enterprise' | 'govt',
        name: tpl.name,
        slug: `${tpl.id}-${nanoid(4)}`,
        status: 'active',
        description: '',
        projectType: tpl.division === 'dapps' ? 'dapp' : 'blockchain',
        blueprintJson: bpJson,
        blueprintHash: blueprintContentAddress(JSON.parse(bpJson)),
        blueprintVersion: 1,
        buildStateJson: '{}',
      }, claims.sub, 'Template instantiated');
      return sendJson(res, 201, { ok: true, project: proj }), true;
    }
  }
  if (method === 'GET' && pathname === '/api/presets/modules') {
    const division = url.searchParams.get('division');
    const modules = division
      ? MODULE_PRESETS.filter((m) => {
          const modDiv = (m as { division?: string }).division;
          return !modDiv || modDiv === 'shared' || modDiv === division;
        }).sort((a, b) => {
          const aMatch = (a as { division?: string }).division === division ? 0 : 1;
          const bMatch = (b as { division?: string }).division === division ? 0 : 1;
          return aMatch - bMatch;
        })
      : MODULE_PRESETS;
    return sendJson(res, 200, { ok: true, modules }), true;
  }
  const modMatch = pathname.match(/^\/api\/presets\/modules\/([^/]+)$/);
  if (method === 'GET' && modMatch) {
    const m = MODULE_PRESETS.find((x) => x.id === modMatch[1]);
    if (!m) throw new ApiError(404, 'MODULE_NOT_FOUND', 'Module preset not found.', 'Check module preset ID.');
    return sendJson(res, 200, { ok: true, module: m }), true;
  }
  if (method === 'GET' && pathname === '/api/presets/dcf-profiles') return sendJson(res, 200, { ok: true, profiles: DCF_PROFILES }), true;
  if (method === 'POST' && pathname === '/api/presets/dcf-profiles/solve') {
    const body = parseBody(
      z.object({
        finalityPriority: z.string().default('balanced'),
        validatorCount: z.number().int().min(1).default(4),
      }),
      await readJsonBody(req)
    );
    const inspection = inspectPoint({
      validatorCount: body.validatorCount,
      toleratedFailures: maxFaulty(body.validatorCount),
      routinePercent: 51,
      constitutionalPercent: 90,
      partitionChoice: 'HaltToStayConsistent',
      partitionChoiceStated: true,
    });
    if (!inspection.ok) {
      throw new ApiError(400, 'DCF_LIMIT_BREACH', inspection.message, 'Use at least 4 validators.');
    }
    const candidates = solveDcfProfiles({
      confirmation: body.finalityPriority === 'speed' ? 'InstantConfirmation' : 'MaximumCertainty',
      operators: body.validatorCount <= 6 ? 'SingleOrganisation' : body.validatorCount <= 20 ? 'SeveralOrganisations' : 'ManyOrganisations',
      errorCost: 'Expensive',
      split: 'HaltToStayConsistent',
      retention: 'SeveralYears',
    });
    return sendJson(res, 200, { ok: true, recommended: candidates[0], candidates }), true;
  }
  if (method === 'GET' && pathname === '/api/presets/tracks') return sendJson(res, 200, { ok: true, tracks: ['Web3 & Dapps', 'Supply & Trade', 'Finance & Treasury', 'Public Sector'] }), true;
  if (method === 'GET' && pathname === '/api/presets/logic-palette') return sendJson(res, 200, { ok: true, blocks: ['requireRole', 'requireField', 'emitEvent', 'writeCollection', 'callWebhook'] }), true;
  if (method === 'GET' && pathname === '/api/presets/currencies') return sendJson(res, 200, { ok: true, currencies: ['USD', 'EUR', 'GBP', 'INR', 'USDC'] }), true;

  // ── 6. Compiler & Codegen ───────────────────────────────────────────────────
  if (method === 'GET' && pathname === '/api/compiler/stages') {
    return sendJson(res, 200, { ok: true, stages: ['parse', 'validate', 'ir', 'storage', 'actions', 'surface', 'bundle'] }), true;
  }
  const compMatch = pathname.match(/^\/api\/compiler\/(validate|diff|gas-estimate|security-scan|export-contracts|export-client|accessibility-gate)$/);
  if (method === 'POST' && compMatch) {
    await requireSession(req, ctx, networkGroup);
    const sub = compMatch[1];
    const raw = (await readJsonBody(req)) as Record<string, unknown>;
    if (sub === 'accessibility-gate') {
      const html = String(raw.html ?? '<html><body><main>ok</main></body></html>');
      return sendJson(res, 200, { ok: true, report: runAccessibilityGate(html) }), true;
    }
    const compiled = compileBlueprint((raw.blueprint ?? raw) as Record<string, unknown>);
    if (sub === 'validate') return sendJson(res, 200, { ok: compiled.diagnostics.length === 0, diagnostics: compiled.diagnostics }), true;
    if (sub === 'diff') {
      const prev = raw.previousBlueprint ? compileBlueprint(raw.previousBlueprint as Record<string, unknown>) : null;
      const prevNames = new Set((prev?.accessManifests ?? []).map((m) => m.action));
      const currNames = new Set(compiled.accessManifests.map((m) => m.action));
      const added = [...currNames].filter((n) => !prevNames.has(n));
      const removed = [...prevNames].filter((n) => !currNames.has(n));
      return sendJson(res, 200, { ok: true, changes: added.length + removed.length, added, removed }), true;
    }
    if (sub === 'gas-estimate') {
      const totalReads = compiled.accessManifests.reduce((acc, m) => acc + m.reads.length, 0);
      const totalWrites = compiled.accessManifests.reduce((acc, m) => acc + m.writes.length, 0);
      const estimatedWeight = compiled.accessManifests.length * 15_000 + totalReads * 2_000 + totalWrites * 5_000;
      return sendJson(res, 200, { ok: true, estimatedWeight, estimatedFeeUnits: 0, actionCount: compiled.accessManifests.length }), true;
    }
    if (sub === 'security-scan') {
      const findings = compiled.diagnostics
        .filter((d) => d.severity === 'error' || d.code.includes('PERM') || d.code.includes('PRIVACY') || d.code.includes('LOOP'))
        .map((d) => ({ code: d.code, severity: d.severity, message: d.message, fix: d.fix }));
      return sendJson(res, 200, { ok: true, findings, passed: findings.length === 0 }), true;
    }
    if (sub === 'export-contracts') {
      const bpObj = (raw.blueprint ?? raw) as { collections?: Array<{ name?: string }>; actions?: Array<{ name?: string }> };
      const colNames = (bpObj.collections ?? []).map((c) => c.name || 'record');
      const actNames = (bpObj.actions ?? []).map((a) => a.name || 'action');
      const rustSrc = [
        '// Generated Cerulea Blueprint Contract Crate',
        `pub const COLLECTIONS: &[&str] = &[${colNames.map((n) => JSON.stringify(n)).join(', ')}];`,
        `pub const ACTIONS: &[&str] = &[${actNames.map((n) => JSON.stringify(n)).join(', ')}];`,
      ].join('\n');
      return sendJson(res, 200, { ok: true, files: [{ path: 'lib.rs', content: rustSrc }] }), true;
    }
    const bpSdk = (raw.blueprint ?? raw) as { actions?: Array<{ name?: string }> };
    const sdkMethods = (bpSdk.actions ?? [])
      .map((a) => `  async ${String(a.name || 'run').replace(/[^a-zA-Z0-9_]/g, '_')}(payload: Record<string, unknown>) { return this.callAction('${String(a.name || 'run')}', payload); }`)
      .join('\n');
    return sendJson(res, 200, {
      ok: true,
      file: 'cerulea-sdk.ts',
      content: `export class CeruleaClient {\n  constructor(private readonly baseUrl: string, private readonly apiKey: string) {}\n  private async callAction(action: string, payload: Record<string, unknown>) {\n    const res = await fetch(\`\${this.baseUrl}/actions/\${action}\`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Cerulea-Key': this.apiKey }, body: JSON.stringify(payload) });\n    return res.json();\n  }\n${sdkMethods}\n}`,
    }), true;
  }

  // ── 7. Deployments, Nodes, Validators, Snapshots & Rollbacks ────────────────
  const depItem = pathname.match(/^\/api\/deployments\/([^/]+)$/);
  if (depItem && (method === 'PATCH' || method === 'DELETE')) {
    await requireSession(req, ctx, networkGroup);
    const dep = await getDep(ctx, depItem[1]);
    if (method === 'DELETE') {
      await ctx.store.setStateJson(`dep_deleted:${dep.id}`, true);
      return sendJson(res, 200, { ok: true, deleted: true }), true;
    }
    const body = parseBody(z.object({ label: z.string().optional() }), await readJsonBody(req));
    await ctx.store.setStateJson(`dep_meta:${dep.id}`, body);
    return sendJson(res, 200, { ok: true, deployment: dep, meta: body }), true;
  }
  const depAction = pathname.match(/^\/api\/deployments\/([^/]+)\/(pause|resume|rollback|upgrade|logs|metrics|events|nodes|validators|snapshots|migrations|genesis)$/);
  if (depAction) {
    const claims = await requireSession(req, ctx, networkGroup);
    const [, depId, sub] = depAction;
    const dep = await getDep(ctx, depId);
    if (sub === 'pause' && method === 'POST') {
      ctx.licensing.suspendDeployment(dep.id);
      return sendJson(res, 200, { ok: true, status: 'paused' }), true;
    }
    if (sub === 'resume' && method === 'POST') {
      ctx.licensing.resumeDeployment(dep.id);
      return sendJson(res, 200, { ok: true, status: 'active' }), true;
    }
    if ((sub === 'rollback' || sub === 'upgrade') && method === 'POST') {
      const raw = await readJsonBody(req).catch(() => ({}));
      const body = (raw && typeof raw === 'object' ? raw : {}) as { targetVersion?: string; rollbackWindowMillis?: number };
      if (sub === 'rollback') {
        const hist = (await ctx.store.getStateJson<Array<{ direction?: string; rollbackDeadline?: string }>>(`dep_version_history:${dep.id}`)) ?? [];
        const latestUpgrade = hist.find((m) => m.direction === 'upgrade' && m.rollbackDeadline);
        if (latestUpgrade?.rollbackDeadline) {
          const deadlineMs = Date.parse(latestUpgrade.rollbackDeadline);
          if (Number.isFinite(deadlineMs) && Date.now() > deadlineMs) {
            throw new ApiError(
              409,
              'WINDOW_CLOSED',
              'The rollback window has closed for the latest migration.',
              'Plan a new forward migration to change the deployed version.'
            );
          }
        }
      }
      if (body.targetVersion) {
        const transition = await runVersionTransition({
          store: ctx.store,
          deployment: dep,
          toVersion: body.targetVersion,
          direction: sub === 'upgrade' ? 'upgrade' : 'downgrade',
          actorId: claims.sub,
          rollbackWindowMillis: body.rollbackWindowMillis,
        });
        return sendJson(res, 200, { ok: true, deploymentId: dep.id, action: sub, transition }), true;
      }
      const snaps = (await ctx.store.getStateJson<Array<{ id: string; blueprintHash?: string; createdAt: string }>>(`dep_snaps:${dep.id}`)) ?? [];
      const targetSnap = sub === 'rollback' ? snaps[snaps.length - 1] ?? null : null;
      const now = new Date().toISOString();
      await ctx.store.writeAuditEvent({
        id: `aud_${nanoid(12)}`,
        actorId: claims.sub,
        workspaceId: dep.workspaceId,
        projectId: dep.projectId,
        action: `deployment.${sub}`,
        outcome: 'success',
        networkAddress: networkGroup,
        detailsJson: JSON.stringify({ deploymentId: dep.id, snapshotId: targetSnap?.id ?? null }),
      });
      return sendJson(res, 200, { ok: true, deploymentId: dep.id, action: sub, restoredSnapshotId: targetSnap?.id ?? null, completedAt: now }), true;
    }
    if (sub === 'logs' && method === 'GET') {
      const runtimeLogs = ctx.telemetry?.getLogs(dep.id) ?? [];
      const auditEvents = (await ctx.store.listAuditEvents(100)).filter((e) => {
        if (e.workspaceId !== dep.workspaceId) return false;
        try {
          const details = JSON.parse(e.detailsJson || '{}') as { deploymentId?: string };
          return details.deploymentId === dep.id;
        } catch {
          return e.detailsJson.includes(dep.id);
        }
      });
      const logs = [
        ...runtimeLogs.map((l) => ({ level: l.level, source: l.source, msg: l.message, timestamp: l.timestamp })),
        ...auditEvents.map((e) => ({ level: e.outcome === 'success' ? 'info' : 'warn', source: 'audit', msg: `${e.action}: ${e.outcome}`, timestamp: e.createdAt })),
      ];
      return sendJson(res, 200, { ok: true, logs }), true;
    }
    if (sub === 'metrics' && method === 'GET') return sendJson(res, 200, { ok: true, metrics: { samples: ctx.telemetry?.getSamples(dep.id).length ?? 0 } }), true;
    if (sub === 'events' && method === 'GET') return sendJson(res, 200, { ok: true, events: await ctx.store.listAuditEvents(25) }), true;
    if (sub === 'nodes') {
      const nodes = (await ctx.store.getStateJson<Array<{ id: string; role: string }>>(`dep_nodes:${dep.id}`)) ?? [{ id: 'node_1', role: 'rpc' }];
      if (method === 'GET') return sendJson(res, 200, { ok: true, nodes }), true;
      if (method === 'POST') {
        const body = parseBody(z.object({ role: z.string().default('rpc') }), await readJsonBody(req));
        const node = { id: `node_${nanoid(6)}`, role: body.role };
        await ctx.store.setStateJson(`dep_nodes:${dep.id}`, [...nodes, node]);
        return sendJson(res, 201, { ok: true, node }), true;
      }
    }
    if (sub === 'validators') {
      const vals = (await ctx.store.getStateJson<Array<{ id: string; pubKey: string }>>(`dep_vals:${dep.id}`)) ?? [];
      if (method === 'GET') return sendJson(res, 200, { ok: true, validators: vals }), true;
      if (method === 'POST') {
        const body = parseBody(z.object({ pubKey: z.string().min(4) }), await readJsonBody(req));
        const v = { id: `val_${nanoid(6)}`, pubKey: body.pubKey };
        await ctx.store.setStateJson(`dep_vals:${dep.id}`, [...vals, v]);
        return sendJson(res, 201, { ok: true, validator: v }), true;
      }
    }
    if (sub === 'snapshots') {
      const snaps = (await ctx.store.getStateJson<Array<{ id: string; digest: string; encryptedAtRest?: boolean; recordCount: number; createdAt: string }>>(`dep_snaps:${dep.id}`)) ?? [];
      if (method === 'GET') return sendJson(res, 200, { ok: true, snapshots: snaps }), true;
      if (method === 'POST') {
        const s = await runEncryptedBackupSnapshot({
          store: ctx.store,
          objects: ctx.drivers.objects,
          deployment: dep,
          keyEncryptionKey: ctx.config.keyEncryptionKey,
        });
        return sendJson(res, 201, { ok: true, snapshot: s }), true;
      }
    }
    if (sub === 'migrations' && method === 'GET') {
      const hist = (await ctx.store.getStateJson<Array<Record<string, unknown>>>(`dep_version_history:${dep.id}`)) ?? [];
      const nowMs = Date.now();
      const migrations = hist.map((m) => {
        const deadlineRaw = typeof m.rollbackDeadline === 'string' ? m.rollbackDeadline : undefined;
        const deadlineMs = deadlineRaw ? Date.parse(deadlineRaw) : NaN;
        const rollbackWindowState = Number.isFinite(deadlineMs)
          ? nowMs <= deadlineMs
            ? 'open'
            : 'closed'
          : undefined;
        return {
          ...m,
          ...(rollbackWindowState ? { rollbackWindowState } : {}),
        };
      });
      return sendJson(res, 200, { ok: true, migrations }), true;
    }
    if (sub === 'genesis' && method === 'GET') return sendJson(res, 200, { ok: true, deploymentId: dep.id, chainId: `cerulea-${dep.id}` }), true;
  }
  const depNodeDel = pathname.match(/^\/api\/deployments\/([^/]+)\/nodes\/([^/]+)$/);
  if (method === 'DELETE' && depNodeDel) {
    await requireSession(req, ctx, networkGroup);
    const [, depId, nodeId] = depNodeDel;
    const nodes = (await ctx.store.getStateJson<Array<{ id: string; role: string }>>(`dep_nodes:${depId}`)) ?? [];
    await ctx.store.setStateJson(`dep_nodes:${depId}`, nodes.filter((n) => n.id !== nodeId));
    return sendJson(res, 200, { ok: true }), true;
  }
  const depSnapRestore = pathname.match(/^\/api\/deployments\/([^/]+)\/snapshots\/([^/]+)\/restore$/);
  if (method === 'POST' && depSnapRestore) {
    const claims = await requireSession(req, ctx, networkGroup);
    const [, depId, snapId] = depSnapRestore;
    const dep = await getDep(ctx, depId);
    const snaps = (await ctx.store.getStateJson<Array<{ id: string; digest: string }>>(`dep_snaps:${dep.id}`)) ?? [];
    const meta = snaps.find((s) => s.id === snapId);
    const buf = await ctx.drivers.objects.get(`snapshots/${dep.id}/${snapId}.json`);
    let restoredRecords = 0;
    if (buf) {
      const actualDigest = sha256Hex(buf.toString('utf8'));
      if (meta?.digest && meta.digest !== actualDigest) {
        throw new ApiError(409, 'SNAPSHOT_DIGEST_MISMATCH', 'Snapshot integrity check failed.', 'Select another verified snapshot.');
      }
      const decryptedJson = decryptSnapshotPayload(buf.toString('utf8'), ctx.config.keyEncryptionKey);
      const parsed = JSON.parse(decryptedJson) as { records?: Array<{ collection: string; recordKey: string; dataJson: string; actorId: string }> };
      for (const r of parsed.records ?? []) {
        await ctx.store.insertDeploymentRecord({
          id: `rec_${nanoid(10)}`,
          deploymentId: dep.id,
          collection: r.collection,
          recordKey: r.recordKey,
          dataJson: r.dataJson,
          actorId: r.actorId || claims.sub,
        });
        restoredRecords++;
      }
    }
    await ctx.store.writeAuditEvent({
      id: `aud_${nanoid(12)}`,
      actorId: claims.sub,
      workspaceId: dep.workspaceId,
      projectId: dep.projectId,
      action: 'deployment.snapshot_restore',
      outcome: 'success',
      networkAddress: networkGroup,
      detailsJson: JSON.stringify({ snapshotId: snapId, restoredRecords }),
    });
    return sendJson(res, 200, { ok: true, deploymentId: dep.id, snapshotId: snapId, restored: true, restoredRecords }), true;
  }

  // ── 8. Billing, Payment Methods, Tax & Licensing ────────────────────────────
  const invSingle = pathname.match(/^\/api\/billing\/invoices\/([^/]+)$/);
  if (method === 'GET' && invSingle) {
    const claims = await requireSession(req, ctx, networkGroup);
    const ws = (await ctx.store.listWorkspacesForUser(claims.sub))[0];
    const inv = (await ctx.payments.listInvoices(ws?.id ?? '')).find((i) => i.id === invSingle[1]);
    return sendJson(res, 200, { ok: true, invoice: inv ?? null }), true;
  }
  if (pathname === '/api/billing/payment-methods') {
    const claims = await requireSession(req, ctx, networkGroup);
    if (method === 'GET') return sendJson(res, 200, { ok: true, paymentMethods: await ctx.store.listPaymentMethods(claims.sub) }), true;
    if (method === 'POST') {
      const body = parseBody(z.object({ brand: z.string().default('visa'), last4: z.string().length(4) }), await readJsonBody(req));
      const pm = { id: `pm_${nanoid(8)}`, brand: body.brand, last4: body.last4 };
      await ctx.store.createPaymentMethod({ ...pm, userId: claims.sub });
      return sendJson(res, 201, { ok: true, paymentMethod: pm }), true;
    }
  }
  const pmDel = pathname.match(/^\/api\/billing\/payment-methods\/([^/]+)$/);
  if (method === 'DELETE' && pmDel) {
    const claims = await requireSession(req, ctx, networkGroup);
    await ctx.store.deletePaymentMethod(claims.sub, pmDel[1]);
    return sendJson(res, 200, { ok: true }), true;
  }
  if (method === 'POST' && pathname === '/api/billing/preview-proration') {
    await requireSession(req, ctx, networkGroup);
    const body = parseBody(z.object({ targetTierId: z.string() }), await readJsonBody(req));
    const tier = CATALOGUE_TIERS.find((t) => t.id === body.targetTierId);
    return sendJson(res, 200, { ok: true, targetTierId: body.targetTierId, estimatedDueUsd: tier?.priceUsd ?? 0 }), true;
  }
  if (method === 'POST' && pathname === '/api/billing/dunning/run') {
    await requireSession(req, ctx, networkGroup);
    const body = parseBody(z.object({ workspaceId: z.string(), overdueDays: z.number().int().min(0) }), await readJsonBody(req));
    return sendJson(res, 200, { ok: true, subscription: ctx.payments.runDunningStep(body.workspaceId, body.overdueDays) }), true;
  }
  if (method === 'GET' && pathname === '/api/billing/tax-estimate') {
    await requireSession(req, ctx, networkGroup);
    const amount = Number(url.searchParams.get('amountUsd') ?? '0');
    return sendJson(res, 200, { ok: true, amountUsd: amount, estimatedTaxUsd: Number((amount * 0.18).toFixed(2)) }), true;
  }
  if (method === 'GET' && pathname === '/api/billing/add-ons') {
    return sendJson(res, 200, { ok: true, addOns: CATALOGUE_ADDONS }), true;
  }
  if (method === 'POST' && pathname === '/api/licensing/usage') {
    await requireSession(req, ctx, networkGroup);
    const body = parseBody(z.object({ workspaceId: z.string(), transactions: z.number().int().optional(), requests: z.number().int().optional() }), await readJsonBody(req));
    return sendJson(res, 200, { ok: true, usage: ctx.licensing.recordUsage(body.workspaceId, body) }), true;
  }
  if (method === 'GET' && pathname === '/api/licensing/attestations') {
    const claims = await requireSession(req, ctx, networkGroup);
    return sendJson(res, 200, { ok: true, attestations: (await ctx.store.getStateJson(`lic_atts:${claims.sub}`)) ?? [] }), true;
  }
  if (method === 'POST' && pathname === '/api/licensing/attestations/verify') {
    const body = parseBody(z.object({ publicKeyHex: z.string(), signatureHex: z.string(), payload: z.record(z.string(), z.unknown()) }), await readJsonBody(req));
    const pubDer = Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(body.publicKeyHex, 'hex')]);
    const ok = crypto.verify(null, Buffer.from(JSON.stringify(body.payload)), crypto.createPublicKey({ key: pubDer, format: 'der', type: 'spki' }), Buffer.from(body.signatureHex, 'hex'));
    return sendJson(res, 200, { ok: true, valid: ok }), true;
  }
  const licDep = pathname.match(/^\/api\/licensing\/deployments\/([^/]+)\/(suspend|resume|status)$/);
  if (licDep) {
    await requireSession(req, ctx, networkGroup);
    const [, depId, act] = licDep;
    if (act === 'suspend' && method === 'POST') {
      ctx.licensing.suspendDeployment(depId);
      return sendJson(res, 200, { ok: true, suspended: true }), true;
    }
    if (act === 'resume' && method === 'POST') {
      ctx.licensing.resumeDeployment(depId);
      return sendJson(res, 200, { ok: true, suspended: false }), true;
    }
    if (act === 'status' && method === 'GET') {
      return sendJson(res, 200, { ok: true, deploymentId: depId, suspended: await ctx.licensing.isSuspendedAsync(depId) }), true;
    }
  }

  // ── 9. Relayer, Integrations & Drivers ──────────────────────────────────────
  if (method === 'GET' && pathname === '/api/relayer/quotas') {
    await requireSession(req, ctx, networkGroup);
    return sendJson(res, 200, { ok: true, defaults: { tenantQuota: 10_000, accountQuota: 1_000, actionQuota: 5_000 } }), true;
  }
  if (method === 'GET' && pathname === '/api/relayer/receipts') {
    const claims = await requireSession(req, ctx, networkGroup);
    return sendJson(res, 200, { ok: true, receipts: (await ctx.store.getStateJson(`rel_receipts:${claims.sub}`)) ?? [] }), true;
  }
  const relRec = pathname.match(/^\/api\/relayer\/receipts\/([^/]+)$/);
  if (method === 'GET' && relRec) {
    await requireSession(req, ctx, networkGroup);
    const receipt = await ctx.store.getStateJson(`rel_receipt:${relRec[1]}`);
    return sendJson(res, 200, { ok: true, txHash: relRec[1], status: 'confirmed', receipt: receipt ?? null }), true;
  }
  if (method === 'POST' && pathname === '/api/relayer/estimate') {
    await requireSession(req, ctx, networkGroup);
    return sendJson(res, 200, { ok: true, sponsoredFeeUsd: 0.01 }), true;
  }
  if (method === 'GET' && pathname === '/api/relayer/sponsor-keys') {
    await requireSession(req, ctx, networkGroup);
    const k = await ctx.drivers.custody.ensureKey('sponsor_default');
    return sendJson(res, 200, { ok: true, keys: [k.publicKeyHex] }), true;
  }
  if (method === 'POST' && pathname === '/api/relayer/sponsor-keys/rotate') {
    await requireSession(req, ctx, networkGroup);
    const k = await ctx.drivers.custody.ensureKey(`sponsor_${nanoid(6)}`);
    return sendJson(res, 200, { ok: true, publicKeyHex: k.publicKeyHex }), true;
  }
  if (method === 'GET' && pathname === '/api/integrations/categories') {
    return sendJson(res, 200, { ok: true, categories: ['Payments', 'Auth', 'Communication', 'Storage', 'Data', 'Analytics', 'Webhooks'] }), true;
  }
  const intProv = pathname.match(/^\/api\/integrations\/providers\/([^/]+)$/);
  if (method === 'GET' && intProv) {
    return sendJson(res, 200, { ok: true, provider: { id: intProv[1], ready: true } }), true;
  }
  if (method === 'POST' && pathname === '/api/integrations/recipes/validate') {
    await requireSession(req, ctx, networkGroup);
    const body = parseBody(z.object({ providerId: z.string().min(1), config: z.record(z.string(), z.unknown()).default({}) }), await readJsonBody(req));
    const hasEmpty = Object.entries(body.config).filter(([, v]) => typeof v === 'string' && v.trim() === '').map(([k]) => k);
    return sendJson(res, 200, { ok: true, providerId: body.providerId, valid: hasEmpty.length === 0, missingFields: hasEmpty }), true;
  }
  if (method === 'GET' && pathname === '/api/drivers/status') {
    await requireSession(req, ctx, networkGroup);
    return sendJson(res, 200, { ok: true, mode: ctx.config.mode, drivers: Object.keys(ctx.drivers) }), true;
  }
  const drvVerify = pathname.match(/^\/api\/drivers\/([^/]+)\/verify$/);
  if (method === 'POST' && drvVerify) {
    await requireSession(req, ctx, networkGroup);
    const name = drvVerify[1];
    if (name === 'queue') {
      const ok = await ctx.queue.ping();
      return sendJson(res, 200, { ok: true, driver: name, verified: ok, result: { integration: 'queue', driver: ctx.queue.driverName, ok } }), true;
    }
    if (name === 'payments') {
      const ok = ctx.payments.driverName === 'local' || Boolean(process.env.CERULEA_STRIPE_SECRET_KEY);
      return sendJson(res, 200, { ok: true, driver: name, verified: ok, result: { integration: 'payments', driver: ctx.payments.driverName, ok } }), true;
    }
    const drvMap = ctx.drivers as unknown as Record<string, { verify?: () => Promise<{ ok: boolean }> }>;
    const drv = drvMap[name];
    if (!drv || typeof drv.verify !== 'function') {
      throw new ApiError(404, 'DRIVER_NOT_FOUND', `Unknown driver '${name}'.`, 'Specify a valid driver name from /api/drivers/status.');
    }
    const result = await drv.verify();
    return sendJson(res, 200, { ok: true, driver: name, verified: result.ok, result }), true;
  }
  if (method === 'GET' && pathname === '/api/queues/stats') {
    await requireSession(req, ctx, networkGroup);
    return sendJson(res, 200, { ok: true, driver: ctx.queue.driverName, healthy: await ctx.queue.ping() }), true;
  }

  // ── 10. Explorer, Support, Operator & AI ────────────────────────────────────
  const defaultRpcClient = ctx.config.chainRpcUrl ? new CeruleaNodeRpcClient(ctx.config.chainRpcUrl) : null;

  if (method === 'GET' && pathname === '/api/explorer/chains') {
    const chains: Array<{ id: string; label: string; kind: 'public' | 'private'; deploymentId?: string; rpcUrl?: string }> = [];
    if (ctx.config.chainRpcUrl) {
      chains.push({ id: 'public', label: 'Public Chain', kind: 'public' });
    }
    try {
      const claims = await requireSession(req, ctx, networkGroup);
      const deps = await ctx.store.listDeployments();
      const seenRpcs = new Set<string>(ctx.config.chainRpcUrl ? [ctx.config.chainRpcUrl.replace(/\/+$/, '')] : []);
      for (const d of deps) {
        if (!claims.isOperator && d.actorId !== claims.sub) continue;
        const proj = await ctx.store.findProjectById(d.projectId);
        if (!proj || (proj.status || '').toLowerCase() === 'closed') continue;
        const spawned = (await ctx.store.getStateJson<Array<{ rpcUrl?: string }>>(`dep_nodes:${d.id}`)) ?? [];
        const liveNode = spawned.find((n) => n.rpcUrl && !seenRpcs.has(n.rpcUrl.replace(/\/+$/, '')));
        if (liveNode?.rpcUrl) {
          seenRpcs.add(liveNode.rpcUrl.replace(/\/+$/, ''));
          chains.push({
            id: d.id,
            label: `${proj.name || d.id} (Private)`,
            kind: 'private',
            deploymentId: d.id,
            rpcUrl: liveNode.rpcUrl,
          });
        }
      }
    } catch {
      // Unauthenticated callers see only the public chain.
    }
    return sendJson(res, 200, { ok: true, chains }), true;
  }

  let rpcClient = defaultRpcClient;
  const requestedDeploymentId = (url.searchParams.get('deploymentId') || '').trim();
  if (pathname.startsWith('/api/explorer/') && requestedDeploymentId && requestedDeploymentId !== 'public') {
    const claims = await requireSession(req, ctx, networkGroup);
    const dep = await ctx.store.findDeploymentById(requestedDeploymentId);
    if (!dep) {
      throw new ApiError(404, 'DEPLOYMENT_NOT_FOUND', 'Private chain deployment not found.', 'Select an active chain in the Explorer network switcher.');
    }
    if (!claims.isOperator && dep.actorId !== claims.sub) {
      throw new ApiError(403, 'PRIVATE_CHAIN_FORBIDDEN', 'You do not have access to this private chain.', 'Sign in with an account belonging to this deployment workspace.');
    }
    const spawned = (await ctx.store.getStateJson<Array<{ rpcUrl?: string }>>(`dep_nodes:${dep.id}`)) ?? [];
    const privateRpcUrl = spawned.find((n) => typeof n.rpcUrl === 'string' && n.rpcUrl.trim())?.rpcUrl;
    if (!privateRpcUrl) {
      throw new ApiError(404, 'PRIVATE_CHAIN_OFFLINE', 'No running RPC endpoint is registered for this private chain.', 'Start the private chain node or select another network.');
    }
    rpcClient = new CeruleaNodeRpcClient(privateRpcUrl);
  }
  if (method === 'GET' && pathname === '/api/explorer/blocks') {
    const qFilter = (url.searchParams.get('q') || '').trim().toLowerCase();
    const matchesBlockQuery = (b: { height: number; hash: string }) =>
      !qFilter || String(b.height) === qFilter || b.hash.toLowerCase().includes(qFilter);
    if (rpcClient) {
      try {
        const recent = await rpcClient.call<Array<{
          number: number;
          hash: string;
          parentHash?: string;
          stateRoot?: string;
          author?: string | null;
          slotRank?: number | null;
          sealedAt?: number | null;
          committee?: Array<{ validator: string }>;
          domainRoots?: string[];
          transactionCount?: number;
          commitWeight?: number | string;
        }>>('cerulea_getRecentBlocks', [25, null], 2000);
        if (Array.isArray(recent) && recent.length > 0) {
          const mapped = recent.map((b) => ({
            height: b.number,
            hash: b.hash,
            parentHash: b.parentHash,
            stateRoot: b.stateRoot,
            author: b.author || 'validator-1',
            slotRank: b.slotRank ?? 1,
            committee: (b.committee ?? []).map((c) => c.validator),
            timestamp: b.sealedAt ? new Date(b.sealedAt).toISOString() : new Date().toISOString(),
            domainRoots: b.domainRoots ?? [],
            txCount: b.transactionCount ?? 0,
            commitWeight: Number(b.commitWeight ?? 100),
          }));
          return sendJson(res, 200, {
            ok: true,
            blocks: mapped.filter(matchesBlockQuery),
          }), true;
        }
        return sendJson(res, 200, { ok: true, blocks: [] }), true;
      } catch { /* node unreachable */ }
    }
    return sendJson(res, 200, { ok: true, blocks: [] }), true;
  }
  const expBlk = pathname.match(/^\/api\/explorer\/blocks\/([^/]+)$/);
  if (method === 'GET' && expBlk) {
    const blkParam = decodeURIComponent(expBlk[1]);
    const indexedBlk = await ctx.store.findExplorerBlock(blkParam);
    if (indexedBlk) {
      return sendJson(res, 200, { ok: true, found: true, ...indexedBlk }), true;
    }
    if (rpcClient) {
      try {
        const blkNum = Number(blkParam);
        if (Number.isInteger(blkNum) && blkNum >= 0) {
          const detail = await rpcClient.call<{
            number: number;
            hash: string;
            parentHash?: string;
            stateRoot?: string;
            author?: string | null;
            slotRank?: number | null;
            sealedAt?: number | null;
            committee?: Array<{ validator: string }>;
            domainRoots?: string[];
            transactionCount?: number;
            commitWeight?: number | string;
          }>('cerulea_getBlockDetail', [blkNum], 2000);
          if (detail && typeof detail.number === 'number') {
            const mapped = {
              height: detail.number,
              hash: detail.hash,
              parentHash: detail.parentHash,
              stateRoot: detail.stateRoot,
              author: detail.author || 'validator-1',
              slotRank: detail.slotRank ?? 1,
              committee: (detail.committee ?? []).map((c) => c.validator),
              timestamp: detail.sealedAt ? new Date(detail.sealedAt).toISOString() : new Date().toISOString(),
              domainRoots: detail.domainRoots ?? [],
              txCount: detail.transactionCount ?? 0,
              commitWeight: Number(detail.commitWeight ?? 100),
            };
            await ctx.store.upsertExplorerBlock(mapped);
            return sendJson(res, 200, { ok: true, found: true, ...mapped }), true;
          }
        }
      } catch { /* fall through */ }
    }
    const deps = await ctx.store.listDeployments();
    const depIdx = Number(blkParam) - 1;
    if (Number.isInteger(depIdx) && depIdx >= 0 && deps[depIdx]) {
      const d = deps[depIdx];
      return sendJson(res, 200, {
        ok: true,
        found: true,
        height: depIdx + 1,
        hash: `0x${sha256Hex(`blk-${d.id}-${d.blueprintHash}`)}`,
        author: 'validator-1',
        slotRank: 1,
        committee: ['validator-1'],
        timestamp: d.updatedAt,
        domainRoots: [d.blueprintHash],
        txCount: 1,
        commitWeight: 100,
      }), true;
    }
    return sendJson(res, 200, { ok: true, found: false, block: null }), true;
  }
  if (method === 'GET' && pathname === '/api/explorer/transactions') {
    const deps = await ctx.store.listDeployments();
    const blockCursor = Number(url.searchParams.get('fromBlock') || 0);
    const limit = Math.min(Math.max(Number(url.searchParams.get('limit') || 25), 1), 100);
    const qFilter = (url.searchParams.get('q') || '').trim().toLowerCase();
    const transactions: Array<Record<string, unknown>> = [];
    const bridgeMessages: Array<Record<string, unknown>> = [];

    if (rpcClient) {
      try {
        const nodeTxs = await rpcClient.call<Array<{
          hash: string;
          blockNumber: number;
          blockHash?: string;
          actor?: string | null;
          action: string;
          class: string;
          domain?: string[];
          status: string;
          events?: string[];
        }>>('cerulea_getRecentTransactions', [limit, blockCursor > 0 ? blockCursor : null], 2000);
        if (Array.isArray(nodeTxs)) {
          for (const tx of nodeTxs) {
            const txObj = {
              hash: tx.hash,
              actor: tx.actor || 'system',
              action: tx.action,
              class: tx.class || 'routine',
              domain: Array.isArray(tx.domain) && tx.domain.length > 0 ? tx.domain.join(', ') : 'system',
              block: tx.blockNumber,
              status: tx.status === 'finalised' ? 'finalized' : tx.status,
              inclusionProof: { stateRoot: tx.blockHash || `0x${sha256Hex(tx.hash)}`, siblings: [] },
              linkedEvents: (tx.events ?? []).map((ev) => ({ event: ev, actor: tx.actor || 'system' })),
              timestamp: new Date().toISOString(),
            };
            transactions.push(txObj);
          }
        }
      } catch { /* fallback to deployment records below */ }
    }
    for (let idx = 0; idx < deps.slice(0, 10).length; idx++) {
      const d = deps[idx];
      const blockNum = idx + 1;
      if (blockCursor > 0 && blockNum > blockCursor) continue;
      const recs = await ctx.store.listDeploymentRecords(d.id, undefined, limit, 0);
      for (const r of recs) {
        const txHash = `0x${sha256Hex(`${r.id}:${r.recordKey}`)}`;
        const txObj = {
          hash: txHash,
          actor: r.actorId,
          action: `${r.collection}.write`,
          class: 'routine',
          domain: r.collection,
          block: blockNum,
          status: 'finalized',
          inclusionProof: { stateRoot: `0x${sha256Hex(r.dataJson)}`, siblings: [] },
          linkedEvents: [{ event: `${r.collection}.recorded`, actor: r.actorId, timestamp: r.createdAt }],
          timestamp: r.createdAt,
        };
        transactions.push(txObj);
        await ctx.store.setStateJson(`explorer_index:tx:${txHash}`, txObj);
      }
      const brg = (await ctx.store.getStateJson<Array<Record<string, unknown>>>(`dep_bridges:${d.id}`)) ?? [];
      for (const m of brg) {
        bridgeMessages.push({
          id: m.id,
          sourceEndpoint: m.sourceEndpoint,
          targetEndpoint: m.targetEndpoint,
          commitment: m.commitment,
          sender: m.sender,
          recipient: m.recipient,
          nonce: m.nonce,
          anchor: m.anchor,
          published: Boolean(m.published),
        });
      }
    }
    const filteredTxs = qFilter
      ? transactions.filter((tx) =>
          String(tx.hash ?? '').toLowerCase().includes(qFilter) ||
          String(tx.actor ?? '').toLowerCase().includes(qFilter) ||
          String(tx.action ?? '').toLowerCase().includes(qFilter)
        )
      : transactions;
    return sendJson(res, 200, {
      ok: true,
      transactions: filteredTxs.slice(0, limit),
      bridgeMessages,
      nextBlockCursor: blockCursor > 1 ? blockCursor - 1 : null,
    }), true;
  }
  const expTx = pathname.match(/^\/api\/explorer\/transactions\/([^/]+)$/);
  if (method === 'GET' && expTx) {
    const txParam = decodeURIComponent(expTx[1]);
    const indexedRow = await ctx.store.findExplorerTransaction(txParam);
    if (indexedRow) return sendJson(res, 200, { ok: true, found: true, ...indexedRow }), true;
    const indexed = await ctx.store.getStateJson<Record<string, unknown>>(`explorer_index:tx:${txParam}`);
    if (indexed) return sendJson(res, 200, { ok: true, found: true, ...indexed }), true;
    if (rpcClient) {
      try {
        const nodeTx = await rpcClient.call<{
          hash: string;
          blockNumber: number;
          blockHash?: string;
          actor?: string | null;
          action: string;
          class: string;
          domain?: string[];
          status: string;
          events?: string[];
        }>('cerulea_getTransaction', [txParam], 2000);
        if (nodeTx && nodeTx.hash) {
          const mapped = {
            hash: nodeTx.hash,
            block: nodeTx.blockNumber,
            blockHash: nodeTx.blockHash,
            actor: nodeTx.actor || 'system',
            action: nodeTx.action,
            class: nodeTx.class || 'routine',
            domain: Array.isArray(nodeTx.domain) && nodeTx.domain.length > 0 ? nodeTx.domain.join(', ') : 'system',
            status: nodeTx.status === 'finalised' ? 'finalized' : nodeTx.status,
            inclusionProof: { stateRoot: nodeTx.blockHash || '', siblings: [] },
            linkedEvents: (nodeTx.events ?? []).map((ev) => ({ event: ev, actor: nodeTx.actor || 'system' })),
            timestamp: new Date().toISOString(),
          };
          await ctx.store.upsertExplorerTransaction(mapped);
          return sendJson(res, 200, { ok: true, found: true, ...mapped }), true;
        }
      } catch { /* not found on node */ }
    }
    return sendJson(res, 200, { ok: true, found: false, transaction: null }), true;
  }
  const expAcct = pathname.match(/^\/api\/explorer\/accounts\/([^/]+)$/);
  if (method === 'GET' && expAcct) {
    const addr = decodeURIComponent(expAcct[1]);
    const indexedTxs = await ctx.store.listExplorerTransactions({ actor: addr, limit: 25 });
    const txs: Array<Record<string, unknown>> = indexedTxs.map((t) => ({ ...t }));
    const seen = new Set(indexedTxs.map((t) => t.hash));
    const deps = await ctx.store.listDeployments();
    for (const d of deps.slice(0, 10)) {
      const recs = await ctx.store.listDeploymentRecords(d.id, undefined, 25, 0);
      for (const r of recs.filter((rec) => rec.actorId === addr)) {
        const h = `0x${sha256Hex(`${r.id}:${r.recordKey}`)}`;
        if (!seen.has(h)) {
          seen.add(h);
          txs.push({ hash: h, action: `${r.collection}.write`, status: 'finalized', timestamp: r.createdAt });
        }
      }
    }
    const roles = new Set<string>();
    if (rpcClient) {
      try {
        const [auditRes, valsRes] = await Promise.allSettled([
          rpcClient.call<Array<{ action?: string; timestamp?: string }>>('cerulea_getAuditByActor', [addr, 25, null], 2000),
          rpcClient.listValidators(),
        ]);
        if (valsRes.status === 'fulfilled' && Array.isArray(valsRes.value) && valsRes.value.includes(addr)) {
          roles.add('validator');
        }
        if (auditRes.status === 'fulfilled' && Array.isArray(auditRes.value) && auditRes.value.length > 0) {
          roles.add('actor');
        }
      } catch { /* node unreachable */ }
    }
    if (txs.length > 0 && roles.size === 0) roles.add('participant');
    return sendJson(res, 200, { ok: true, address: addr, roles: Array.from(roles), transactions: txs }), true;
  }
  if (method === 'GET' && pathname === '/api/explorer/stats') {
    if (rpcClient) {
      try {
        const [recentRes, statusRes, valsRes] = await Promise.allSettled([
          rpcClient.call<RecentBlockSummary[]>('cerulea_getRecentBlocks', [10, null], 2000),
          rpcClient.getStatus(),
          rpcClient.listValidators(),
        ]);
        const recent = recentRes.status === 'fulfilled' && Array.isArray(recentRes.value) ? recentRes.value : [];
        const status = statusRes.status === 'fulfilled' ? statusRes.value : null;
        const validators = valsRes.status === 'fulfilled' && Array.isArray(valsRes.value) ? valsRes.value : [];
        if (recent.length > 0 || status) {
          const metrics = computeChainMetrics(recent, {
            finalizedHeight: status?.finalizedHeight,
            validatorsCount: validators.length,
          });
          const finalizedHash = status?.finalizedHash || recent[0]?.hash || '';
          return sendJson(res, 200, {
            ok: true,
            ...metrics,
            finalizedHash,
          }), true;
        }
      } catch { /* node unreachable */ }
    }
    return sendJson(res, 200, { ok: true, blockHeight: 0, finalityMs: 0, rateTps: 0 }), true;
  }
  const supItem = pathname.match(/^\/api\/support\/([^/]+)$/);
  if (supItem && (method === 'GET' || method === 'PATCH')) {
    await requireSession(req, ctx, networkGroup);
    const list = (await ctx.store.getStateJson<Array<{ id: string; status: string }>>('support:requests')) ?? [];
    const reqObj = list.find((s) => s.id === supItem[1]);
    if (method === 'GET') return sendJson(res, 200, { ok: true, request: reqObj ?? null }), true;
    const body = parseBody(z.object({ status: z.enum(['open', 'resolved', 'closed']) }), await readJsonBody(req));
    await ctx.store.setStateJson('support:requests', list.map((s) => (s.id === supItem[1] ? { ...s, status: body.status } : s)));
    return sendJson(res, 200, { ok: true, status: body.status }), true;
  }
  const supMsg = pathname.match(/^\/api\/support\/([^/]+)\/messages$/);
  if (method === 'POST' && supMsg) {
    const claims = await requireSession(req, ctx, networkGroup);
    const body = parseBody(z.object({ message: z.string().min(1) }), await readJsonBody(req));
    return sendJson(res, 201, { ok: true, ticketId: supMsg[1], authorId: claims.sub, message: body.message }), true;
  }
  if (method === 'GET' && pathname === '/api/operator/workspaces') {
    const claims = await requireSession(req, ctx, networkGroup);
    requireOp(claims, ctx);
    const deps = await ctx.store.listDeployments();
    const wsIds = Array.from(new Set(deps.map((d) => d.workspaceId)));
    const fromDeps = (await Promise.all(wsIds.map((id) => ctx.store.findWorkspaceById(id)))).filter((w): w is NonNullable<typeof w> => Boolean(w));
    const mine = await ctx.store.listWorkspacesForUser(claims.sub);
    const byId = new Map([...mine, ...fromDeps].map((w) => [w.id, w]));
    return sendJson(res, 200, { ok: true, workspaces: Array.from(byId.values()) }), true;
  }
  if (method === 'GET' && pathname === '/api/operator/invoices') {
    const claims = await requireSession(req, ctx, networkGroup);
    requireOp(claims, ctx);
    const deps = await ctx.store.listDeployments();
    const mine = await ctx.store.listWorkspacesForUser(claims.sub);
    const wsIds = Array.from(new Set([...mine.map((w) => w.id), ...deps.map((d) => d.workspaceId)]));
    const invoices = (await Promise.all(wsIds.map((id) => ctx.payments.listInvoices(id)))).flat();
    return sendJson(res, 200, { ok: true, invoices }), true;
  }
  const opDepSusp = pathname.match(/^\/api\/operator\/deployments\/([^/]+)\/suspend$/);
  if (method === 'POST' && opDepSusp) {
    const claims = await requireSession(req, ctx, networkGroup);
    requireOp(claims, ctx);
    ctx.licensing.suspendDeployment(opDepSusp[1]);
    return sendJson(res, 200, { ok: true, deploymentId: opDepSusp[1], suspended: true }), true;
  }
  if (method === 'POST' && pathname === '/api/ai/suggest-schema') {
    const claims = await requireSession(req, ctx, networkGroup);
    const body = parseBody(z.object({ entity: z.string().min(1), projectId: z.string().optional() }), await readJsonBody(req));
    const knowledge = (ctx.knowledge ??= new KnowledgeIndexService());
    const hits = knowledge.query({ accountId: claims.sub, projectId: body.projectId, query: body.entity, limit: 4 });
    return sendJson(res, 200, { ok: true, entity: body.entity, fields: ['id', 'status', 'owner', 'createdAt'], knowledgeHits: hits.combined }), true;
  }
  if (method === 'POST' && pathname === '/api/ai/explain-error') {
    const claims = await requireSession(req, ctx, networkGroup);
    const body = parseBody(z.object({ code: z.string().min(1), projectId: z.string().optional() }), await readJsonBody(req));
    const knowledge = (ctx.knowledge ??= new KnowledgeIndexService());
    const hits = knowledge.query({ accountId: claims.sub, projectId: body.projectId, query: body.code, limit: 4 });
    return sendJson(res, 200, { ok: true, code: body.code, explanation: `Check request schema and authorization for ${body.code}.`, knowledgeHits: hits.combined }), true;
  }

  // ── 11. Generated Surface v1 ────────────────────────────────────────────────
  const v1Base = pathname.match(/^\/api\/v1\/deployments\/([^/]+)\/(health|metrics|records|records\/query|records\/export|actions|webhooks|assets\/manifest\.json|client\.ts)$/);
  if (v1Base) {
    const [, depId, sub] = v1Base;
    const dep = await getDep(ctx, depId);
    const requiredScope =
      sub === 'records' && method === 'POST' ? 'write'
      : sub === 'webhooks' ? 'webhooks'
      : sub === 'records/query' || sub === 'records/export' || sub === 'actions' ? 'read'
      : undefined;
    await enforceSurfaceAccessKey(req, url, ctx, dep, sub, requiredScope);
    if (sub === 'health' && method === 'GET') {
      ctx.telemetry?.recordSample({
        deploymentId: dep.id,
        recordedAt: new Date().toISOString(),
        ok: dep.status === 'deployed' || dep.status === 'active',
        latencyMs: 1,
        errorRatePct: dep.status === 'deployed' || dep.status === 'active' ? 0 : 100,
      });
      return sendJson(res, 200, { ok: true, deploymentId: dep.id, status: dep.status }), true;
    }
    if (sub === 'metrics' && method === 'GET') return sendJson(res, 200, { ok: true, deploymentId: dep.id, samples: ctx.telemetry?.getSamples(dep.id).length ?? 0 }), true;
    const chain = (sub === 'records' && method === 'POST') || sub === 'records/query' || sub === 'records/export'
      ? await activeChainDeployment(ctx, dep) : null;
    if (sub === 'records' && method === 'POST') {
      if (chain) {
        throw new ApiError(409, 'CHAIN_RECORD_MUTATION_REQUIRES_ACTION', 'On-chain records change only through declared Blueprint actions.', 'Call a declared action on the generated action endpoint.');
      }
      const body = parseBody(z.object({ collection: z.string().min(1), key: z.string().min(1), data: z.record(z.string(), z.unknown()).default({}) }), await readJsonBody(req));
      const payload = JSON.stringify(body.data);
      await ctx.store.insertDeploymentRecord({ id: `rec_${nanoid(10)}`, deploymentId: dep.id, collection: body.collection, recordKey: body.key, dataJson: payload, actorId: 'public' });
      return sendJson(res, 201, { ok: true, key: body.key }), true;
    }
    if (sub === 'records/query' && method === 'POST') {
      const body = parseBody(z.object({
        collection: z.string().optional(),
        prefix: z.string().optional(),
        purpose: z.string().optional(),
        limit: z.number().int().min(1).max(200).optional(),
      }), await readJsonBody(req));
      const reqPurpose = body.purpose || (typeof req.headers['x-cerulea-purpose'] === 'string' ? req.headers['x-cerulea-purpose'] : undefined);
      if (body.collection && reqPurpose) {
        const { blueprint } = await loadDeploymentBlueprint(ctx.store, dep);
        const bpCols = Array.isArray((blueprint as { collections?: unknown[] }).collections)
          ? ((blueprint as { collections: Array<{ name?: string; purpose?: string | string[] }> }).collections)
          : [];
        const targetCol = bpCols.find((c) => c.name === body.collection);
        await new PrivacyGovernanceService(ctx.store).enforceReadPurpose({
          deploymentId: dep.id,
          workspaceId: dep.workspaceId,
          actorId: 'surface',
          collection: body.collection,
          declaredPurpose: targetCol?.purpose,
          requestedPurpose: reqPurpose,
        });
      }
      if (chain) {
        if (!body.collection) throw new ApiError(400, 'CHAIN_COLLECTION_REQUIRED', 'A chain record query needs a collection.', 'Provide the collection name.');
        try {
          const records = await new CeruleaNodeRpcClient(chain.rpcUrl).call<Array<Record<string, unknown>>>(
            'cerulea_getRecords', [body.collection, body.prefix ?? null, body.limit ?? 50, chain.deploymentId],
          );
          return sendJson(res, 200, {
            ok: true,
            source: 'chain',
            records: records.map((record) => ({
              ...record,
              proofHex: chainBytesHex(record.proof),
              rootHex: chainBytesHex(record.root),
            })),
          }), true;
        } catch (error) {
          throw new ApiError(502, 'CHAIN_RECORD_QUERY_FAILED', error instanceof Error ? error.message : 'Chain records could not be read.', 'Check the chain RPC connection.');
        }
      }
      return sendJson(res, 200, { ok: true, records: await ctx.store.listDeploymentRecords(dep.id, body.collection) }), true;
    }
    if (sub === 'records/export' && method === 'POST') {
      if (chain) {
        throw new ApiError(409, 'CHAIN_EXPORT_UNAVAILABLE', 'This endpoint cannot yet export every on-chain record.', 'Read a named collection through the chain records endpoint.');
      }
      const raw = await readJsonBody(req).catch(() => ({}));
      const body = (raw && typeof raw === 'object' ? raw : {}) as { subjectId?: string; mode?: 'exit' | 'standard' };
      if (body.mode === 'exit') {
        const { project, blueprint } = await loadDeploymentBlueprint(ctx.store, dep);
        const exitBundle = await buildCustomerExitExport({
          store: ctx.store,
          deployment: dep,
          blueprint: blueprint as Record<string, unknown>,
          appName: project.name,
        });
        return sendJson(res, 200, { ok: true, ...exitBundle }), true;
      }
      if (typeof body.subjectId === 'string' && body.subjectId.trim()) {
        const subjectExport = await new PrivacyGovernanceService(ctx.store).exportSubjectData({
          deploymentId: dep.id,
          subjectId: body.subjectId.trim(),
        });
        return sendJson(res, 200, { ok: true, ...subjectExport }), true;
      }
      return sendJson(res, 200, { ok: true, count: (await ctx.store.listDeploymentRecords(dep.id)).length, format: 'json' }), true;
    }
    if (sub === 'actions' && method === 'GET') {
      const manifest = JSON.parse(dep.manifestJson || '{}') as { actions?: unknown[] };
      return sendJson(res, 200, { ok: true, actions: manifest.actions ?? [] }), true;
    }
    if (sub === 'webhooks' && method === 'GET') {
      return sendJson(res, 200, { ok: true, webhooks: await ctx.store.listWebhooks(dep.id) }), true;
    }
    if (sub === 'assets/manifest.json' && method === 'GET') {
      return sendJson(res, 200, { name: `Cerulea App ${dep.id}`, start_url: `/api/v1/deployments/${dep.id}/app`, display: 'standalone' }), true;
    }
    if (sub === 'client.ts' && method === 'GET') {
      const { blueprint } = await loadDeploymentBlueprint(ctx.store, dep);
      const bpObj = blueprint as {
        actions?: Array<{ name?: string; id?: string }>;
        collections?: Array<{ name?: string; id?: string }>;
      };
      const actMethods = (bpObj.actions ?? [])
        .map((a) => `  async ${String(a.name || a.id || 'run').replace(/[^a-zA-Z0-9_]/g, '_')}(data: Record<string, unknown>) { return this.request('POST', '/actions/${String(a.name || a.id || 'run')}', data); }`)
        .join('\n');
      const colMethods = (bpObj.collections ?? [])
        .map((c) => `  async list_${String(c.name || c.id || 'records').replace(/[^a-zA-Z0-9_]/g, '_')}() { return this.request('GET', '/records?collection=${encodeURIComponent(String(c.name || c.id || 'records'))}'); }`)
        .join('\n');
      res.writeHead(200, { 'Content-Type': 'application/typescript; charset=utf-8' });
      res.end([
        `export const DEPLOYMENT_ID = '${dep.id}';`,
        `export class CeruleaSurfaceClient {`,
        `  constructor(private readonly baseUrl: string, private readonly accessKey: string) {}`,
        `  private async request(method: string, path: string, body?: unknown) {`,
        `    const res = await fetch(\`\${this.baseUrl}/api/v1/deployments/\${DEPLOYMENT_ID}\${path}\`, { method, headers: { 'Content-Type': 'application/json', 'X-Cerulea-Key': this.accessKey }, body: body ? JSON.stringify(body) : undefined });`,
        `    return res.json();`,
        `  }`,
        actMethods,
        colMethods,
        `}`,
        '',
      ].join('\n'));
      return true;
    }
  }
  const v1RecItem = pathname.match(/^\/api\/v1\/deployments\/([^/]+)\/records\/([^/]+)\/([^/]+)$/);
  if (v1RecItem) {
    const [, depId, collection, key] = v1RecItem;
    const dep = await getDep(ctx, depId);
    await enforceSurfaceAccessKey(req, url, ctx, dep, 'records', method === 'GET' ? 'read' : 'write');
    const chain = await activeChainDeployment(ctx, dep);
    if (chain) {
      if (method !== 'GET') {
        throw new ApiError(409, 'CHAIN_RECORD_MUTATION_REQUIRES_ACTION', 'On-chain records change only through declared Blueprint actions.', 'Call a declared action on the generated action endpoint.');
      }
      try {
        const record = await new CeruleaNodeRpcClient(chain.rpcUrl).call<Record<string, unknown> | null>(
          'cerulea_getRecord', [collection, key, chain.deploymentId],
        );
        return sendJson(res, 200, {
          ok: true,
          source: 'chain',
          record: record ? { ...record, proofHex: chainBytesHex(record.proof), rootHex: chainBytesHex(record.root) } : null,
        }), true;
      } catch (error) {
        throw new ApiError(502, 'CHAIN_RECORD_QUERY_FAILED', error instanceof Error ? error.message : 'Chain record could not be read.', 'Check the chain RPC connection.');
      }
    }
    if (method === 'GET') {
      const rec = (await ctx.store.listDeploymentRecords(dep.id, collection)).find((r) => r.recordKey === key);
      return sendJson(res, 200, { ok: true, record: rec ?? null }), true;
    }
    if (method === 'PUT') {
      const raw = (await readJsonBody(req)) as Record<string, unknown>;
      const payload = JSON.stringify(raw);
      await ctx.store.insertDeploymentRecord({ id: `rec_${nanoid(10)}`, deploymentId: dep.id, collection, recordKey: key, dataJson: payload, actorId: 'public' });
      return sendJson(res, 200, { ok: true, key }), true;
    }
    if (method === 'DELETE') {
      await ctx.store.setStateJson(`rec_deleted:${dep.id}:${collection}:${key}`, true);
      return sendJson(res, 200, { ok: true, deleted: true }), true;
    }
  }
  const v1Sim = pathname.match(/^\/api\/v1\/deployments\/([^/]+)\/actions\/([^/]+)\/simulate$/);
  if (method === 'POST' && v1Sim) {
    const [, depId, action] = v1Sim;
    const dep = await getDep(ctx, depId);
    await enforceSurfaceAccessKey(req, url, ctx, dep, 'actions', 'read');
    if (await activeChainDeployment(ctx, dep)) {
      throw new ApiError(409, 'CHAIN_SIMULATION_UNAVAILABLE', 'On-chain action simulation is not implemented by this endpoint.', 'Run the action on the chain after checking its declared parameters and access manifest.');
    }
    return sendJson(res, 200, { ok: true, deploymentId: depId, action, simulated: true, estimatedFeeUnits: 10 }), true;
  }
  const v1WhItem = pathname.match(/^\/api\/v1\/deployments\/([^/]+)\/webhooks\/([^/]+)(\/test)?$/);
  if (v1WhItem) {
    const [, depId, whId, test] = v1WhItem;
    const dep = await getDep(ctx, depId);
    await enforceSurfaceAccessKey(req, url, ctx, dep, 'webhooks', 'webhooks');
    if (method === 'DELETE' && !test) {
      await ctx.store.setStateJson(`wh_deleted:${depId}:${whId}`, true);
      return sendJson(res, 200, { ok: true, deleted: true }), true;
    }
    if (method === 'POST' && test) {
      const deliveries = await deliverSignedWebhooks(
        { store: ctx.store, mode: ctx.config.mode, egressAllowList: ctx.config.egressAllowList },
        dep.id,
        'webhook.test',
        { webhookId: whId, test: true }
      );
      const match = deliveries.find((d) => d.webhookId === whId);
      return sendJson(res, 200, { ok: true, webhookId: whId, delivered: match?.ok ?? false, statusCode: match?.statusCode ?? 0 }), true;
    }
  }
  const v1ProofGet = pathname.match(/^\/api\/v1\/deployments\/([^/]+)\/proofs\/([^/]+)\/([^/]+)$/);
  if (method === 'GET' && v1ProofGet) {
    const [, depId, collection, key] = v1ProofGet;
    const dep = await getDep(ctx, depId);
    await enforceSurfaceAccessKey(req, url, ctx, dep, 'proofs', 'read');
    const chain = await activeChainDeployment(ctx, dep);
    if (chain) {
      try {
        const rpc = new CeruleaNodeRpcClient(chain.rpcUrl);
        const [record, collectionRoot] = await Promise.all([
          rpc.call<Record<string, unknown> | null>('cerulea_getRecord', [collection, key, chain.deploymentId]),
          rpc.call<string | null>('cerulea_getCollectionRoot', [collection, chain.deploymentId]),
        ]);
        return sendJson(res, 200, {
          ok: true,
          source: 'chain',
          collection,
          key,
          proof: chainBytesHex(record?.proof),
          stateRoot: collectionRoot,
          recordCommitment: chainBytesHex(record?.commitment),
        }), true;
      } catch (error) {
        throw new ApiError(502, 'CHAIN_PROOF_QUERY_FAILED', error instanceof Error ? error.message : 'Chain proof could not be read.', 'Check the chain RPC connection.');
      }
    }
    const rec = (await ctx.store.listDeploymentRecords(dep.id, collection)).find((r) => r.recordKey === key);
    return sendJson(res, 200, { ok: true, collection, key, dataHash: rec ? sha256Hex(rec.dataJson) : sha256Hex(key) }), true;
  }

  // CHN-052..056: Pure-function DCF solver endpoint returning 3-5 valid profiles
  if (method === 'POST' && pathname === '/api/v1/dcf/solve') {
    const body = parseBody(
      z.object({
        confirmationVsCertainty: z.enum(['instant', 'balanced', 'maximum']).default('balanced'),
        organisationsCount: z.number().int().min(1).max(1000).default(7),
        wrongRecordCost: z.enum(['low', 'medium', 'critical']).default('medium'),
        networkSplitBehavior: z.enum(['availability', 'consistency']).default('consistency'),
        retentionPeriod: z.enum(['months', 'years', 'permanent']).default('years'),
      }),
      await readJsonBody(req)
    );
    const profiles = solveDcfProfiles({
      confirmation: body.confirmationVsCertainty === 'instant' ? 'InstantConfirmation' : 'MaximumCertainty',
      operators: body.organisationsCount <= 1 ? 'SingleOrganisation' : body.organisationsCount <= 20 ? 'SeveralOrganisations' : 'ManyOrganisations',
      errorCost: body.wrongRecordCost === 'low' ? 'Recoverable' : body.wrongRecordCost === 'medium' ? 'Expensive' : 'Irreversible',
      split: body.networkSplitBehavior === 'availability' ? 'KeepServing' : 'HaltToStayConsistent',
      retention: body.retentionPeriod === 'months' ? 'RecentOnly' : body.retentionPeriod === 'years' ? 'SeveralYears' : 'Permanent',
    });
    return sendJson(res, 200, {
      ok: true,
      fixedLimits: {
        minValidators: 4,
        minThresholdPercent: 51,
        maxThresholdPercent: 99,
        faultBound: 'f < n / 3',
        assumedMessageDelayBoundMs: 2000,
      },
      profiles,
    }), true;
  }

  return false;
}
