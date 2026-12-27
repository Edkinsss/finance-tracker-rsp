/**
 * Ошибка предметной области. Не зависит от драйвера БД или HTTP-транспорта.
 */
export class DomainError extends Error {
  /**
   * @param {string} code - Машиночитаемый код ошибки.
   * @param {string} message - Сообщение об ошибке.
   * @param {ErrorOptions} [options] - Дополнительные параметры (например, cause).
   */
  constructor(code, message, options) {
    super(message, options);
    this.name = 'DomainError';
    this.code = code;
  }
}

export const ErrNotFound = new DomainError('NOT_FOUND', 'not found');
export const ErrAlreadyExists = new DomainError('ALREADY_EXISTS', 'already exists');
export const ErrConflict = new DomainError('CONFLICT', 'conflict');
export const ErrInvalidInput = new DomainError('INVALID_INPUT', 'invalid input');
export const ErrUnauthorized = new DomainError('UNAUTHORIZED', 'unauthorized');
export const ErrForbidden = new DomainError('FORBIDDEN', 'forbidden');

/**
 * Оборачивает эталонную доменную ошибку с деталями, сохраняя код для проверки через isDomainError.
 *
 * @param {DomainError} sentinel - Эталонная ошибка домена.
 * @param {string} [detail] - Пояснение причины.
 * @param {unknown} [cause] - Исходная ошибка драйвера или валидации.
 * @returns {DomainError}
 */
export function wrapDomainError(sentinel, detail, cause) {
  const message = detail ? `${sentinel.message}: ${detail}` : sentinel.message;
  return new DomainError(sentinel.code, message, cause !== undefined ? { cause } : undefined);
}

/**
 * Проверяет принадлежность ошибки заданному типу доменной ошибки (аналог errors.Is в Go).
 *
 * @param {unknown} error - Проверяемая ошибка.
 * @param {DomainError} sentinel - Эталонная доменная ошибка.
 * @returns {boolean}
 */
export function isDomainError(error, sentinel) {
  return error instanceof DomainError && error.code === sentinel.code;
}
