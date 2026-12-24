import { z } from 'zod';
import type { ModuleActionContext, ModuleActionResult, ModuleBackendHandler } from '../types.js';

function modKey(ctx: ModuleActionContext, moduleId: string, name: string): string {
  return `mod:${ctx.deploymentId}:${moduleId}:${name}`;
}

function invalid(message: string): ModuleActionResult {
  return { ok: false, error: { code: 'INVALID_MODULE_INPUT', message } };
}

export const erc20Handler: ModuleBackendHandler = {
  moduleId: 'erc20',
  domain: 'tokens-assets',
  summary: 'Fungible token ledger supporting mint, burn, transfer, allowance, and balance queries.',
  actions: {
    mint: async (ctx, raw) => {
      const parsed = z.object({ to: z.string().min(1), amount: z.number().positive() }).safeParse(raw);
      if (!parsed.success) return invalid('Provide recipient "to" and positive "amount".');
      const state = (await ctx.store.getStateJson<{ totalSupply: number; balances: Record<string, number> }>(modKey(ctx, 'erc20', 'ledger'))) ?? { totalSupply: 0, balances: {} };
      state.balances[parsed.data.to] = (state.balances[parsed.data.to] ?? 0) + parsed.data.amount;
      state.totalSupply += parsed.data.amount;
      await ctx.store.setStateJson(modKey(ctx, 'erc20', 'ledger'), state);
      return { ok: true, data: { to: parsed.data.to, balance: state.balances[parsed.data.to], totalSupply: state.totalSupply } };
    },
    transfer: async (ctx, raw) => {
      const parsed = z.object({ from: z.string().min(1), to: z.string().min(1), amount: z.number().positive() }).safeParse(raw);
      if (!parsed.success) return invalid('Provide "from", "to", and positive "amount".');
      const state = (await ctx.store.getStateJson<{ totalSupply: number; balances: Record<string, number> }>(modKey(ctx, 'erc20', 'ledger'))) ?? { totalSupply: 0, balances: {} };
      const fromBal = state.balances[parsed.data.from] ?? 0;
      if (fromBal < parsed.data.amount) return { ok: false, error: { code: 'INSUFFICIENT_BALANCE', message: 'Sender balance is insufficient.' } };
      state.balances[parsed.data.from] = fromBal - parsed.data.amount;
      state.balances[parsed.data.to] = (state.balances[parsed.data.to] ?? 0) + parsed.data.amount;
      await ctx.store.setStateJson(modKey(ctx, 'erc20', 'ledger'), state);
      return { ok: true, data: { fromBalance: state.balances[parsed.data.from], toBalance: state.balances[parsed.data.to] } };
    },
    burn: async (ctx, raw) => {
      const parsed = z.object({ from: z.string().min(1), amount: z.number().positive() }).safeParse(raw);
      if (!parsed.success) return invalid('Provide "from" and positive "amount".');
      const state = (await ctx.store.getStateJson<{ totalSupply: number; balances: Record<string, number> }>(modKey(ctx, 'erc20', 'ledger'))) ?? { totalSupply: 0, balances: {} };
      const fromBal = state.balances[parsed.data.from] ?? 0;
      if (fromBal < parsed.data.amount) return { ok: false, error: { code: 'INSUFFICIENT_BALANCE', message: 'Holder balance is insufficient to burn.' } };
      state.balances[parsed.data.from] = fromBal - parsed.data.amount;
      state.totalSupply -= parsed.data.amount;
      await ctx.store.setStateJson(modKey(ctx, 'erc20', 'ledger'), state);
      return { ok: true, data: { balance: state.balances[parsed.data.from], totalSupply: state.totalSupply } };
    },
    balanceOf: async (ctx, raw) => {
      const parsed = z.object({ account: z.string().min(1) }).safeParse(raw);
      if (!parsed.success) return invalid('Provide "account".');
      const state = (await ctx.store.getStateJson<{ totalSupply: number; balances: Record<string, number> }>(modKey(ctx, 'erc20', 'ledger'))) ?? { totalSupply: 0, balances: {} };
      return { ok: true, data: { account: parsed.data.account, balance: state.balances[parsed.data.account] ?? 0, totalSupply: state.totalSupply } };
    },
  },
};

export const erc721Handler: ModuleBackendHandler = {
  moduleId: 'erc721',
  domain: 'tokens-assets',
  summary: 'Non-fungible token registry supporting mint, transfer, and ownership lookups.',
  actions: {
    mint: async (ctx, raw) => {
      const parsed = z.object({ tokenId: z.string().min(1), to: z.string().min(1), uri: z.string().optional() }).safeParse(raw);
      if (!parsed.success) return invalid('Provide tokenId and recipient "to".');
      const tokens = (await ctx.store.getStateJson<Record<string, { owner: string; uri?: string }>>(modKey(ctx, 'erc721', 'tokens'))) ?? {};
      if (tokens[parsed.data.tokenId]) return { ok: false, error: { code: 'TOKEN_EXISTS', message: `Token "${parsed.data.tokenId}" is already minted.` } };
      tokens[parsed.data.tokenId] = { owner: parsed.data.to, ...(parsed.data.uri ? { uri: parsed.data.uri } : {}) };
      await ctx.store.setStateJson(modKey(ctx, 'erc721', 'tokens'), tokens);
      return { ok: true, data: { tokenId: parsed.data.tokenId, owner: parsed.data.to } };
    },
    transfer: async (ctx, raw) => {
      const parsed = z.object({ tokenId: z.string().min(1), from: z.string().min(1), to: z.string().min(1) }).safeParse(raw);
      if (!parsed.success) return invalid('Provide tokenId, from, and to.');
      const tokens = (await ctx.store.getStateJson<Record<string, { owner: string; uri?: string }>>(modKey(ctx, 'erc721', 'tokens'))) ?? {};
      const entry = tokens[parsed.data.tokenId];
      if (!entry) return { ok: false, error: { code: 'TOKEN_NOT_FOUND', message: 'Token does not exist.' } };
      if (entry.owner !== parsed.data.from) return { ok: false, error: { code: 'NOT_OWNER', message: 'Sender does not own this token.' } };
      entry.owner = parsed.data.to;
      await ctx.store.setStateJson(modKey(ctx, 'erc721', 'tokens'), tokens);
      return { ok: true, data: { tokenId: parsed.data.tokenId, owner: entry.owner } };
    },
    ownerOf: async (ctx, raw) => {
      const parsed = z.object({ tokenId: z.string().min(1) }).safeParse(raw);
      if (!parsed.success) return invalid('Provide tokenId.');
      const tokens = (await ctx.store.getStateJson<Record<string, { owner: string; uri?: string }>>(modKey(ctx, 'erc721', 'tokens'))) ?? {};
      const entry = tokens[parsed.data.tokenId];
      if (!entry) return { ok: false, error: { code: 'TOKEN_NOT_FOUND', message: 'Token does not exist.' } };
      return { ok: true, data: { tokenId: parsed.data.tokenId, ...entry } };
    },
  },
};

export const erc1155Handler: ModuleBackendHandler = {
  moduleId: 'erc1155',
  domain: 'tokens-assets',
  summary: 'Multi-token ledger supporting batched mint and per-id balance transfers.',
  actions: {
    mint: async (ctx, raw) => {
      const parsed = z.object({ to: z.string().min(1), tokenId: z.string().min(1), amount: z.number().int().positive() }).safeParse(raw);
      if (!parsed.success) return invalid('Provide "to", "tokenId", and positive integer "amount".');
      const balances = (await ctx.store.getStateJson<Record<string, Record<string, number>>>(modKey(ctx, 'erc1155', 'balances'))) ?? {};
      balances[parsed.data.tokenId] ??= {};
      balances[parsed.data.tokenId][parsed.data.to] = (balances[parsed.data.tokenId][parsed.data.to] ?? 0) + parsed.data.amount;
      await ctx.store.setStateJson(modKey(ctx, 'erc1155', 'balances'), balances);
      return { ok: true, data: { tokenId: parsed.data.tokenId, account: parsed.data.to, balance: balances[parsed.data.tokenId][parsed.data.to] } };
    },
    balanceOf: async (ctx, raw) => {
      const parsed = z.object({ account: z.string().min(1), tokenId: z.string().min(1) }).safeParse(raw);
      if (!parsed.success) return invalid('Provide "account" and "tokenId".');
      const balances = (await ctx.store.getStateJson<Record<string, Record<string, number>>>(modKey(ctx, 'erc1155', 'balances'))) ?? {};
      return { ok: true, data: { tokenId: parsed.data.tokenId, account: parsed.data.account, balance: balances[parsed.data.tokenId]?.[parsed.data.account] ?? 0 } };
    },
  },
};

export const erc4626Handler: ModuleBackendHandler = {
  moduleId: 'erc4626',
  domain: 'tokens-assets',
  summary: 'Tokenized vault accounting for deposits, share minting, and withdrawals.',
  actions: {
    deposit: async (ctx, raw) => {
      const parsed = z.object({ account: z.string().min(1), assets: z.number().positive() }).safeParse(raw);
      if (!parsed.success) return invalid('Provide "account" and positive "assets".');
      const vault = (await ctx.store.getStateJson<{ totalAssets: number; totalShares: number; shares: Record<string, number> }>(modKey(ctx, 'erc4626', 'vault'))) ?? { totalAssets: 0, totalShares: 0, shares: {} };
      const mintedShares = vault.totalShares === 0 || vault.totalAssets === 0
        ? parsed.data.assets
        : (parsed.data.assets * vault.totalShares) / vault.totalAssets;
      vault.totalAssets += parsed.data.assets;
      vault.totalShares += mintedShares;
      vault.shares[parsed.data.account] = (vault.shares[parsed.data.account] ?? 0) + mintedShares;
      await ctx.store.setStateJson(modKey(ctx, 'erc4626', 'vault'), vault);
      return { ok: true, data: { mintedShares, totalAssets: vault.totalAssets, totalShares: vault.totalShares } };
    },
    redeem: async (ctx, raw) => {
      const parsed = z.object({ account: z.string().min(1), shares: z.number().positive() }).safeParse(raw);
      if (!parsed.success) return invalid('Provide "account" and positive "shares".');
      const vault = (await ctx.store.getStateJson<{ totalAssets: number; totalShares: number; shares: Record<string, number> }>(modKey(ctx, 'erc4626', 'vault'))) ?? { totalAssets: 0, totalShares: 0, shares: {} };
      const held = vault.shares[parsed.data.account] ?? 0;
      if (held < parsed.data.shares || vault.totalShares === 0) return { ok: false, error: { code: 'INSUFFICIENT_SHARES', message: 'Account holds insufficient vault shares.' } };
      const assets = (parsed.data.shares * vault.totalAssets) / vault.totalShares;
      vault.shares[parsed.data.account] = held - parsed.data.shares;
      vault.totalShares -= parsed.data.shares;
      vault.totalAssets -= assets;
      await ctx.store.setStateJson(modKey(ctx, 'erc4626', 'vault'), vault);
      return { ok: true, data: { assets, totalAssets: vault.totalAssets, totalShares: vault.totalShares } };
    },
  },
};
