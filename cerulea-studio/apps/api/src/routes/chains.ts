import crypto from 'node:crypto';
import type { FastifyPluginAsync } from 'fastify';
import { asc, desc, eq } from 'drizzle-orm';
import { getDb } from '../db/client';
import { deploymentRuns, deploymentStages, managedChains } from '../db/schema';
import {
  cleanupChainDir,
  spawnValidatorNodes,
  stopChainProcesses,
  tailChainLogs,
} from '../lib/deployment/chainLauncher';
import {
  executeDeploymentPipeline,
  type DeploymentTargetMode,
} from '../lib/deployment/deploymentPipeline';
import { startDynamicChainIndexer, stopDynamicChainIndexer } from '../indexer/index';

async function probeHeadBlock(rpcUrl: string): Promise<number | null> {
  try {
    const res = await fetch(rpcUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'chain_getHeader', params: [] }),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { result?: { number?: string } };
    return body.result?.number ? parseInt(body.result.number, 16) : null;
  } catch {
    return null;
  }
}

const chainsRoute: FastifyPluginAsync = async (app) => {
  // ── Execute full 7-stage deployment pipeline (API-037..API-043) ───────────
  app.post('/v1/deployments/execute', async (req, reply) => {
    const body = (req.body ?? {}) as {
      deploymentId?: string;
      projectId?: string;
      projectName?: string;
      targetMode?: DeploymentTargetMode;
      blueprint?: Record<string, any>;
      schemaEntities?: Array<{
        name?: string;
        id?: string;
        fields?: Array<{ name?: string; storage?: string; onChain?: boolean }>;
      }> | null;
      substrate?: 'native' | 'wasm' | 'evm';
      dcfProfile?: string;
      region?: string;
      validatorCount?: number;
      chainSpec?: string;
      existingRpcUrl?: string | null;
      actor?: string;
    };

    const projectId = (body.projectId ?? '').trim();
    const projectName = (body.projectName ?? 'Cerulea Project').trim();
    if (!projectId || !body.blueprint) {
      return reply.status(400).send({ error: 'projectId and blueprint are required.' });
    }
    const deploymentId = (body.deploymentId ?? '').trim() || `dep-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const targetMode: DeploymentTargetMode =
      body.targetMode === 'local_private' || body.targetMode === 'live_host'
        ? body.targetMode
        : 'existing_network';

    const result = await executeDeploymentPipeline({
      deploymentId,
      projectId,
      projectName,
      targetMode,
      blueprint: body.blueprint,
      schemaEntities: body.schemaEntities ?? null,
      substrate: body.substrate,
      dcfProfile: body.dcfProfile,
      region: body.region,
      validatorCount: body.validatorCount,
      chainSpec: body.chainSpec,
      existingRpcUrl: body.existingRpcUrl ?? null,
      actor: body.actor,
    });

    return reply.status(result.ok ? 201 : 422).send(result);
  });

  // ── Inspect 7-stage deployment run status ─────────────────────────────────
  app.get<{ Params: { deploymentId: string } }>(
    '/v1/deployments/:deploymentId/status',
    async (req, reply) => {
      const db = getDb();
      const [run] = await db
        .select()
        .from(deploymentRuns)
        .where(eq(deploymentRuns.deploymentId, req.params.deploymentId))
        .limit(1);
      if (!run) {
        return reply.status(404).send({ error: `Deployment run not found: ${req.params.deploymentId}` });
      }
      const stages = await db
        .select()
        .from(deploymentStages)
        .where(eq(deploymentStages.deploymentId, req.params.deploymentId))
        .orderBy(asc(deploymentStages.stageNumber));

      return {
        ok: true,
        deploymentId: run.deploymentId,
        projectId: run.projectId,
        status: run.status,
        targetMode: run.targetMode,
        actor: run.actor,
        blueprintHash: run.blueprintHash,
        manifestHash: run.manifestHash,
        chainDeploymentId: run.chainDeploymentId,
        rpcUrl: run.rpcUrl,
        health: JSON.parse(run.healthJson || '{}'),
        logs: JSON.parse(run.logsJson || '[]'),
        startedAt: run.startedAt,
        endedAt: run.endedAt,
        stages,
      };
    },
  );

  // ── List all managed private chains ───────────────────────────────────────
  app.get('/v1/chains', async () => {
    const db = getDb();
    const rows = await db
      .select()
      .from(managedChains)
      .orderBy(desc(managedChains.createdAt));

    const chains = await Promise.all(
      rows.map(async (row) => {
        const headBlock = row.status === 'running' ? await probeHeadBlock(row.rpcUrl) : null;
        return {
          deploymentId: row.deploymentId,
          projectId: row.projectId,
          targetMode: row.targetMode,
          chainSpec: row.chainSpec,
          chainId: row.chainId,
          dcfProfile: row.dcfProfile,
          region: row.region,
          rpcUrl: row.rpcUrl,
          rpcPort: row.rpcPort,
          p2pPort: row.p2pPort,
          genesisHash: row.genesisHash,
          validatorCount: row.validatorCount,
          pids: JSON.parse(row.pidsJson || '[]'),
          status: row.status,
          headBlock,
          createdAt: row.createdAt,
          updatedAt: row.updatedAt,
        };
      }),
    );

    return { ok: true, total: chains.length, chains };
  });

  // ── Inspect one managed chain with log tail ───────────────────────────────
  app.get<{ Params: { deploymentId: string } }>(
    '/v1/chains/:deploymentId',
    async (req, reply) => {
      const db = getDb();
      const [row] = await db
        .select()
        .from(managedChains)
        .where(eq(managedChains.deploymentId, req.params.deploymentId))
        .limit(1);
      if (!row) {
        return reply.status(404).send({ error: `Managed chain not found: ${req.params.deploymentId}` });
      }
      const headBlock = row.status === 'running' ? await probeHeadBlock(row.rpcUrl) : null;
      return {
        ok: true,
        chain: {
          ...row,
          pids: JSON.parse(row.pidsJson || '[]'),
          headBlock,
          logTail: tailChainLogs(row.basePath, 0, 120),
        },
      };
    },
  );

  // ── Stop a managed private chain ──────────────────────────────────────────
  app.post<{ Params: { deploymentId: string } }>(
    '/v1/chains/:deploymentId/stop',
    async (req, reply) => {
      const db = getDb();
      const [row] = await db
        .select()
        .from(managedChains)
        .where(eq(managedChains.deploymentId, req.params.deploymentId))
        .limit(1);
      if (!row) {
        return reply.status(404).send({ error: `Managed chain not found: ${req.params.deploymentId}` });
      }
      const pids = JSON.parse(row.pidsJson || '[]') as number[];
      stopDynamicChainIndexer(req.params.deploymentId);
      await stopChainProcesses(pids, row.basePath);
      await db
        .update(managedChains)
        .set({ status: 'stopped', pidsJson: '[]', updatedAt: Date.now() })
        .where(eq(managedChains.deploymentId, req.params.deploymentId));
      return { ok: true, deploymentId: req.params.deploymentId, status: 'stopped', stoppedPids: pids };
    },
  );

  // ── Restart a stopped managed private chain preserving its state ──────────
  app.post<{ Params: { deploymentId: string } }>(
    '/v1/chains/:deploymentId/restart',
    async (req, reply) => {
      const db = getDb();
      const [row] = await db
        .select()
        .from(managedChains)
        .where(eq(managedChains.deploymentId, req.params.deploymentId))
        .limit(1);
      if (!row) {
        return reply.status(404).send({ error: `Managed chain not found: ${req.params.deploymentId}` });
      }
      const oldPids = JSON.parse(row.pidsJson || '[]') as number[];
      if (oldPids.length > 0) {
        await stopChainProcesses(oldPids, row.basePath);
      }
      const started = await spawnValidatorNodes({
        deploymentId: row.deploymentId,
        basePath: row.basePath,
        genesisPath: row.genesisPath,
        rpcPort: row.rpcPort,
        p2pPort: row.p2pPort,
        validatorCount: row.validatorCount,
      });
      await db
        .update(managedChains)
        .set({
          pidsJson: JSON.stringify(started.pids),
          genesisHash: started.genesisHash,
          status: 'running',
          updatedAt: Date.now(),
        })
        .where(eq(managedChains.deploymentId, row.deploymentId));
      startDynamicChainIndexer(row.deploymentId, started.rpcUrl);
      return { ok: true, deploymentId: row.deploymentId, status: 'running', ...started };
    },
  );

  // ── Stop and delete a managed private chain ───────────────────────────────
  app.delete<{ Params: { deploymentId: string } }>(
    '/v1/chains/:deploymentId',
    async (req, reply) => {
      const db = getDb();
      const [row] = await db
        .select()
        .from(managedChains)
        .where(eq(managedChains.deploymentId, req.params.deploymentId))
        .limit(1);
      if (!row) {
        return reply.status(404).send({ error: `Managed chain not found: ${req.params.deploymentId}` });
      }
      const pids = JSON.parse(row.pidsJson || '[]') as number[];
      stopDynamicChainIndexer(req.params.deploymentId);
      if (pids.length > 0) {
        await stopChainProcesses(pids, row.basePath);
      }
      cleanupChainDir(row.basePath);
      await db.delete(managedChains).where(eq(managedChains.deploymentId, req.params.deploymentId));
      return { ok: true, deploymentId: req.params.deploymentId, deleted: true };
    },
  );
};

export default chainsRoute;
