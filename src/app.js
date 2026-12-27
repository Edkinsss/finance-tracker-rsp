import { createServer } from 'node:http';
import { createRouter } from './http/controllers.js';
import { handleError } from './http/error_handler.js';
import { assignRequestId } from './http/request_id.js';

/**
 * Создаёт HTTP-сервер с промежуточным ПО X-Request-ID, маршрутизацией
 * и централизованным обработчиком ошибок.
 *
 * @param {object} config
 * @param {{ query: Function }} pool
 * @param {{ repositories?: unknown, services: ReturnType<import('./service/index.js').createServices> }} deps
 * @param {{ info?: Function, log?: Function, error: Function }} [logger]
 */
export function createApp(config, pool, deps, logger = console) {
  const logInfo = logger.info ?? logger.log ?? console.log;
  const logError = logger.error ?? console.error;
  const routeRequest = createRouter({ pool, services: deps.services });

  const server = createServer(async (request, response) => {
    const requestId = assignRequestId(request, response);
    const url = new URL(request.url, 'http://localhost');
    const path = url.pathname;
    let status = 500;

    try {
      status = await routeRequest(request, response, url);
    } catch (error) {
      status = handleError(error, request, response, { requestId, path }, { error: logError });
    }

    logInfo(
      JSON.stringify({
        level: status >= 500 ? 'error' : 'info',
        event: 'http_request',
        requestId,
        method: request.method,
        path,
        status,
      }),
    );
  });

  server.locals = { config, repositories: deps.repositories ?? null, services: deps.services };
  return server;
}
