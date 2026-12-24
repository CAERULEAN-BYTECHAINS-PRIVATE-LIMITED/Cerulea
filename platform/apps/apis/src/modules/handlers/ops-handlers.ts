import crypto from 'node:crypto';
import { z } from 'zod';
import type { ModuleActionContext, ModuleActionResult, ModuleBackendHandler } from '../types.js';

function modKey(ctx: ModuleActionContext, moduleId: string, name: string): string {
  return `mod:${ctx.deploymentId}:${moduleId}:${name}`;
}

function invalid(message: string): ModuleActionResult {
  return { ok: false, error: { code: 'INVALID_MODULE_INPUT', message } };
}

export const notificationsHandler: ModuleBackendHandler = {
  moduleId: 'notifications',
  domain: 'comms-integrations',
  summary: 'Queues in-app notifications, lists inbox items, and marks entries read.',
  actions: {
    send: async (ctx, raw) => {
      const parsed = z.object({ recipientId: z.string().min(1), title: z.string().min(1), body: z.string().min(1) }).safeParse(raw);
      if (!parsed.success) return invalid('Provide recipientId, title, and body.');
      const items = (await ctx.store.getStateJson<Array<{ id: string; recipientId: string; title: string; body: string; read: boolean; createdAt: string }>>(modKey(ctx, 'notifications', 'items'))) ?? [];
      const item = { id: `ntf_${crypto.randomBytes(6).toString('hex')}`, ...parsed.data, read: false, createdAt: new Date().toISOString() };
      items.push(item);
      await ctx.store.setStateJson(modKey(ctx, 'notifications', 'items'), items);
      return { ok: true, data: item };
    },
    markRead: async (ctx, raw) => {
      const parsed = z.object({ id: z.string().min(1) }).safeParse(raw);
      if (!parsed.success) return invalid('Provide notification id.');
      const items = (await ctx.store.getStateJson<Array<{ id: string; read: boolean }>>(modKey(ctx, 'notifications', 'items'))) ?? [];
      const found = items.find((i) => i.id === parsed.data.id);
      if (!found) return { ok: false, error: { code: 'NOTIFICATION_NOT_FOUND', message: 'Notification not found.' } };
      found.read = true;
      await ctx.store.setStateJson(modKey(ctx, 'notifications', 'items'), items);
      return { ok: true, data: found };
    },
    list: async (ctx, raw) => {
      const parsed = z.object({ recipientId: z.string().optional() }).safeParse(raw ?? {});
      const items = (await ctx.store.getStateJson<Array<{ recipientId: string }>>(modKey(ctx, 'notifications', 'items'))) ?? [];
      const filtered = parsed.success && parsed.data.recipientId ? items.filter((i) => i.recipientId === parsed.data.recipientId) : items;
      return { ok: true, data: { items: filtered } };
    },
  },
};

export const rateLimitHandler: ModuleBackendHandler = {
  moduleId: 'rate-limit',
  domain: 'security-compliance-ops',
  summary: 'Enforces fixed-window per-key request limits.',
  actions: {
    check: async (ctx, raw) => {
      const parsed = z.object({ key: z.string().min(1), limit: z.number().int().min(1), windowSeconds: z.number().int().min(1).default(60) }).safeParse(raw);
      if (!parsed.success) return invalid('Provide key and positive integer limit.');
      const now = Date.now();
      const buckets = (await ctx.store.getStateJson<Record<string, { count: number; resetAt: number }>>(modKey(ctx, 'rate-limit', 'buckets'))) ?? {};
      let b = buckets[parsed.data.key];
      if (!b || now >= b.resetAt) {
        b = { count: 0, resetAt: now + parsed.data.windowSeconds * 1000 };
      }
      if (b.count >= parsed.data.limit) {
        return { ok: true, data: { allowed: false, remaining: 0, resetAt: new Date(b.resetAt).toISOString() } };
      }
      b.count += 1;
      buckets[parsed.data.key] = b;
      await ctx.store.setStateJson(modKey(ctx, 'rate-limit', 'buckets'), buckets);
      return { ok: true, data: { allowed: true, remaining: parsed.data.limit - b.count, resetAt: new Date(b.resetAt).toISOString() } };
    },
  },
};

export const auditLogsHandler: ModuleBackendHandler = {
  moduleId: 'audit-logs',
  domain: 'security-compliance-ops',
  summary: 'Maintains an append-only hash-chained audit trail per deployment.',
  actions: {
    append: async (ctx, raw) => {
      const parsed = z.object({ action: z.string().min(1), resource: z.string().min(1), detail: z.record(z.string(), z.unknown()).optional() }).safeParse(raw);
      if (!parsed.success) return invalid('Provide action and resource.');
      const entries = (await ctx.store.getStateJson<Array<{ seq: number; prevHash: string; hash: string; actorId: string; action: string; resource: string; detail?: Record<string, unknown>; timestamp: string }>>(modKey(ctx, 'audit-logs', 'entries'))) ?? [];
      const prevHash = entries.length > 0 ? entries[entries.length - 1].hash : '0'.repeat(64);
      const timestamp = new Date().toISOString();
      const seq = entries.length + 1;
      const hash = crypto.createHash('sha256').update(JSON.stringify({ seq, prevHash, actorId: ctx.actorId, action: parsed.data.action, resource: parsed.data.resource, timestamp })).digest('hex');
      const entry = { seq, prevHash, hash, actorId: ctx.actorId, action: parsed.data.action, resource: parsed.data.resource, detail: parsed.data.detail, timestamp };
      entries.push(entry);
      await ctx.store.setStateJson(modKey(ctx, 'audit-logs', 'entries'), entries);
      return { ok: true, data: entry };
    },
    list: async (ctx) => {
      const entries = (await ctx.store.getStateJson<Array<Record<string, unknown>>>(modKey(ctx, 'audit-logs', 'entries'))) ?? [];
      return { ok: true, data: { entries } };
    },
  },
};

export const analyticsHandler: ModuleBackendHandler = {
  moduleId: 'analytics',
  domain: 'security-compliance-ops',
  summary: 'Tracks real event counts per deployment without synthetic data.',
  actions: {
    track: async (ctx, raw) => {
      const parsed = z.object({ event: z.string().min(1), value: z.number().finite().default(1) }).safeParse(raw);
      if (!parsed.success) return invalid('Provide event name.');
      const counters = (await ctx.store.getStateJson<Record<string, { count: number; total: number; lastAt: string }>>(modKey(ctx, 'analytics', 'counters'))) ?? {};
      const prev = counters[parsed.data.event] ?? { count: 0, total: 0, lastAt: '' };
      counters[parsed.data.event] = { count: prev.count + 1, total: prev.total + parsed.data.value, lastAt: new Date().toISOString() };
      await ctx.store.setStateJson(modKey(ctx, 'analytics', 'counters'), counters);
      return { ok: true, data: { event: parsed.data.event, ...counters[parsed.data.event] } };
    },
    summary: async (ctx) => {
      const counters = (await ctx.store.getStateJson<Record<string, { count: number; total: number; lastAt: string }>>(modKey(ctx, 'analytics', 'counters'))) ?? {};
      return { ok: true, data: { counters } };
    },
  },
};
