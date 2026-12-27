import pg from 'pg';

const { Pool } = pg;

export function createPool(config) {
  const pool = new Pool({
    host: config.dbHost,
    port: config.dbPort,
    user: config.dbUser,
    password: config.dbPassword,
    database: config.dbName,
    max: config.dbMaxConns,
    min: Math.min(2, config.dbMaxConns),
    connectionTimeoutMillis: 3000,
    idleTimeoutMillis: 30000,
    maxLifetimeSeconds: 1800,
    application_name: 'finance-tracker-api',
  });
  // pg emits idle-client errors on the pool itself; handle them so a DB
  // restart does not crash the HTTP process before /health can return 503.
  pool.on('error', (error) => {
    console.warn(`[DATABASE] idle connection error (${error.code ?? 'connection error'})`);
  });
  return pool;
}

export async function connectWithRetry(pool, { attempts = 10, logger = console } = {}) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      await pool.query({ text: 'SELECT 1', query_timeout: 3000 });
      logger.info(`[DATABASE] Connected to PostgreSQL at ${pool.options.host}:${pool.options.port}`);
      return;
    } catch (error) {
      lastError = error;
      if (attempt === attempts) break;
      const seconds = Math.min(attempt, 5);
      logger.warn(`[DATABASE] attempt ${attempt}/${attempts} failed (${error.code ?? 'connection error'}); retry in ${seconds}s`);
      await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
    }
  }
  throw new Error(`database is unavailable after ${attempts} attempts: ${lastError?.message ?? 'unknown error'}`);
}
