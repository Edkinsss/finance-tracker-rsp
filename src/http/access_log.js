/**
 * Промежуточное ПО (middleware) структурированного логирования HTTP-запросов.
 * Записывает requestId, method, path, status, latency_ms и userId.
 * Заголовки Authorization, JWT-токены и пароли в лог никогда не попадают.
 */
export function writeAccessLog(logInfo, { requestId, method, path, status, startNs, userId }) {
  const latencyMs = Number(process.hrtime.bigint() - startNs) / 1_000_000;
  logInfo(
    JSON.stringify({
      level: status >= 500 ? 'error' : 'info',
      event: 'http_request',
      requestId,
      method,
      path,
      status,
      latency_ms: Math.round(latencyMs * 100) / 100,
      userId: userId ?? null,
      timestamp: new Date().toISOString(),
    }),
  );
}
