import { createServer } from 'node:http';

const HEALTH_PATHS = new Set(['/health', '/api/v1/health']);

export function createApp(config, pool, deps = {}, logger = console.log) {
  const { repositories = null, services = null } = deps;

  const server = createServer(async (request, response) => {
    const path = new URL(request.url, 'http://localhost').pathname;
    const timestamp = new Date().toISOString();
    let status;
    let body;

    if (!HEALTH_PATHS.has(path)) {
      status = 404;
      body = { code: 'NOT_FOUND', message: 'Resource not found', timestamp };
    } else if (!['GET', 'HEAD'].includes(request.method)) {
      status = 405;
      response.setHeader('Allow', 'GET, HEAD');
      body = { code: 'METHOD_NOT_ALLOWED', message: 'Use GET or HEAD', timestamp };
    } else {
      try {
        await pool.query({ text: 'SELECT 1', query_timeout: 2000 });
        status = 200;
        body = { status: 'ok', db: 'up', service: 'finance-tracker-api', timestamp };
      } catch {
        status = 503;
        body = { status: 'unavailable', db: 'down', timestamp };
      }
    }

    const json = JSON.stringify(body);
    response.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': Buffer.byteLength(json),
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    response.end(request.method === 'HEAD' ? undefined : json);
    logger(JSON.stringify({ event: 'request', method: request.method, path, status }));
  });

  server.locals = { config, repositories, services };
  return server;
}
