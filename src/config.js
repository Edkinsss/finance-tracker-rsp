function required(env, name) {
  const value = env[name]?.trim();
  if (!value) throw new Error(`required environment variable ${name} is not set`);
  return value;
}

function positiveInteger(value, name, fallback) {
  const raw = value ?? String(fallback);
  if (!/^\d+$/.test(raw) || Number(raw) < 1 || !Number.isSafeInteger(Number(raw))) {
    throw new Error(`${name} must be a positive integer`);
  }
  return Number(raw);
}

export function loadConfig(env = process.env) {
  const jwtSecret = required(env, 'JWT_SECRET');
  if (jwtSecret.length < 16) {
    throw new Error('JWT_SECRET must be at least 16 characters long');
  }

  return {
    host: '0.0.0.0',
    httpPort: positiveInteger(env.HTTP_PORT, 'HTTP_PORT', 8080),
    dbHost: required(env, 'DB_HOST'),
    dbPort: positiveInteger(env.DB_PORT, 'DB_PORT', 5432),
    dbUser: required(env, 'DB_USER'),
    dbPassword: required(env, 'DB_PASSWORD'),
    dbName: required(env, 'DB_NAME'),
    dbMaxConns: positiveInteger(env.DB_MAX_CONNS, 'DB_MAX_CONNS', 10),
    jwtSecret,
    jwtTtlSeconds: positiveInteger(env.JWT_TTL, 'JWT_TTL', 3600),
    environment: env.NODE_ENV ?? 'development',
  };
}
