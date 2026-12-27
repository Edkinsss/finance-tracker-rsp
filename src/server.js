import { createApp } from './app.js';
import { JwtProvider } from './auth/jwt_provider.js';
import { loadConfig } from './config.js';
import { connectWithRetry, createPool } from './database.js';
import { createPostgresRepositories } from './repository/postgres/index.js';
import { createServices } from './service/index.js';

let pool;
let server;

try {
  const config = loadConfig();
  console.log('[CONFIG] Environment variables loaded successfully');
  pool = createPool(config);
  await connectWithRetry(pool);

  const jwtProvider = new JwtProvider({
    secret: config.jwtSecret,
    ttlSeconds: config.jwtTtlSeconds,
  });
  const repositories = createPostgresRepositories(pool);
  const services = createServices(pool, repositories, jwtProvider);
  console.log('[AUTH] JWT provider, RBAC, and ownership checks initialized');

  server = createApp(config, pool, { repositories, services, jwtProvider });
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
