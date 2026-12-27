import jwt from 'jsonwebtoken';
import { ErrUnauthorized, wrapDomainError } from '../domain/errors.js';

/**
 * Провайдер выпуска и проверки подписанных JWT-токенов (HS256).
 */
export class JwtProvider {
  /**
   * @param {{ secret: string, ttlSeconds: number }} options
   */
  constructor({ secret, ttlSeconds }) {
    if (!secret || secret.length < 16) {
      throw new Error('JwtProvider requires a secret of at least 16 characters');
    }
    this.secret = secret;
    this.ttlSeconds = ttlSeconds;
  }

  /**
   * Выпускает токен с claims sub (userId) и role.
   *
   * @param {string} userId
   * @param {string} role
   * @returns {string}
   */
  generateToken(userId, role) {
    return jwt.sign({ sub: String(userId), role }, this.secret, {
      algorithm: 'HS256',
      expiresIn: this.ttlSeconds,
    });
  }

  /**
   * Проверяет подпись и срок действия JWT-токена.
   *
   * @param {string} token
   * @returns {{ userId: string, role: string }}
   */
  verifyToken(token) {
    try {
      const payload = jwt.verify(token, this.secret, { algorithms: ['HS256'] });
      if (!payload || typeof payload !== 'object' || !payload.sub || !payload.role) {
        throw new Error('missing claims');
      }
      return {
        userId: String(payload.sub),
        role: String(payload.role),
      };
    } catch {
      throw wrapDomainError(ErrUnauthorized, 'invalid or expired token');
    }
  }
}
