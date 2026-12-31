/**
 * Block indexer — connects to chain nodes, processes every block,
 * and persists decoded data into PostgreSQL.
 *
 * Lifecycle per chain:
 *  1. startIndexer()  → attempt to connect each configured chain
 *  2. Backfill the last BACKFILL_BLOCKS blocks from history
 *  3. Poll for new blocks every POLL_INTERVAL ms
 *  4. Connection errors are caught and retried with exponential back-off
 */
import { getClient, isChainConfigured, registerDynamicChain, unregisterDynamicChain } from './substrate';
import { parseBlock, parseExtrinsic }   from './parser';
import { getDb }                        from '../db/client';
import { blocks, extrinsics, accounts, validators, contracts, managedChains } from '../db/schema';
import { systemAccountKey, sessionValidatorsKey, decodeAccountInfo, decodeVecAccountId32, ss58Encode } from './scale';
import { eq, and, lte, sql }            from 'drizzle-orm';
import type { CeruleaNodeClient }       from './rpc-client';

type ChainKey = string;
const CHAINS: ChainKey[] = ['public', 'private'];
const activeIndexers = new Set<string>();
const BACKFILL  = Math.max(0, parseInt(process.env.BACKFILL_BLOCKS ?? '200', 10));
const POLL_MS   = parseInt(process.env.POLL_INTERVAL_MS ?? '3000', 10);
const VAL_EVERY = 50; // refresh validators every N blocks

function sleep(ms: number) { return new Promise<void>(r => setTimeout(r, ms)); }

export function startDynamicChainIndexer(chain: string, rpcUrl: string): void {
  if (activeIndexers.has(chain)) return;
  activeIndexers.add(chain);
  registerDynamicChain(chain, rpcUrl);
  indexChain(chain).catch((err) => {
    activeIndexers.delete(chain);
    console.error(`[indexer] ${chain} fatal error:`, err);
  });
}

export function stopDynamicChainIndexer(chain: string): void {
  activeIndexers.delete(chain);
  unregisterDynamicChain(chain);
  console.log(`[indexer] ${chain} stopped`);
}

async function isManagedChainStillRunning(chain: string): Promise<boolean> {
  if (CHAINS.includes(chain)) return true;
  try {
    const db = getDb();
    const row = (await db
      .select({ status: managedChains.status })
      .from(managedChains)
      .where(eq(managedChains.deploymentId, chain))
      )[0];
    return row?.status === 'running';
  } catch {
    return false;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Entry point
// ─────────────────────────────────────────────────────────────────────────────
export async function startIndexer(): Promise<void> {
  for (const chain of CHAINS) {
    if (!isChainConfigured(chain)) {
      console.log(`[indexer] ${chain} chain not configured — skipping`);
      continue;
    }
    if (activeIndexers.has(chain)) continue;
    activeIndexers.add(chain);
    indexChain(chain).catch((err) => {
      activeIndexers.delete(chain);
      console.error(`[indexer] ${chain} fatal error:`, err);
    });
  }

  // Re-attach indexers for any running managed private chains
  try {
    const db = getDb();
    const running = (await db.select().from(managedChains).where(eq(managedChains.status, 'running')));
    for (const c of running) {
      if (c.rpcUrl) {
        console.log(`[indexer] attaching managed private chain ${c.deploymentId} (${c.rpcUrl})`);
        startDynamicChainIndexer(c.deploymentId, c.rpcUrl);
      }
    }
  } catch (err) {
    console.warn('[indexer] could not load managed private chains:', err);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Per-chain indexer loop (polls for new blocks)
// ─────────────────────────────────────────────────────────────────────────────
async function indexChain(chain: ChainKey): Promise<void> {
  let backfillDone = false;

  while (activeIndexers.has(chain) && await isManagedChainStillRunning(chain)) {
    try {
      const client = await getClient(chain);

      if (!backfillDone && BACKFILL > 0) {
        await backfillChain(client, chain, BACKFILL);
        backfillDone = true;
      }

      let lastBlock = -1;
      console.log(`[indexer] ${chain} — polling for new blocks every ${POLL_MS} ms`);

      while (activeIndexers.has(chain) && await isManagedChainStillRunning(chain)) {
        await sleep(POLL_MS);
        if (!activeIndexers.has(chain) || !(await isManagedChainStillRunning(chain))) break;
        if (!client.isConnected) break; // reconnecting; exit inner loop

        try {
          const headHash   = await client.getBlockHash();
          const headHeader = await client.getHeader(headHash);
          const headNum    = parseInt(headHeader.number, 16);

          if (headNum > lastBlock) {
            const from = lastBlock < 0 ? headNum : lastBlock + 1;
            for (let n = from; n <= headNum; n++) {
              const hash = await client.getBlockHash(n);
              await processBlock(client, chain, hash, n);
            }
            lastBlock = headNum;

            if (headNum % VAL_EVERY === 0) {
              refreshValidators(client, chain).catch(console.error);
            }
          }
          await markFinalizedExtrinsics(client, chain);
        } catch (err) {
          console.warn(`[indexer] ${chain} poll error:`, err);
          break;
        }
      }
    } catch (err) {
      if (!activeIndexers.has(chain) || !(await isManagedChainStillRunning(chain))) break;
      console.warn(`[indexer] ${chain} connection error:`, err);
    }

    if (!activeIndexers.has(chain) || !(await isManagedChainStillRunning(chain))) break;
    await sleep(10_000);
  }

  activeIndexers.delete(chain);
  if (!CHAINS.includes(chain)) {
    unregisterDynamicChain(chain);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Backfill
// ─────────────────────────────────────────────────────────────────────────────
async function backfillChain(
  client: CeruleaNodeClient,
  chain:  ChainKey,
  count:  number,
): Promise<void> {
  const db = getDb();

  const headHash   = await client.getBlockHash();
  const headHeader = await client.getHeader(headHash);
  const headNum    = parseInt(headHeader.number, 16);

  // Detect chain wipe / reset (different genesis hash or head lower than indexed max)
  const storedGenesis = (await db.select({ hash: blocks.hash })
    .from(blocks)
    .where(and(eq(blocks.chain, chain), eq(blocks.number, 0)))
    )[0];
  const liveGenesisHash = await client.getBlockHash(0);
  const existingRowBefore = (await db.select({ max: sql<number>`MAX(number)` })
    .from(blocks).where(eq(blocks.chain, chain)))[0];
  const prevMax = existingRowBefore?.max ?? -1;

  if ((storedGenesis && storedGenesis.hash !== liveGenesisHash) || (prevMax >= 0 && headNum < prevMax)) {
    console.log(`[indexer] ${chain} — detected chain reset (prev max #${prevMax}, live head #${headNum}); clearing stale rows`);
    await db.delete(extrinsics).where(eq(extrinsics.chain, chain));
    await db.delete(blocks).where(eq(blocks.chain, chain));
    await db.delete(accounts).where(eq(accounts.chain, chain));
    await db.delete(validators).where(eq(validators.chain, chain));
    await db.delete(contracts).where(eq(contracts.chain, chain));
  }

  const existingRow = (await db.select({ max: sql<number>`MAX(number)` })
    .from(blocks).where(eq(blocks.chain, chain)))[0];
  const latestIndexed = existingRow?.max ?? -1;

  const startBlock = Math.max(0, headNum - count + 1);
  const needed: number[] = [];
  for (let n = startBlock; n <= headNum; n++) {
    if (n > latestIndexed) needed.push(n);
  }

  if (needed.length === 0) {
    console.log(`[indexer] ${chain} — backfill up to date (latest: #${latestIndexed})`);
    return;
  }

  console.log(`[indexer] ${chain} — backfilling #${needed[0]}–#${needed[needed.length - 1]} (${needed.length} blocks)`);

  const BATCH = 10;
  for (let i = 0; i < needed.length; i += BATCH) {
    await Promise.all(
      needed.slice(i, i + BATCH).map(async (n) => {
        try {
          const hash = await client.getBlockHash(n);
          await processBlock(client, chain, hash, n);
        } catch (err) {
          console.warn(`[indexer] ${chain} backfill failed for #${n}:`, err);
        }
      })
    );
  }

  console.log(`[indexer] ${chain} — backfill complete`);
  await markFinalizedExtrinsics(client, chain);
}

async function markFinalizedExtrinsics(
  client: CeruleaNodeClient,
  chain:  ChainKey,
): Promise<void> {
  try {
    const finHash = await client.getFinalizedHead();
    if (!finHash) return;
    const finHeader = await client.getHeader(finHash);
    const finNum = finHeader?.number ? parseInt(finHeader.number, 16) : -1;
    if (finNum < 0) return;

    const db = getDb();
    await db.update(extrinsics)
      .set({ status: 'success' })
      .where(
        and(
          eq(extrinsics.chain, chain),
          eq(extrinsics.status, 'pending'),
          lte(extrinsics.blockNumber, finNum),
        ),
      )
      ;
  } catch (err) {
    console.warn(`[indexer] ${chain} finalized status update error:`, err);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Process one block
// ─────────────────────────────────────────────────────────────────────────────
async function processBlock(
  client: CeruleaNodeClient,
  chain:  ChainKey,
  hash:   string,
  number: number,
): Promise<void> {
  const db = getDb();

  // Skip if already indexed
  if ((await db.select({ id: blocks.id }).from(blocks)
    .where(and(eq(blocks.chain, chain), eq(blocks.number, number))))[0]) return;

  const raw = await client.getBlock(hash);

  const prevRow = (await db.select({ timestampMs: blocks.timestampMs })
    .from(blocks)
    .where(and(eq(blocks.chain, chain), eq(blocks.number, number - 1)))
    )[0];

  const parsed = parseBlock(hash, raw, null, prevRow?.timestampMs ?? null);

  await db.insert(blocks).values({
    chain,
    number:         parsed.number,
    hash:           parsed.hash,
    parentHash:     parsed.parentHash,
    stateRoot:      parsed.stateRoot,
    extrinsicsRoot: parsed.extrinsicsRoot,
    timestampMs:    parsed.timestampMs,
    author:         parsed.author,
    txCount:        parsed.txCount,
    blockTimeMs:    parsed.blockTimeMs,
    weight:         parsed.weight,
    sizeBytes:      parsed.sizeBytes,
    eventsCount:    parsed.eventsCount,
  }).onConflictDoNothing();

  for (const [idx, extHex] of raw.block.extrinsics.entries()) {
    try {
      const p = parseExtrinsic(extHex, idx, number, hash, parsed.timestampMs);
      await db.insert(extrinsics).values({
        chain,
        hash:         p.hash,
        blockNumber:  p.blockNumber,
        blockHash:    p.blockHash,
        indexInBlock: p.indexInBlock,
        timestampMs:  p.timestampMs,
        fromAddress:  p.fromAddress,
        toAddress:    p.toAddress,
        value:        p.value,
        fee:          p.fee,
        status:       p.status,
        section:      p.section,
        method:       p.method,
        nonce:        p.nonce,
        callData:     p.callData,
        decodedCall:  p.decodedCall,
        eventsJson:   p.eventsJson,
      }).onConflictDoNothing();

      if (p.fromAddress) {
        upsertAccountFromChain(client, chain, p.fromAddress, number).catch(() => {});
      }
    } catch (err) {
      console.warn(`[indexer] ${chain} failed to parse ext #${idx} in block #${number}:`, err);
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Account balance upsert
// ─────────────────────────────────────────────────────────────────────────────
async function upsertAccountFromChain(
  client:      CeruleaNodeClient,
  chain:       ChainKey,
  address:     string,
  blockNumber: number,
): Promise<void> {
  const db = getDb();
  try {
    // Decode SS58 address back to raw AccountId32
    const accountId = ss58ToBytes(address);
    if (!accountId) return;

    const storageKey = systemAccountKey(accountId);
    const raw = await client.getStorage(storageKey);
    if (!raw) return;

    const { nonce, free, reserved } = decodeAccountInfo(raw);
    await db.insert(accounts).values({
      chain, address,
      freeBalance:     free.toString(),
      reservedBalance: reserved.toString(),
      nonce,
      lastSeenBlock:   blockNumber,
      updatedAt:       Date.now(),
    }).onConflictDoUpdate({
      target: [accounts.chain, accounts.address],
      set: {
        freeBalance:     free.toString(),
        reservedBalance: reserved.toString(),
        nonce,
        lastSeenBlock:   blockNumber,
        updatedAt:       Date.now(),
      },
    });
  } catch {
    // Non-critical — skip
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Validator refresh
// ─────────────────────────────────────────────────────────────────────────────
async function refreshValidators(client: CeruleaNodeClient, chain: ChainKey): Promise<void> {
  const db = getDb();
  try {
    const raw = await client.getStorage(sessionValidatorsKey());
    if (!raw) return;

    const accountIds = decodeVecAccountId32(raw);
    const elected = accountIds.map(id => ss58Encode(id));

    for (const address of elected) {
      const blocksRow = (await db.select({ count: sql<number>`COUNT(*)` })
        .from(blocks)
        .where(and(eq(blocks.chain, chain), eq(blocks.author, address)))
        )[0];

      await db.insert(validators).values({
        chain, address,
        identity:       null,
        commission:     0,
        totalStake:     '0',
        ownStake:       '0',
        blocksProduced: blocksRow?.count ?? 0,
        uptimePct:      100,
        isActive:       true,
        isElected:      true,
        updatedAt:      Date.now(),
      }).onConflictDoUpdate({
        target: [validators.chain, validators.address],
        set: {
          blocksProduced: blocksRow?.count ?? 0,
          isActive:       true,
          isElected:      true,
          updatedAt:      Date.now(),
        },
      });
    }

    // Mark previously-elected validators no longer in the set
    if (elected.length > 0) {
      await db.update(validators)
        .set({ isElected: false, updatedAt: Date.now() })
        .where(
          and(
            eq(validators.chain, chain),
            eq(validators.isElected, true),
            sql`address NOT IN (${sql.raw(elected.map(() => '?').join(','))})`,
          )
        )
        ;
    }

    console.log(`[indexer] ${chain} — refreshed ${elected.length} validators`);
  } catch (err) {
    console.warn(`[indexer] ${chain} validator refresh error:`, err);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Utility: decode SS58 → raw 32-byte AccountId
// ─────────────────────────────────────────────────────────────────────────────
const BASE58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

function ss58ToBytes(address: string): Buffer | null {
  try {
    let n = 0n;
    for (const c of address) {
      const idx = BASE58.indexOf(c);
      if (idx < 0) return null;
      n = n * 58n + BigInt(idx);
    }
    const bytes: number[] = [];
    while (n > 0n) { bytes.unshift(Number(n & 0xffn)); n >>= 8n; }
    const buf = Buffer.from(bytes);
    // Prefix length: 1 byte if first byte < 64, else 2 bytes
    const prefixLen = buf[0] < 64 ? 1 : 2;
    return buf.slice(prefixLen, prefixLen + 32);
  } catch { return null; }
}
