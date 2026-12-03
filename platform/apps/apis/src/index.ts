import http from 'node:http';
import { loadConfig } from './config.js';
import { createStore } from './db/store.js';
import { createDriverBundle } from './drivers/integrations.js';
import { LocalPaymentsDriver } from './drivers/payments.js';
import { createQueueDriver } from './drivers/queue.js';
import { createRequestHandler } from './routes/router.js';
import { FixedWindowRateLimiter } from './security/crypto.js';
import { LicensingService } from './services/licensing.js';
import { RelayerService } from './services/relayer.js';

async function main() {
  const config = loadConfig();
  const store = createStore(config.databaseUrl, config.localDataDir);
  await store.init();

  const queue = createQueueDriver(config.mode, config.redisUrl);
  const drivers = createDriverBundle(config.localDataDir, config.tokenSecret);
  const payments = new LocalPaymentsDriver();
  const licensing = new LicensingService(drivers.custody);
  const relayer = new RelayerService(drivers.custody);
  const authLimiter = new FixedWindowRateLimiter(30, 60_000);

  const server = http.createServer(
    createRequestHandler({
      config,
      store,
      queue,
      drivers,
      payments,
      licensing,
      relayer,
      authLimiter,
    })
  );

  server.listen(config.port, config.host, () => {
    console.log(
      `[cerulea-apis] listening on http://${config.host}:${config.port} (mode=${config.mode}, db=${store.backend}, queue=${queue.driverName})`
    );
  });

  const shutdown = async () => {
    server.close();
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
