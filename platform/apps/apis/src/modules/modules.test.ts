import { describe, expect, it } from 'vitest';
import type { ApisStore } from '../db/store.js';
import {
  ALL_MODULE_DOMAINS,
  CORE_MODULE_HANDLERS,
  buildBlueprintContribution,
  executeModuleAction,
  filterModules,
  getAllModules,
  getModuleById,
  getModuleSummary,
  resolveModuleClosure,
  validateModuleParameters,
} from './index.js';
import { resolveDependencyClosure } from './resolver.js';
import type { StudioModuleDefinition } from './types.js';

function createMemoryStore(): ApisStore {
  const state = new Map<string, unknown>();
  return {
    async getStateJson<T>(key: string): Promise<T | null> {
      return state.has(key) ? (structuredClone(state.get(key)) as T) : null;
    },
    async setStateJson(key: string, value: unknown): Promise<void> {
      state.set(key, structuredClone(value));
    },
  } as unknown as ApisStore;
}

describe('Studio 306 modules registry', () => {
  it('loads all 306 distinct modules with zero duplicates across the 10 domains', () => {
    const all = getAllModules();
    const ids = new Set(all.map((m) => m.moduleId));
    expect(all.length).toBe(306);
    expect(ids.size).toBe(306);

    const summary = getModuleSummary();
    expect(summary.total).toBe(306);
    expect(Object.keys(summary.byDomain).sort()).toEqual([...ALL_MODULE_DOMAINS].sort());
    expect(summary.withEntityPresets).toBe(117);
    expect(summary.withParamSchema).toBe(275);
    expect(summary.byBackendStatus.implemented).toBe(CORE_MODULE_HANDLERS.size);
    expect(summary.byDivision.enterprise).toBe(7);
    expect(summary.byDivision.govt).toBe(10);
  });

  it('filters modules by domain, division, backend status, and search query', () => {
    expect(filterModules({ division: 'enterprise' }).length).toBe(7);
    expect(filterModules({ division: 'govt' }).length).toBe(10);
    expect(filterModules({ status: 'implemented' }).length).toBe(16);
    expect(filterModules({ q: 'erc20' }).some((m) => m.moduleId === 'erc20')).toBe(true);
    expect(filterModules({ domain: 'tokens-assets' }).length).toBeGreaterThan(0);
  });

  it('resolves dependency closure and detects cycles cleanly', () => {
    const closure = resolveModuleClosure(['erc20', 'wallet-auth']);
    expect(closure.ordered).toContain('erc20');
    expect(closure.ordered).toContain('wallet-auth');
    expect(closure.cycles).toEqual([]);

    const cyclic = new Map<string, StudioModuleDefinition>([
      ['a', { ...(getModuleById('erc20')!), moduleId: 'a', dependsOn: ['b'] }],
      ['b', { ...(getModuleById('erc20')!), moduleId: 'b', dependsOn: ['a'] }],
    ]);
    const cycleResult = resolveDependencyClosure(cyclic, ['a']);
    expect(cycleResult.cycles.length).toBe(1);
  });

  it('validates module parameters against the real seed schema', () => {
    const ok = validateModuleParameters('erc20', { name: 'Cerulea', symbol: 'CRL', decimals: 18, initialSupply: 1000 });
    expect(ok.valid).toBe(true);

    const bad = validateModuleParameters('erc20', { name: 'Cerulea', symbol: 'TOOLONGSYMBOL', decimals: 99, extra: true });
    expect(bad.valid).toBe(false);
    expect(bad.issues.length).toBeGreaterThanOrEqual(2);
  });

  it('builds Blueprint contributions from real entity presets and actions', () => {
    const contribution = buildBlueprintContribution(['wallet-auth', 'profiles', 'erc20', 'notifications', 'analytics', 'audit-logs', 'rate-limit']);
    expect(contribution.missingIds).toEqual([]);
    expect(contribution.collections.length).toBeGreaterThanOrEqual(10);
    expect(contribution.actions.some((a) => a.moduleId === 'erc20' && a.action === 'mint')).toBe(true);
    expect(contribution.actions.some((a) => a.moduleId === 'wallet-auth' && a.action === 'issueChallenge')).toBe(true);
  });
});

describe('Core stateful module backend handlers', () => {
  it('executes wallet-auth, session-keys, profiles, rbac, and gasless-relayer end to end', async () => {
    const store = createMemoryStore();
    const ctx = { store, deploymentId: 'dep_test', actorId: 'usr_1' };

    const chal = await executeModuleAction(ctx, 'wallet-auth', 'issueChallenge', { address: '0xAbCdEf' });
    expect(chal.ok).toBe(true);
    const nonce = (chal.data as { nonce: string }).nonce;
    const consumed = await executeModuleAction(ctx, 'wallet-auth', 'consumeChallenge', { address: '0xabcdef', nonce });
    expect(consumed.ok).toBe(true);
    const reused = await executeModuleAction(ctx, 'wallet-auth', 'consumeChallenge', { address: '0xabcdef', nonce });
    expect(reused.ok).toBe(false);

    await executeModuleAction(ctx, 'session-keys', 'register', { keyId: 'sk_1', scopes: ['erc20:transfer'], spendLimit: 100 });
    const authOk = await executeModuleAction(ctx, 'session-keys', 'authorize', { keyId: 'sk_1', scope: 'erc20:transfer', amount: 40 });
    expect(authOk.ok).toBe(true);
    const authOver = await executeModuleAction(ctx, 'session-keys', 'authorize', { keyId: 'sk_1', scope: 'erc20:transfer', amount: 70 });
    expect(authOver.ok).toBe(false);

    await executeModuleAction(ctx, 'profiles', 'upsert', { accountId: 'acct_1', displayName: 'Alice' });
    const prof = await executeModuleAction(ctx, 'profiles', 'get', { accountId: 'acct_1' });
    expect((prof.data as { displayName: string }).displayName).toBe('Alice');

    await executeModuleAction(ctx, 'rbac', 'defineRole', { role: 'admin', permissions: ['write'] });
    await executeModuleAction(ctx, 'rbac', 'assignRole', { accountId: 'acct_1', role: 'admin' });
    const allowed = await executeModuleAction(ctx, 'rbac', 'check', { accountId: 'acct_1', permission: 'write' });
    expect((allowed.data as { allowed: boolean }).allowed).toBe(true);

    await executeModuleAction(ctx, 'gasless-relayer', 'setQuota', { accountId: 'acct_1', maxRequests: 1 });
    const r1 = await executeModuleAction(ctx, 'gasless-relayer', 'relay', { accountId: 'acct_1', nonce: 'n1', payloadHash: '0x12345678' });
    expect(r1.ok).toBe(true);
    const r2 = await executeModuleAction(ctx, 'gasless-relayer', 'relay', { accountId: 'acct_1', nonce: 'n2', payloadHash: '0x87654321' });
    expect(r2.ok).toBe(false);
  });

  it('executes erc20, erc721, erc1155, erc4626, proposals, voting, treasury, notifications, rate-limit, audit-logs, analytics', async () => {
    const store = createMemoryStore();
    const ctx = { store, deploymentId: 'dep_test', actorId: 'usr_1' };

    expect((await executeModuleAction(ctx, 'erc20', 'mint', { to: 'alice', amount: 100 })).ok).toBe(true);
    expect((await executeModuleAction(ctx, 'erc20', 'transfer', { from: 'alice', to: 'bob', amount: 40 })).ok).toBe(true);
    expect((await executeModuleAction(ctx, 'erc20', 'burn', { from: 'bob', amount: 10 })).ok).toBe(true);
    const bal = await executeModuleAction(ctx, 'erc20', 'balanceOf', { account: 'bob' });
    expect((bal.data as { balance: number }).balance).toBe(30);

    expect((await executeModuleAction(ctx, 'erc721', 'mint', { tokenId: '1', to: 'alice' })).ok).toBe(true);
    expect((await executeModuleAction(ctx, 'erc721', 'transfer', { tokenId: '1', from: 'alice', to: 'bob' })).ok).toBe(true);
    const owner = await executeModuleAction(ctx, 'erc721', 'ownerOf', { tokenId: '1' });
    expect((owner.data as { owner: string }).owner).toBe('bob');

    expect((await executeModuleAction(ctx, 'erc1155', 'mint', { to: 'alice', tokenId: 'gold', amount: 50 })).ok).toBe(true);
    expect(((await executeModuleAction(ctx, 'erc1155', 'balanceOf', { account: 'alice', tokenId: 'gold' })).data as { balance: number }).balance).toBe(50);

    expect((await executeModuleAction(ctx, 'erc4626', 'deposit', { account: 'alice', assets: 200 })).ok).toBe(true);
    const redeem = await executeModuleAction(ctx, 'erc4626', 'redeem', { account: 'alice', shares: 50 });
    expect((redeem.data as { assets: number }).assets).toBe(50);

    const prop = await executeModuleAction(ctx, 'proposals', 'create', { title: 'Upgrade Quorum', description: 'Raise quorum' });
    const propId = (prop.data as { id: string }).id;
    expect((await executeModuleAction(ctx, 'voting', 'cast', { proposalId: propId, choice: 'for', weight: 10 })).ok).toBe(true);
    const tally = await executeModuleAction(ctx, 'voting', 'tally', { proposalId: propId, quorum: 5 });
    expect((tally.data as { passed: boolean }).passed).toBe(true);

    expect((await executeModuleAction(ctx, 'treasury', 'deposit', { asset: 'USD', amount: 500 })).ok).toBe(true);
    expect((await executeModuleAction(ctx, 'treasury', 'payout', { asset: 'USD', to: 'vendor', amount: 120, reason: 'hosting' })).ok).toBe(true);

    const ntf = await executeModuleAction(ctx, 'notifications', 'send', { recipientId: 'alice', title: 'Hi', body: 'Ready' });
    expect((await executeModuleAction(ctx, 'notifications', 'markRead', { id: (ntf.data as { id: string }).id })).ok).toBe(true);

    expect(((await executeModuleAction(ctx, 'rate-limit', 'check', { key: 'k1', limit: 1 })).data as { allowed: boolean }).allowed).toBe(true);
    expect(((await executeModuleAction(ctx, 'rate-limit', 'check', { key: 'k1', limit: 1 })).data as { allowed: boolean }).allowed).toBe(false);

    const a1 = await executeModuleAction(ctx, 'audit-logs', 'append', { action: 'deploy', resource: 'dep_test' });
    const a2 = await executeModuleAction(ctx, 'audit-logs', 'append', { action: 'verify', resource: 'dep_test' });
    expect((a2.data as { prevHash: string }).prevHash).toBe((a1.data as { hash: string }).hash);

    expect((await executeModuleAction(ctx, 'analytics', 'track', { event: 'tx', value: 2 })).ok).toBe(true);
    expect((await executeModuleAction(ctx, 'analytics', 'track', { event: 'tx', value: 3 })).ok).toBe(true);
    const summary = await executeModuleAction(ctx, 'analytics', 'summary', {});
    expect((summary.data as { counters: Record<string, { count: number; total: number }> }).counters.tx.total).toBe(5);
  });
});
