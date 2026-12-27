import { randomUUID } from 'node:crypto';

/**
 * Промежуточное ПО (middleware): генерирует уникальный X-Request-ID для каждого запроса
 * и записывает его в заголовок ответа до вызова обработчика.
 *
 * @param {import('node:http').IncomingMessage} request
 * @param {import('node:http').ServerResponse} response
 * @returns {string}
 */
export function assignRequestId(request, response) {
  const incoming = request.headers['x-request-id'];
  const requestId =
    typeof incoming === 'string' && /^[A-Za-z0-9._-]{8,64}$/.test(incoming.trim())
      ? incoming.trim()
      : randomUUID();
  response.setHeader('X-Request-ID', requestId);
  return requestId;
}
