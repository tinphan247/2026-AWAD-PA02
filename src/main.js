import { migrate } from './repo/migrate.js';
import { createPostgresDb } from './repo/postgres.js';
import { createHttpMetricsCollector } from './obs/http-metrics.js';
import { createLogger } from './obs/logger.js';
import { createTraceRecorder } from './obs/trace.js';
import { startServer } from './server.js';
import { seedDemoData } from './web/demo-seed.js';
import { createPostgresWebStore } from './web/postgres-store.js';
import { createWebStore } from './web/store.js';

const port = Number(process.env.PORT ?? '3000');
const host = process.env.HOST ?? '127.0.0.1';

const databaseUrl = process.env.DATABASE_URL ?? '';
let webStore;
if (databaseUrl !== '') {
  const db = createPostgresDb(databaseUrl);
  await migrate(db);
  webStore = await createPostgresWebStore({ db });
} else if (process.env.SEED_DEMO === '1') {
  // The demo sets results on live in-memory objects. Postgres jobs belong to the worker.
  webStore = createWebStore();
  await seedDemoData(webStore);
}

const logger = createLogger({ service: 'web', store: webStore ?? null });
const tracer = createTraceRecorder({ service: 'web', store: webStore ?? null });
const metrics = createHttpMetricsCollector({ store: webStore ?? null });
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    void metrics.close();
  });
}
const { url } = await startServer({ port, host, webStore, logger, tracer, metrics });

logger.info('web.started', { port, host });
console.log(`LeeTKOB listening on ${url}`);
