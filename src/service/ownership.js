import { ErrForbidden, wrapDomainError } from '../domain/errors.js';

/**
 * Проверяет владение ресурсом (Ownership) либо роль администратора.
 *
 * @param {string|number} ownerId
 * @param {{ userId: string, role: string }} actor
 * @param {string} resourceName
 */
export function assertOwnerOrAdmin(ownerId, actor, resourceName) {
  if (!actor || (String(ownerId) !== String(actor.userId) && actor.role !== 'ADMIN')) {
    throw wrapDomainError(ErrForbidden, `access denied to another user's ${resourceName}`);
  }
}
