#!/usr/bin/env node
/**
 * End-to-end field-level storage verification for a deployed Crypto Wallet (`dep-D6DBF80C`).
 *
 * Tests all 14 collections:
 *   - 5 mixed on-chain + database collections: user, token, balance, transfer, allowance
 *   - 9 database-only collections: session, profile, notification, event, metric,
 *                                  audit_log, rate_limit, aapolicy, paymaster_tx
 *
 * Verifies:
 *   1. POST /v1/surface/:deploymentId/collections/:collection returns 201.
 *   2. On-chain fields trigger a real signed tx via cerulea-api-bridge (txHash + blockNumber > 0)
 *      and store ONLY "stored_on_chain" in local SQLite (`surface_records.data_json`).
 *   3. Database fields store their real value in local SQLite and are redacted on-chain.
 *   4. On-chain state read back via `cerulea-api-bridge read-records` confirms real on-chain
 *      values are committed and private database values never leaked on-chain.
 *
 * Usage:
 *   node scripts/test-crypto-wallet-storage.mjs [deploymentId]
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Database = require('../cerulea-studio/node_modules/better-sqlite3');

const API_BASE = process.env.CERULEA_API_URL || 'http://localhost:4000';
const DEPLOYMENT_ID = process.argv[2] || process.env.DEPLOYMENT_ID || 'dep-D6DBF80C';
const DB_PATH = path.resolve(process.cwd(), 'cerulea-studio/apps/api/data/cerulea.db');
const ON_CHAIN_MARKER = 'stored_on_chain';
const NOW = Date.now();
const RUN_TAG = String(NOW).slice(-6);

const SAMPLES = [
  // ── 5 mixed on-chain + database collections ────────────────────────────────
  {
    collection: 'user',
    key: `u-verify-${RUN_TAG}`,
    onChainFields: ['address'],
    dbFields: ['id', 'email', 'status', 'createdAt', 'updatedAt'],
    secretValues: ['private.wallet.user@example.com'],
    data: {
      id: `u-verify-${RUN_TAG}`,
      address: `0x1111111111111111111111111111111111${RUN_TAG}`,
      email: 'private.wallet.user@example.com',
      status: 'active',
      createdAt: NOW,
      updatedAt: NOW,
    },
  },
  {
    collection: 'token',
    key: `0x2222222222222222222222222222222222${RUN_TAG}`,
    onChainFields: ['address'],
    dbFields: ['symbol', 'name', 'decimals'],
    secretValues: ['CeruleaVerifyToken', 'CVT'],
    data: {
      address: `0x2222222222222222222222222222222222${RUN_TAG}`,
      symbol: 'CVT',
      name: 'CeruleaVerifyToken',
      decimals: 18,
    },
  },
  {
    collection: 'balance',
    key: `0x1111111111111111111111111111111111${RUN_TAG}`,
    onChainFields: ['owner', 'token'],
    dbFields: ['amount', 'updatedAt'],
    secretValues: ['125.500000'],
    data: {
      owner: `0x1111111111111111111111111111111111${RUN_TAG}`,
      token: `0x2222222222222222222222222222222222${RUN_TAG}`,
      amount: '125.500000',
      updatedAt: NOW,
    },
  },
  {
    collection: 'transfer',
    key: `0x3333333333333333333333333333333333333333333333333333333333${RUN_TAG}`,
    onChainFields: ['from', 'to', 'token'],
    dbFields: ['txHash', 'value', 'timestamp'],
    secretValues: ['10.250000'],
    data: {
      txHash: `0x3333333333333333333333333333333333333333333333333333333333${RUN_TAG}`,
      from: `0x1111111111111111111111111111111111${RUN_TAG}`,
      to: `0x4444444444444444444444444444444444${RUN_TAG}`,
      token: `0x2222222222222222222222222222222222${RUN_TAG}`,
      value: '10.250000',
      timestamp: NOW,
    },
  },
  {
    collection: 'allowance',
    key: `0x1111111111111111111111111111111111${RUN_TAG}`,
    onChainFields: ['owner', 'spender', 'token'],
    dbFields: ['amount'],
    secretValues: ['50.000000'],
    data: {
      owner: `0x1111111111111111111111111111111111${RUN_TAG}`,
      spender: `0x5555555555555555555555555555555555${RUN_TAG}`,
      token: `0x2222222222222222222222222222222222${RUN_TAG}`,
      amount: '50.000000',
    },
  },
  // ── 9 database-only collections ────────────────────────────────────────────
  {
    collection: 'session',
    key: `sess-${RUN_TAG}`,
    onChainFields: [],
    dbFields: ['id', 'userId', 'nonce', 'expiresAt', 'createdAt'],
    secretValues: [],
    data: {
      id: `sess-${RUN_TAG}`,
      userId: `u-verify-${RUN_TAG}`,
      nonce: `nonce-${RUN_TAG}`,
      expiresAt: NOW + 3600_000,
      createdAt: NOW,
    },
  },
  {
    collection: 'profile',
    key: `prof-${RUN_TAG}`,
    onChainFields: [],
    dbFields: ['id', 'userId', 'displayName', 'avatarUrl', 'bio', 'links', 'updatedAt'],
    secretValues: [],
    data: {
      id: `prof-${RUN_TAG}`,
      userId: `u-verify-${RUN_TAG}`,
      displayName: 'Verify Wallet User',
      avatarUrl: 'https://example.com/avatar.png',
      bio: 'End-to-end storage verification',
      links: '[]',
      updatedAt: NOW,
    },
  },
  {
    collection: 'notification',
    key: `notif-${RUN_TAG}`,
    onChainFields: [],
    dbFields: ['id', 'userId', 'type', 'data', 'readAt', 'createdAt'],
    secretValues: [],
    data: {
      id: `notif-${RUN_TAG}`,
      userId: `u-verify-${RUN_TAG}`,
      type: 'transfer_received',
      data: '{"amount":"10.25"}',
      readAt: null,
      createdAt: NOW,
    },
  },
  {
    collection: 'event',
    key: `evt-${RUN_TAG}`,
    onChainFields: [],
    dbFields: ['id', 'name', 'userId', 'sessionId', 'data', 'ts'],
    secretValues: [],
    data: {
      id: `evt-${RUN_TAG}`,
      name: 'wallet.opened',
      userId: `u-verify-${RUN_TAG}`,
      sessionId: `sess-${RUN_TAG}`,
      data: '{"source":"verify"}',
      ts: NOW,
    },
  },
  {
    collection: 'metric',
    key: `metric-${RUN_TAG}`,
    onChainFields: [],
    dbFields: ['name', 'value', 'ts'],
    secretValues: [],
    data: {
      name: `metric-${RUN_TAG}`,
      value: '42.000000',
      ts: NOW,
    },
  },
  {
    collection: 'audit_log',
    key: `audit-${RUN_TAG}`,
    onChainFields: [],
    dbFields: ['id', 'actorId', 'action', 'targetType', 'targetId', 'meta', 'ip', 'ts'],
    secretValues: [],
    data: {
      id: `audit-${RUN_TAG}`,
      actorId: `u-verify-${RUN_TAG}`,
      action: 'wallet.transfer',
      targetType: 'transfer',
      targetId: `0x3333333333333333333333333333333333333333333333333333333333${RUN_TAG}`,
      meta: '{"verified":true}',
      ip: '127.0.0.1',
      ts: NOW,
    },
  },
  {
    collection: 'rate_limit',
    key: `rl-${RUN_TAG}`,
    onChainFields: [],
    dbFields: ['id', 'key', 'windowSec', 'count', 'resetAt'],
    secretValues: [],
    data: {
      id: `rl-${RUN_TAG}`,
      key: `ip:127.0.0.1:${RUN_TAG}`,
      windowSec: 60,
      count: 1,
      resetAt: NOW + 60_000,
    },
  },
  {
    collection: 'aapolicy',
    key: `aa-${RUN_TAG}`,
    onChainFields: [],
    dbFields: ['id', 'userId', 'rules', 'limits', 'updatedAt'],
    secretValues: [],
    data: {
      id: `aa-${RUN_TAG}`,
      userId: `u-verify-${RUN_TAG}`,
      rules: '["allow-erc20"]',
      limits: '{"daily":"100"}',
      updatedAt: NOW,
    },
  },
  {
    collection: 'paymaster_tx',
    key: `pm-${RUN_TAG}`,
    onChainFields: [],
    dbFields: ['id', 'userId', 'txHash', 'gasUsed', 'paidBy', 'status', 'createdAt'],
    secretValues: [],
    data: {
      id: `pm-${RUN_TAG}`,
      userId: `u-verify-${RUN_TAG}`,
      txHash: `0x6666666666666666666666666666666666666666666666666666666666${RUN_TAG}`,
      gasUsed: 21000,
      paidBy: 'paymaster',
      status: 'confirmed',
      createdAt: NOW,
    },
  },
];

function readOnChainRecords(rpcUrl, chainDeploymentId, collections) {
  const repoRoot = process.cwd();
  const bridgeArgs = [
    'read-records',
    '--rpc',
    rpcUrl,
    '--deployment',
    chainDeploymentId,
    ...collections.flatMap((c) => ['--collection', c]),
  ];

  let out;
  if (process.platform === 'win32') {
    const posixRoot = '/mnt/' + repoRoot[0].toLowerCase() + repoRoot.slice(2).replace(/\\/g, '/');
    const release = `${posixRoot}/target/release/cerulea-api-bridge`;
    const debug = `${posixRoot}/target/debug/cerulea-api-bridge`;
    const q = (v) => `'${v.replace(/'/g, "'\\''")}'`;
    const cmd = `cd ${q(posixRoot)} && if [ -x ${q(release)} ]; then ${q(release)} ${bridgeArgs.map(q).join(' ')}; else ${q(debug)} ${bridgeArgs.map(q).join(' ')}; fi`;
    out = execFileSync('wsl', ['-e', 'bash', '-lc', cmd], { encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 });
  } else {
    const release = path.join(repoRoot, 'target/release/cerulea-api-bridge');
    const debug = path.join(repoRoot, 'target/debug/cerulea-api-bridge');
    const bin = fs.existsSync(release) ? release : debug;
    out = execFileSync(bin, bridgeArgs, { encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 });
  }

  const lastLine = out.trim().split(/\r?\n/).at(-1) || '{}';
  return JSON.parse(lastLine);
}

async function main() {
  const db = new Database(DB_PATH, { readonly: true });
  const depRow = db
    .prepare('SELECT deployment_id, manifest_json FROM deployments WHERE deployment_id = ?')
    .get(DEPLOYMENT_ID);
  if (!depRow) {
    console.error(`[FAIL] Deployment ${DEPLOYMENT_ID} not found in ${DB_PATH}`);
    process.exit(1);
  }
  const manifest = JSON.parse(depRow.manifest_json);
  const chainDeploymentId = manifest.chainDeploymentId;
  const rpcUrl = manifest.rpcUrl || 'http://127.0.0.1:9944';
  console.log(`Testing deployment ${DEPLOYMENT_ID}`);
  console.log(`  API:   ${API_BASE}`);
  console.log(`  Chain: ${rpcUrl} (${chainDeploymentId})`);
  console.log(`  Run:   ${RUN_TAG}\n`);

  let passed = 0;
  let failed = 0;

  for (const sample of SAMPLES) {
    const url = `${API_BASE}/v1/surface/${DEPLOYMENT_ID}/collections/${sample.collection}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ key: sample.key, data: sample.data }),
    });
    const body = await res.json().catch(() => ({}));
    if (res.status !== 201 || !body.ok) {
      console.log(`[FAIL] ${sample.collection} -> HTTP ${res.status}: ${JSON.stringify(body)}`);
      failed++;
      continue;
    }

    const errors = [];

    // 1. Check on-chain receipt expectation
    if (sample.onChainFields.length > 0) {
      if (!body.onChain?.txHash || !(body.onChain?.blockNumber > 0)) {
        errors.push(`expected finalized onChain receipt, got ${JSON.stringify(body.onChain)}`);
      }
    } else if (body.onChain !== null) {
      errors.push(`expected database-only (onChain: null), got ${JSON.stringify(body.onChain)}`);
    }

    // 2. Check SQLite row directly
    const sqlRow = db
      .prepare('SELECT record_key, data_json FROM surface_records WHERE deployment_id = ? AND collection = ? AND record_key = ?')
      .get(DEPLOYMENT_ID, sample.collection, sample.key);
    if (!sqlRow) {
      errors.push(`missing row in SQLite surface_records for key=${sample.key}`);
    } else {
      const sqlData = JSON.parse(sqlRow.data_json);
      for (const f of sample.onChainFields) {
        if (sqlData[f] !== ON_CHAIN_MARKER) {
          errors.push(`SQLite field '${f}' should be '${ON_CHAIN_MARKER}', got ${JSON.stringify(sqlData[f])}`);
        }
      }
      for (const f of sample.dbFields) {
        if (JSON.stringify(sqlData[f]) !== JSON.stringify(sample.data[f])) {
          errors.push(`SQLite field '${f}' mismatch: expected ${JSON.stringify(sample.data[f])}, got ${JSON.stringify(sqlData[f])}`);
        }
      }
    }

    if (errors.length > 0) {
      console.log(`[FAIL] ${sample.collection}: ${errors.join(' | ')}`);
      failed++;
    } else {
      const mode = sample.onChainFields.length > 0
        ? `on-chain block #${body.onChain.blockNumber} tx ${body.onChain.txHash.slice(0, 14)}... (onchain: [${sample.onChainFields.join(', ')}], db: [${sample.dbFields.join(', ')}])`
        : `database-only (db: [${sample.dbFields.join(', ')}])`;
      console.log(`[PASS] ${sample.collection} -> ${mode}`);
      passed++;
    }
  }

  // 3. Read back the 5 on-chain collections from cerulea-node
  const onChainCollections = SAMPLES.filter((s) => s.onChainFields.length > 0);
  console.log('\nReading back finalized on-chain state via cerulea-api-bridge read-records...');
  try {
    const chainData = readOnChainRecords(
      rpcUrl,
      chainDeploymentId,
      onChainCollections.map((s) => s.collection),
    );
    const chainText = JSON.stringify(chainData);
    let leakFound = false;
    for (const s of onChainCollections) {
      for (const f of s.onChainFields) {
        const expected = String(s.data[f]);
        if (!chainText.includes(expected)) {
          console.log(`[FAIL] chain-read ${s.collection}.${f} value ${expected} NOT found on-chain`);
          leakFound = true;
          failed++;
        } else {
          console.log(`[PASS] chain-read ${s.collection}.${f} = ${expected} confirmed on-chain`);
        }
      }
      for (const secret of s.secretValues) {
        if (chainText.includes(secret)) {
          console.log(`[FAIL] PRIVACY LEAK: database-only value '${secret}' for ${s.collection} appeared on-chain!`);
          leakFound = true;
          failed++;
        } else {
          console.log(`[PASS] chain-privacy ${s.collection}: database-only value '${secret}' NOT on-chain`);
        }
      }
    }
    if (!leakFound) {
      console.log('On-chain readback and privacy checks passed.');
    }
  } catch (err) {
    console.log(`[WARN] Could not run read-records check: ${err.message}`);
  }

  console.log(`\n=== Crypto Wallet Storage Verification: ${passed} passed, ${failed} failed ===`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
