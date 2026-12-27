import { createServer } from 'node:http';
import { createRouter } from './http/controllers.js';
import { handleError } from './http/error_handler.js';
import { assignRequestId } from './http/request_id.js';

/**
 * Создаёт HTTP-сервер с X-Request-ID, JWT-аутентификацией и централизованным обработчиком ошибок.
 */
export function createApp(config, pool, deps, logger = console) {
  const logInfo = logger.info ?? logger.log ?? console.log;
  const logError = logger.error ?? console.error;
  const routeRequest = createRouter({
    pool,
    services: deps.services,
    jwtProvider: deps.jwtProvider,
  });

  const server = createServer(async (request, response) => {
    const requestId = assignRequestId(request, response);
    const url = new URL(request.url, 'http://localhost');
    const path = url.pathname;
    const ctx = { requestId, path, actor: null };
    let status = 500;

    try {
      status = await routeRequest(request, response, url, ctx);
    } catch (error) {
      status = handleError(error, request, response, ctx, { error: logError });
    }

    logInfo(
      JSON.stringify({
        level: status >= 500 ? 'error' : 'info',
        event: 'http_request',
        requestId,
        method: request.method,
        path,
        status,
        userId: ctx.actor?.userId ?? null,
      }),
    );
  });

  server.locals = {
    config,
    repositories: deps.repositories ?? null,
    services: deps.services,
    jwtProvider: deps.jwtProvider,
  };
  return server;
}
