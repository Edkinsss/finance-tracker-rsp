import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { connectWithRetry, createPool } from './database.js';
import { createPostgresRepositories } from './repository/postgres/index.js';
import { createBudgetService } from './service/budget_service.js';

let pool;
let server;

try {
  const config = loadConfig();
  console.log('[CONFIG] Environment variables loaded successfully');
  pool = createPool(config);
  await connectWithRetry(pool);

  const repositories = createPostgresRepositories(pool);
  const services = {
    budgets: createBudgetService(pool),
  };
  console.log('[REPOSITORY] PostgreSQL repositories initialized');

  server = createApp(config, pool, { repositories, services });
  server.listen(config.httpPort, config.host, () => {
    console.log(`[HTTP] Server starting on port ${config.httpPort}...`);
  });
} catch (error) {
  console.error(`[STARTUP] ${error.message}`);
  await pool?.end();
  process.exitCode = 1;
}

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.once(signal, () => {
    console.log(`[HTTP] Graceful shutdown (${signal})`);
    server?.close(async () => {
      await pool?.end();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 8000).unref();
  });
}
