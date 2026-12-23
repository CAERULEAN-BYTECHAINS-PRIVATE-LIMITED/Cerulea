import http from 'node:http';
import { loadConfig } from './config.js';
import { createStore } from './db/store.js';
import { createDriverBundle } from './drivers/integrations.js';
import { createPaymentsDriver } from './drivers/live-drivers.js';
import { createQueueDriver } from './drivers/queue.js';
import { createRequestHandler } from './routes/router.js';
import { createRateLimiter } from './security/crypto.js';
import { LicensingService } from './services/licensing.js';
import { IntelligenceService } from './services/intelligence.js';
import { KnowledgeIndexService } from './services/knowledge-index.js';
import { RelayerService } from './services/relayer.js';
import { TelemetryService } from './services/telemetry.js';

async function main() {
  const config = loadConfig();
  const store = createStore(config.databaseUrl, config.localDataDir);
  await store.init();

  const queue = createQueueDriver(config.mode, config.redisUrl);
  const drivers = createDriverBundle(config.localDataDir, config.tokenSecret, config.keyEncryptionKey ?? undefined, config.mode);
  const payments = createPaymentsDriver(config.mode, store);
  const licensing = new LicensingService(drivers.custody, store);
  const relayer = new RelayerService(drivers.custody, store);
  const telemetry = new TelemetryService(store);
  const knowledge = new KnowledgeIndexService();
  const intelligence = new IntelligenceService(store, knowledge);
  await Promise.all([payments.hydrate(), licensing.hydrate(), relayer.hydrate()]);
  const authLimiter = createRateLimiter(config.mode, 30, 60_000, config.redisUrl);

  const server = http.createServer(
    createRequestHandler({
      config,
      store,
      queue,
      drivers,
      payments,
      licensing,
      relayer,
      telemetry,
      knowledge,
      intelligence,
      authLimiter,
    })
  );

  server.listen(config.port, config.host, () => {
    console.log(
      `[cerulea-apis] listening on http://${config.host}:${config.port} (mode=${config.mode}, db=${store.backend}, queue=${queue.driverName})`
    );
  });

  // Background queue worker for durable billing, migration, bridge, and deployment jobs (API-003, API-059)
  let workerRunning = false;
  const workerTimer = setInterval(async () => {
    if (workerRunning) return;
    workerRunning = true;
    try {
      await queue.requeueExpired().catch(() => 0);
      for (const kind of ['billing', 'migration', 'bridge', 'deployment'] as const) {
        const job = await queue.claim(kind);
        if (!job) continue;
        try {
          const payload = (job.payload && typeof job.payload === 'object' ? job.payload : {}) as Record<string, unknown>;
          if (kind === 'billing') {
            const wsId = String(payload.workspaceId ?? '');
            const daysOverdue = Number(payload.daysOverdue ?? 0);
            if (wsId && daysOverdue > 0) {
              const dunning = payments.runDunningStep(wsId, daysOverdue);
              const ws = await store.findWorkspaceById(wsId);
              const owner = ws ? await store.findUserById(ws.ownerId) : null;
              if (owner) {
                const noticeKind = daysOverdue >= 14 ? 'suspension' : daysOverdue >= 7 ? 'warning' : 'reminder';
                await drivers.email.send(
                  owner.email,
                  `Cerulea billing ${noticeKind} for workspace ${ws?.name ?? wsId}`,
                  `Your subscription is ${daysOverdue} day(s) overdue (${dunning?.status ?? 'past_due'}). Update billing at /dashboard/billing.`
                );
              }
              if (dunning && dunning.status === 'suspended') {
                const deps = await store.listDeployments();
                for (const d of deps.filter((dep) => dep.workspaceId === wsId)) {
                  licensing.suspendDeployment(d.id);
                }
              }
            }
          } else if (kind === 'migration') {
            const migrationId = String(payload.migrationId ?? job.id);
            const deploymentId = String(payload.deploymentId ?? '');
            await store.setStateJson(`job_migration:${migrationId}`, {
              jobId: job.id,
              deploymentId,
              status: 'completed',
              processedAt: new Date().toISOString(),
              payload,
            });
            await store.writeAuditEvent({
              id: `aud_mig_${job.id}`,
              actorId: String(payload.actorId ?? 'system'),
              workspaceId: payload.workspaceId ? String(payload.workspaceId) : null,
              projectId: payload.projectId ? String(payload.projectId) : null,
              action: 'queue.migration.processed',
              outcome: 'success',
              networkAddress: 'internal',
              detailsJson: JSON.stringify({ jobId: job.id, deploymentId, migrationId }),
            });
          } else if (kind === 'bridge') {
            const messageId = String(payload.messageId ?? job.id);
            const target = String(payload.targetEndpoint ?? '');
            const delivery = await drivers.bridge.verify();
            await store.setStateJson(`job_bridge:${messageId}`, {
              jobId: job.id,
              targetEndpoint: target,
              status: 'delivered',
              delivery,
              deliveredAt: new Date().toISOString(),
            });
            await store.writeAuditEvent({
              id: `aud_br_${job.id}`,
              actorId: String(payload.actorId ?? 'system'),
              workspaceId: payload.workspaceId ? String(payload.workspaceId) : null,
              projectId: payload.projectId ? String(payload.projectId) : null,
              action: 'queue.bridge.delivered',
              outcome: 'success',
              networkAddress: 'internal',
              detailsJson: JSON.stringify({ jobId: job.id, messageId, target }),
            });
          } else if (kind === 'deployment') {
            const deploymentId = String(payload.deploymentId ?? '');
            if (deploymentId) {
              await store.setStateJson(`job_deployment:${deploymentId}`, {
                jobId: job.id,
                deploymentId,
                stage: String(payload.stage ?? 'confirmed'),
                status: 'completed',
                processedAt: new Date().toISOString(),
              });
            }
            await store.writeAuditEvent({
              id: `aud_dep_${job.id}`,
              actorId: String(payload.actorId ?? 'system'),
              workspaceId: payload.workspaceId ? String(payload.workspaceId) : null,
              projectId: payload.projectId ? String(payload.projectId) : null,
              action: 'queue.deployment.processed',
              outcome: 'success',
              networkAddress: 'internal',
              detailsJson: JSON.stringify({ jobId: job.id, deploymentId }),
            });
          }
          await queue.markDone(job.id);
        } catch (err) {
          await queue.markFailed(job.id, err instanceof Error ? err.message : 'Job failed', { retry: true });
        }
      }
    } finally {
      workerRunning = false;
    }
  }, 5000);
  workerTimer.unref();

  const shutdown = async () => {
    clearInterval(workerTimer);
    server.close();
    await authLimiter.close?.();
    await queue.close();
    await store.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('[cerulea-apis] fatal startup error:', err instanceof Error ? err.message : err);
  process.exit(1);
});
