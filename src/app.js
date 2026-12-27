import { createServer } from 'node:http';

// Liveness probe: confirms the HTTP process works, not database readiness.
export function createApp(config, logger = console.log) {
  return createServer((request, response) => {
    const path = new URL(request.url, 'http://localhost').pathname;
    const healthPath = path === '/api/v1/health' || path === '/health';
    const timestamp = new Date().toISOString();
    let status;
    let body;

    if (!healthPath) {
      status = 404;
      body = { code: 'NOT_FOUND', message: 'Resource not found', timestamp };
    } else if (!['GET', 'HEAD'].includes(request.method)) {
      status = 405;
      response.setHeader('Allow', 'GET, HEAD');
      body = { code: 'METHOD_NOT_ALLOWED', message: 'Use GET or HEAD', timestamp };
    } else {
      status = 200;
      body = {
        status: 'ok',
        service: config.service,
        version: '1.0.0',
        environment: config.environment,
        timestamp,
        uptimeSeconds: Math.floor(process.uptime()),
      };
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
}
