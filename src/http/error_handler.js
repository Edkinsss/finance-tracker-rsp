import {
  ErrAlreadyExists,
  ErrConflict,
  ErrForbidden,
  ErrInvalidInput,
  ErrNotFound,
  ErrUnauthorized,
  isDomainError,
} from '../domain/errors.js';
import { HttpError } from './errors.js';

/**
 * Отправляет JSON-ответ со стандартными заголовками безопасности.
 *
 * @param {import('node:http').ServerResponse} response
 * @param {number} status
 * @param {unknown} payload
 * @param {string} [method]
 */
export function sendJson(response, status, payload, method = 'GET') {
  if (status === 204) {
    response.writeHead(204, {
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    response.end();
    return;
  }

  const json = JSON.stringify(payload);
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(json),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  response.end(method === 'HEAD' ? undefined : json);
}

/**
 * Централизованный обработчик ошибок.
 * Единственное место, где формируется ответ об ошибке (формат из таблицы 2 ЛР №8).
 *
 * @param {unknown} error
 * @param {import('node:http').IncomingMessage} request
 * @param {import('node:http').ServerResponse} response
 * @param {{ requestId: string, path: string }} ctx
 * @param {{ error: Function }} logger
 * @returns {number} HTTP-статус ответа
 */
export function handleError(error, request, response, ctx, logger = console) {
  const timestamp = new Date().toISOString();
  let status;
  let code;
  let message;
  let details = [];

  if (error instanceof HttpError) {
    status = error.status;
    code = error.code;
    message = error.message;
    details = error.details ?? [];
  } else if (isDomainError(error, ErrUnauthorized)) {
    status = 401;
    code = 'UNAUTHORIZED';
    message = error.message;
  } else if (isDomainError(error, ErrForbidden)) {
    status = 403;
    code = 'FORBIDDEN';
    message = error.message;
  } else if (isDomainError(error, ErrInvalidInput)) {
    status = 400;
    code = 'INVALID_INPUT';
    message = error.message;
  } else if (isDomainError(error, ErrNotFound)) {
    status = 404;
    code = 'NOT_FOUND';
    message = error.message;
  } else if (isDomainError(error, ErrConflict) || isDomainError(error, ErrAlreadyExists)) {
    status = 409;
    code = 'CONFLICT';
    message = error.message;
  } else {
    status = 500;
    code = 'INTERNAL_ERROR';
    message = 'internal server error';

    // Полный текст и стек записываются только в серверный журнал вместе с requestId.
    logger.error(
      JSON.stringify({
        level: 'error',
        event: 'unhandled_error',
        requestId: ctx.requestId,
        method: request.method,
        path: ctx.path,
        error: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined,
      }),
    );
  }

  const body = {
    error: {
      code,
      message,
      ...(details.length > 0 ? { details } : {}),
      requestId: ctx.requestId,
      timestamp,
    },
  };

  sendJson(response, status, body, request.method);
  return status;
}
