import crypto from 'node:crypto';
import { z } from 'zod';
import type { ModuleActionContext, ModuleActionResult, ModuleBackendHandler } from '../types.js';

function modKey(ctx: ModuleActionContext, moduleId: string, name: string): string {
  return `mod:${ctx.deploymentId}:${moduleId}:${name}`;
}

function invalid(message: string): ModuleActionResult {
  return { ok: false, error: { code: 'INVALID_MODULE_INPUT', message } };
}

export const proposalsHandler: ModuleBackendHandler = {
  moduleId: 'proposals',
  domain: 'governance-treasury',
  summary: 'Authors, lists, and transitions governance proposals.',
  actions: {
    create: async (ctx, raw) => {
      const parsed = z.object({ title: z.string().min(3), description: z.string().min(1) }).safeParse(raw);
      if (!parsed.success) return invalid('Provide title and description.');
      const list = (await ctx.store.getStateJson<Array<Record<string, unknown>>>(modKey(ctx, 'proposals', 'items'))) ?? [];
      const item = { id: `prop_${crypto.randomBytes(6).toString('hex')}`, title: parsed.data.title, description: parsed.data.description, status: 'open', author: ctx.actorId, createdAt: new Date().toISOString() };
      list.push(item);
      await ctx.store.setStateJson(modKey(ctx, 'proposals', 'items'), list);
      return { ok: true, data: item };
    },
    list: async (ctx) => {
      const list = (await ctx.store.getStateJson<Array<Record<string, unknown>>>(modKey(ctx, 'proposals', 'items'))) ?? [];
      return { ok: true, data: { proposals: list } };
    },
  },
};

export const votingHandler: ModuleBackendHandler = {
  moduleId: 'voting',
  domain: 'governance-treasury',
  summary: 'Records votes and tallies quorum-checked outcomes per proposal.',
  actions: {
    cast: async (ctx, raw) => {
      const parsed = z.object({ proposalId: z.string().min(1), choice: z.enum(['for', 'against', 'abstain']), weight: z.number().positive().default(1) }).safeParse(raw);
      if (!parsed.success) return invalid('Provide proposalId and choice (for, against, abstain).');
      const ballots = (await ctx.store.getStateJson<Record<string, Record<string, { choice: string; weight: number }>>>(modKey(ctx, 'voting', 'ballots'))) ?? {};
      ballots[parsed.data.proposalId] ??= {};
      if (ballots[parsed.data.proposalId][ctx.actorId]) return { ok: false, error: { code: 'DUPLICATE_VOTE', message: 'Account has already voted on this proposal.' } };
      ballots[parsed.data.proposalId][ctx.actorId] = { choice: parsed.data.choice, weight: parsed.data.weight };
      await ctx.store.setStateJson(modKey(ctx, 'voting', 'ballots'), ballots);
      return { ok: true, data: { proposalId: parsed.data.proposalId, voter: ctx.actorId, choice: parsed.data.choice, weight: parsed.data.weight } };
    },
    tally: async (ctx, raw) => {
      const parsed = z.object({ proposalId: z.string().min(1), quorum: z.number().min(0).default(1) }).safeParse(raw);
      if (!parsed.success) return invalid('Provide proposalId.');
      const ballots = (await ctx.store.getStateJson<Record<string, Record<string, { choice: string; weight: number }>>>(modKey(ctx, 'voting', 'ballots'))) ?? {};
      const entries = Object.values(ballots[parsed.data.proposalId] ?? {});
      const totals = { for: 0, against: 0, abstain: 0 };
      for (const e of entries) {
        if (e.choice === 'for' || e.choice === 'against' || e.choice === 'abstain') totals[e.choice] += e.weight;
      }
      const totalVotes = totals.for + totals.against + totals.abstain;
      return { ok: true, data: { proposalId: parsed.data.proposalId, totals, quorumMet: totalVotes >= parsed.data.quorum, passed: totalVotes >= parsed.data.quorum && totals.for > totals.against } };
    },
  },
};

export const treasuryHandler: ModuleBackendHandler = {
  moduleId: 'treasury',
  domain: 'governance-treasury',
  summary: 'Tracks treasury reserves and approved payouts with balance enforcement.',
  actions: {
    deposit: async (ctx, raw) => {
      const parsed = z.object({ asset: z.string().min(1), amount: z.number().positive() }).safeParse(raw);
      if (!parsed.success) return invalid('Provide asset and positive amount.');
      const state = (await ctx.store.getStateJson<{ reserves: Record<string, number>; payouts: Array<Record<string, unknown>> }>(modKey(ctx, 'treasury', 'ledger'))) ?? { reserves: {}, payouts: [] };
      state.reserves[parsed.data.asset] = (state.reserves[parsed.data.asset] ?? 0) + parsed.data.amount;
      await ctx.store.setStateJson(modKey(ctx, 'treasury', 'ledger'), state);
      return { ok: true, data: { asset: parsed.data.asset, balance: state.reserves[parsed.data.asset] } };
    },
    payout: async (ctx, raw) => {
      const parsed = z.object({ asset: z.string().min(1), to: z.string().min(1), amount: z.number().positive(), reason: z.string().min(1) }).safeParse(raw);
      if (!parsed.success) return invalid('Provide asset, to, positive amount, and reason.');
      const state = (await ctx.store.getStateJson<{ reserves: Record<string, number>; payouts: Array<Record<string, unknown>> }>(modKey(ctx, 'treasury', 'ledger'))) ?? { reserves: {}, payouts: [] };
      const bal = state.reserves[parsed.data.asset] ?? 0;
      if (bal < parsed.data.amount) return { ok: false, error: { code: 'INSUFFICIENT_TREASURY', message: 'Treasury reserve is insufficient.' } };
      state.reserves[parsed.data.asset] = bal - parsed.data.amount;
      const entry = { id: `pay_${crypto.randomBytes(6).toString('hex')}`, ...parsed.data, executedBy: ctx.actorId, executedAt: new Date().toISOString() };
      state.payouts.push(entry);
      await ctx.store.setStateJson(modKey(ctx, 'treasury', 'ledger'), state);
      return { ok: true, data: { payout: entry, balance: state.reserves[parsed.data.asset] } };
    },
  },
};
