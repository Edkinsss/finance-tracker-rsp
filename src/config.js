export function loadConfig(env = process.env) {
  const rawPort = env.HTTP_PORT ?? '8080';
  if (!/^\d+$/.test(rawPort) || Number(rawPort) < 1 || Number(rawPort) > 65535) {
    throw new Error('HTTP_PORT must be an integer between 1 and 65535');
  }

  return {
    host: '0.0.0.0',
    port: Number(rawPort),
    environment: env.NODE_ENV ?? 'development',
    service: env.APP_NAME ?? 'finance-tracker-api',
  };
}
