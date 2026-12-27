import { ErrForbidden, ErrUnauthorized, wrapDomainError } from '../domain/errors.js';

/**
 * Извлекает и проверяет Bearer JWT-токен из заголовка Authorization.
 *
 * @param {import('node:http').IncomingMessage} request
 * @param {import('../auth/jwt_provider.js').JwtProvider} jwtProvider
 * @returns {{ userId: string, role: string }}
 */
export function authenticate(request, jwtProvider) {
  const header = request.headers.authorization;
  if (typeof header !== 'string' || !header.startsWith('Bearer ')) {
    throw wrapDomainError(ErrUnauthorized, 'missing or invalid Authorization header');
  }
  const token = header.slice(7).trim();
  if (!token) {
    throw wrapDomainError(ErrUnauthorized, 'missing bearer token');
  }
  return jwtProvider.verifyToken(token);
}

/**
 * Проверяет наличие одной из разрешённых ролей (RBAC).
 *
 * @param {{ userId: string, role: string }} actor
 * @param {...string} allowedRoles
 */
export function requireRole(actor, ...allowedRoles) {
  if (!actor || !allowedRoles.includes(actor.role)) {
    throw wrapDomainError(ErrForbidden, 'insufficient permissions');
  }
}
