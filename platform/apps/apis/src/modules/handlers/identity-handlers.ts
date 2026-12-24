import crypto from 'node:crypto';
import { z } from 'zod';
import type { ModuleActionContext, ModuleActionResult, ModuleBackendHandler } from '../types.js';

function modKey(ctx: ModuleActionContext, moduleId: string, name: string): string {
  return `mod:${ctx.deploymentId}:${moduleId}:${name}`;
}

function invalid(message: string, fix?: string): ModuleActionResult {
  return { ok: false, error: { code: 'INVALID_MODULE_INPUT', message, fix } };
}

export const walletAuthHandler: ModuleBackendHandler = {
  moduleId: 'wallet-auth',
  domain: 'identity-access',
  summary: 'Issues and consumes wallet sign-in challenges and maintains wallet-linked sessions.',
  actions: {
    issueChallenge: async (ctx, raw) => {
      const parsed = z.object({ address: z.string().min(4), ttlSeconds: z.number().int().min(30).max(900).default(300) }).safeParse(raw);
      if (!parsed.success) return invalid('Provide a valid wallet address.', 'Pass { address } with an optional ttlSeconds (30 to 900).');
      const nonce = crypto.randomBytes(16).toString('hex');
      const expiresAt = Date.now() + parsed.data.ttlSeconds * 1000;
      const challenges = (await ctx.store.getStateJson<Record<string, { address: string; expiresAt: number; used: boolean }>>(modKey(ctx, 'wallet-auth', 'challenges'))) ?? {};
      challenges[nonce] = { address: parsed.data.address.toLowerCase(), expiresAt, used: false };
      await ctx.store.setStateJson(modKey(ctx, 'wallet-auth', 'challenges'), challenges);
      return { ok: true, data: { nonce, address: parsed.data.address.toLowerCase(), expiresAt: new Date(expiresAt).toISOString() } };
    },
    consumeChallenge: async (ctx, raw) => {
      const parsed = z.object({ address: z.string().min(4), nonce: z.string().min(8) }).safeParse(raw);
      if (!parsed.success) return invalid('Provide address and nonce.');
      const challenges = (await ctx.store.getStateJson<Record<string, { address: string; expiresAt: number; used: boolean }>>(modKey(ctx, 'wallet-auth', 'challenges'))) ?? {};
      const entry = challenges[parsed.data.nonce];
      if (!entry) return { ok: false, error: { code: 'CHALLENGE_NOT_FOUND', message: 'Sign-in challenge was not found.' } };
      if (entry.used) return { ok: false, error: { code: 'CHALLENGE_REUSED', message: 'Sign-in challenge has already been consumed.' } };
      if (entry.address !== parsed.data.address.toLowerCase()) return { ok: false, error: { code: 'CHALLENGE_MISMATCH', message: 'Challenge does not match the provided wallet address.' } };
      if (Date.now() > entry.expiresAt) return { ok: false, error: { code: 'CHALLENGE_EXPIRED', message: 'Sign-in challenge has expired.' } };
      entry.used = true;
      await ctx.store.setStateJson(modKey(ctx, 'wallet-auth', 'challenges'), challenges);
      const sessionId = `wsess_${crypto.randomBytes(12).toString('hex')}`;
      return { ok: true, data: { sessionId, address: entry.address, authenticatedAt: new Date().toISOString() } };
    },
  },
};

export const sessionKeysHandler: ModuleBackendHandler = {
  moduleId: 'session-keys',
  domain: 'identity-access',
  summary: 'Registers, authorizes, and revokes scoped, time-limited session keys.',
  actions: {
    register: async (ctx, raw) => {
      const parsed = z.object({
        keyId: z.string().min(3),
        scopes: z.array(z.string().min(1)).min(1),
        spendLimit: z.number().min(0).default(0),
        ttlSeconds: z.number().int().min(60).max(86400 * 30).default(3600),
      }).safeParse(raw);
      if (!parsed.success) return invalid('Provide keyId, non-empty scopes, and valid ttlSeconds.');
      const keys = (await ctx.store.getStateJson<Record<string, { scopes: string[]; spendLimit: number; spent: number; expiresAt: number; revoked: boolean; owner: string }>>(modKey(ctx, 'session-keys', 'keys'))) ?? {};
      const expiresAt = Date.now() + parsed.data.ttlSeconds * 1000;
      keys[parsed.data.keyId] = { scopes: parsed.data.scopes, spendLimit: parsed.data.spendLimit, spent: 0, expiresAt, revoked: false, owner: ctx.actorId };
      await ctx.store.setStateJson(modKey(ctx, 'session-keys', 'keys'), keys);
      return { ok: true, data: { keyId: parsed.data.keyId, scopes: parsed.data.scopes, expiresAt: new Date(expiresAt).toISOString() } };
    },
    authorize: async (ctx, raw) => {
      const parsed = z.object({ keyId: z.string().min(3), scope: z.string().min(1), amount: z.number().min(0).default(0) }).safeParse(raw);
      if (!parsed.success) return invalid('Provide keyId and scope.');
      const keys = (await ctx.store.getStateJson<Record<string, { scopes: string[]; spendLimit: number; spent: number; expiresAt: number; revoked: boolean }>>(modKey(ctx, 'session-keys', 'keys'))) ?? {};
      const entry = keys[parsed.data.keyId];
      if (!entry || entry.revoked) return { ok: false, error: { code: 'SESSION_KEY_INVALID', message: 'Session key is missing or revoked.' } };
      if (Date.now() > entry.expiresAt) return { ok: false, error: { code: 'SESSION_KEY_EXPIRED', message: 'Session key has expired.' } };
      if (!entry.scopes.includes(parsed.data.scope)) return { ok: false, error: { code: 'SCOPE_DENIED', message: `Session key lacks scope "${parsed.data.scope}".` } };
      if (entry.spent + parsed.data.amount > entry.spendLimit) return { ok: false, error: { code: 'SPEND_LIMIT_EXCEEDED', message: 'Action exceeds session key spend limit.' } };
      entry.spent += parsed.data.amount;
      await ctx.store.setStateJson(modKey(ctx, 'session-keys', 'keys'), keys);
      return { ok: true, data: { authorized: true, remainingSpend: entry.spendLimit - entry.spent } };
    },
    revoke: async (ctx, raw) => {
      const parsed = z.object({ keyId: z.string().min(3) }).safeParse(raw);
      if (!parsed.success) return invalid('Provide keyId.');
      const keys = (await ctx.store.getStateJson<Record<string, { revoked: boolean }>>(modKey(ctx, 'session-keys', 'keys'))) ?? {};
      if (!keys[parsed.data.keyId]) return { ok: false, error: { code: 'SESSION_KEY_NOT_FOUND', message: 'Session key not found.' } };
      keys[parsed.data.keyId].revoked = true;
      await ctx.store.setStateJson(modKey(ctx, 'session-keys', 'keys'), keys);
      return { ok: true, data: { keyId: parsed.data.keyId, revoked: true } };
    },
  },
};

export const profilesHandler: ModuleBackendHandler = {
  moduleId: 'profiles',
  domain: 'identity-access',
  summary: 'Stores and retrieves user profiles keyed by account identifier.',
  actions: {
    upsert: async (ctx, raw) => {
      const parsed = z.object({
        accountId: z.string().min(1),
        displayName: z.string().min(1).max(120),
        bio: z.string().max(500).optional(),
        avatarUrl: z.string().url().optional(),
      }).safeParse(raw);
      if (!parsed.success) return invalid('Provide accountId and displayName.');
      const map = (await ctx.store.getStateJson<Record<string, Record<string, unknown>>>(modKey(ctx, 'profiles', 'records'))) ?? {};
      const record = { ...parsed.data, updatedAt: new Date().toISOString(), updatedBy: ctx.actorId };
      map[parsed.data.accountId] = record;
      await ctx.store.setStateJson(modKey(ctx, 'profiles', 'records'), map);
      return { ok: true, data: record };
    },
    get: async (ctx, raw) => {
      const parsed = z.object({ accountId: z.string().min(1) }).safeParse(raw);
      if (!parsed.success) return invalid('Provide accountId.');
      const map = (await ctx.store.getStateJson<Record<string, Record<string, unknown>>>(modKey(ctx, 'profiles', 'records'))) ?? {};
      const record = map[parsed.data.accountId];
      if (!record) return { ok: false, error: { code: 'PROFILE_NOT_FOUND', message: 'Profile not found.' } };
      return { ok: true, data: record };
    },
  },
};

export const rbacHandler: ModuleBackendHandler = {
  moduleId: 'rbac',
  domain: 'identity-access',
  summary: 'Manages roles, permission sets, account assignments, and access checks.',
  actions: {
    defineRole: async (ctx, raw) => {
      const parsed = z.object({ role: z.string().min(1), permissions: z.array(z.string().min(1)).min(1) }).safeParse(raw);
      if (!parsed.success) return invalid('Provide role name and permissions array.');
      const state = (await ctx.store.getStateJson<{ roles: Record<string, string[]>; members: Record<string, string[]> }>(modKey(ctx, 'rbac', 'state'))) ?? { roles: {}, members: {} };
      state.roles[parsed.data.role] = Array.from(new Set(parsed.data.permissions));
      await ctx.store.setStateJson(modKey(ctx, 'rbac', 'state'), state);
      return { ok: true, data: { role: parsed.data.role, permissions: state.roles[parsed.data.role] } };
    },
    assignRole: async (ctx, raw) => {
      const parsed = z.object({ accountId: z.string().min(1), role: z.string().min(1) }).safeParse(raw);
      if (!parsed.success) return invalid('Provide accountId and role.');
      const state = (await ctx.store.getStateJson<{ roles: Record<string, string[]>; members: Record<string, string[]> }>(modKey(ctx, 'rbac', 'state'))) ?? { roles: {}, members: {} };
      if (!state.roles[parsed.data.role]) return { ok: false, error: { code: 'ROLE_NOT_FOUND', message: `Role "${parsed.data.role}" is not defined.` } };
      const assigned = new Set(state.members[parsed.data.accountId] ?? []);
      assigned.add(parsed.data.role);
      state.members[parsed.data.accountId] = Array.from(assigned);
      await ctx.store.setStateJson(modKey(ctx, 'rbac', 'state'), state);
      return { ok: true, data: { accountId: parsed.data.accountId, roles: state.members[parsed.data.accountId] } };
    },
    check: async (ctx, raw) => {
      const parsed = z.object({ accountId: z.string().min(1), permission: z.string().min(1) }).safeParse(raw);
      if (!parsed.success) return invalid('Provide accountId and permission.');
      const state = (await ctx.store.getStateJson<{ roles: Record<string, string[]>; members: Record<string, string[]> }>(modKey(ctx, 'rbac', 'state'))) ?? { roles: {}, members: {} };
      const roles = state.members[parsed.data.accountId] ?? [];
      const allowed = roles.some((r) => (state.roles[r] ?? []).includes(parsed.data.permission) || (state.roles[r] ?? []).includes('*'));
      return { ok: true, data: { allowed, roles } };
    },
  },
};

export const gaslessRelayerHandler: ModuleBackendHandler = {
  moduleId: 'gasless-relayer',
  domain: 'wallets-payments',
  summary: 'Tracks sponsored transaction quotas and records relayed submissions per account.',
  actions: {
    setQuota: async (ctx, raw) => {
      const parsed = z.object({ accountId: z.string().min(1), maxRequests: z.number().int().min(1) }).safeParse(raw);
      if (!parsed.success) return invalid('Provide accountId and positive maxRequests.');
      const quotas = (await ctx.store.getStateJson<Record<string, { maxRequests: number; used: number }>>(modKey(ctx, 'gasless-relayer', 'quotas'))) ?? {};
      const prev = quotas[parsed.data.accountId]?.used ?? 0;
      quotas[parsed.data.accountId] = { maxRequests: parsed.data.maxRequests, used: prev };
      await ctx.store.setStateJson(modKey(ctx, 'gasless-relayer', 'quotas'), quotas);
      return { ok: true, data: quotas[parsed.data.accountId] };
    },
    relay: async (ctx, raw) => {
      const parsed = z.object({ accountId: z.string().min(1), nonce: z.string().min(1), payloadHash: z.string().min(8) }).safeParse(raw);
      if (!parsed.success) return invalid('Provide accountId, nonce, and payloadHash.');
      const quotas = (await ctx.store.getStateJson<Record<string, { maxRequests: number; used: number }>>(modKey(ctx, 'gasless-relayer', 'quotas'))) ?? {};
      const nonces = (await ctx.store.getStateJson<string[]>(modKey(ctx, 'gasless-relayer', 'nonces'))) ?? [];
      if (nonces.includes(`${parsed.data.accountId}:${parsed.data.nonce}`)) {
        return { ok: false, error: { code: 'NONCE_REUSED', message: 'Relayer nonce was already used.' } };
      }
      const q = quotas[parsed.data.accountId];
      if (!q || q.used >= q.maxRequests) {
        return { ok: false, error: { code: 'QUOTA_EXCEEDED', message: 'Sponsored transaction quota exhausted.' } };
      }
      q.used += 1;
      nonces.push(`${parsed.data.accountId}:${parsed.data.nonce}`);
      await ctx.store.setStateJson(modKey(ctx, 'gasless-relayer', 'quotas'), quotas);
      await ctx.store.setStateJson(modKey(ctx, 'gasless-relayer', 'nonces'), nonces);
      return { ok: true, data: { relayed: true, remaining: q.maxRequests - q.used, payloadHash: parsed.data.payloadHash } };
    },
  },
};
