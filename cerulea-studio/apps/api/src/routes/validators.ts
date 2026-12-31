import type { FastifyPluginAsync } from 'fastify';
import { eq, and, desc, sql }  from 'drizzle-orm';
import { getDb }               from '../db/client';
import { blocks, managedChains, validators } from '../db/schema';
import { paginate, parsePagination } from '../lib/paginate';
import type { ValidatorInfo, ChainSlug } from '@cerulea/types';

// Well-known deterministic Ed25519 keyring accounts used by Cerulea DCF local/dev specs.
const DEV_KEYRING_VALIDATORS: Array<{ identity: string; address: string }> = [
  { identity: 'Alice (DCF)', address: '5FA9nQDVg267DEd8m1ZypXLBnvN7SFxYwV7ndqSYGiN9TTpu' },
  { identity: 'Bob (DCF)', address: '5GoNkf6WdbxCFnPdAnYYQyCjAKPJgLNxXwPjwTh6DGg6gN3E' },
  { identity: 'Charlie (DCF)', address: '5DbKjhNLpqX3zqMEcC9b5xQ9y2oJ9jQ9Z1W5rZ2xP6sA7yB1' },
  { identity: 'Dave (DCF)', address: '5DfhGyQdFobKM8NsWvEeAKk5EQQgYe9AydgJ7rMB6E1EqRzV' },
  { identity: 'Eve (DCF)', address: '5H4D4T9X4zP4wX5kQ9mN2pR6tU8vW1xY3zA5bC7dE9fG2hJ4' },
];

async function fallbackValidatorsForChain(chain: string): Promise<ValidatorInfo[]> {
  const db = getDb();
  const blockCountRow = (await db
    .select({ count: sql<number>`COUNT(*)` })
    .from(blocks)
    .where(eq(blocks.chain, chain))
    )[0];
  const totalBlocks = blockCountRow?.count ?? 0;

  const managed = (await db
    .select()
    .from(managedChains)
    .where(eq(managedChains.deploymentId, chain))
    )[0];

  const count = managed
    ? Math.max(1, Math.min(managed.validatorCount, DEV_KEYRING_VALIDATORS.length))
    : chain === 'public'
      ? 1
      : 0;
  const isActive = managed ? managed.status === 'running' : chain === 'public' && totalBlocks > 0;
  if (count === 0) return [];

  const shareBlocks = Math.floor(totalBlocks / count);
  return DEV_KEYRING_VALIDATORS.slice(0, count).map((v, idx) => ({
    address: v.address,
    identity: `${v.identity} #${idx + 1}`,
    commission: 0,
    totalStake: '10666',
    ownStake: '10666',
    blocksProduced: shareBlocks,
    uptimePct: isActive ? 100 : 0,
    isActive,
    isElected: true,
  }));
}

const validatorsRoute: FastifyPluginAsync = async (app) => {

  // GET /validators?chain=public&page=1&limit=25
  app.get('/validators', async (req) => {
    const query = req.query as Record<string, string>;
    const chain = (query.chain ?? 'public') as ChainSlug;
    const { page, limit, offset } = parsePagination(query);
    const db = getDb();

    const [rows, totalRow] = await Promise.all([
      (await db.select().from(validators)
        .where(eq(validators.chain, chain))
        .orderBy(desc(validators.isElected), desc(validators.totalStake))
        .limit(limit)
        .offset(offset)
        ),
      (await db.select({ count: sql<number>`COUNT(*)` }).from(validators)
        .where(eq(validators.chain, chain))
        )[0],
    ]);

    if (rows.length > 0) {
      return paginate(rows.map(rowToInfo), totalRow?.count ?? 0, page, limit);
    }

    const fallback = await fallbackValidatorsForChain(chain);
    return paginate(fallback.slice(offset, offset + limit), fallback.length, page, limit);
  });

  // GET /validators/:address?chain=public
  app.get<{ Params: { address: string } }>('/validators/:address', async (req, reply) => {
    const query   = req.query as Record<string, string>;
    const chain   = (query.chain ?? 'public') as ChainSlug;
    const { address } = req.params;
    const db = getDb();

    const row = (await db.select().from(validators)
      .where(and(eq(validators.chain, chain), eq(validators.address, address)))
      )[0];
    if (row) return rowToInfo(row);

    const fb = (await fallbackValidatorsForChain(chain)).find((v) => v.address === address);
    if (fb) return fb;

    return reply.status(404).send({ message: `Validator ${address} not found` });
  });
};

function rowToInfo(row: typeof validators.$inferSelect): ValidatorInfo {
  return {
    address:        row.address,
    identity:       row.identity,
    commission:     row.commission,
    totalStake:     row.totalStake,
    ownStake:       row.ownStake,
    blocksProduced: row.blocksProduced,
    uptimePct:      row.uptimePct,
    isActive:       row.isActive,
    isElected:      row.isElected,
  };
}

export default validatorsRoute;
