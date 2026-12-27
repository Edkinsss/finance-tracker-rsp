import {
  DomainError,
  ErrAlreadyExists,
  ErrConflict,
  ErrInvalidInput,
  wrapDomainError,
} from '../../domain/errors.js';

export const DEFAULT_LIMIT = 20;
export const MAX_LIMIT = 100;

/**
 * Нормализует параметры постраничной выборки и ограничивает limit сверху.
 *
 * @param {{ limit?: number, offset?: number }} [options]
 * @returns {{ limit: number, offset: number }}
 */
export function normalizePagination({ limit = DEFAULT_LIMIT, offset = 0 } = {}) {
  const safeLimit = !Number.isInteger(limit) || limit <= 0
    ? DEFAULT_LIMIT
    : Math.min(limit, MAX_LIMIT);
  const safeOffset = !Number.isInteger(offset) || offset < 0 ? 0 : offset;
  return { limit: safeLimit, offset: safeOffset };
}

/**
 * Преобразует ошибки драйвера pg и SQLSTATE PostgreSQL в доменные ошибки.
 *
 * @param {unknown} error
 * @returns {Error}
 */
export function mapPgError(error) {
  if (error instanceof DomainError) {
    return error;
  }

  const code = error && typeof error === 'object' ? error.code : undefined;
  const constraint = error && typeof error === 'object' ? error.constraint : undefined;
  const message = error instanceof Error ? error.message : String(error);

  switch (code) {
    case '23505': // unique_violation
      return wrapDomainError(ErrAlreadyExists, constraint, error);
    case '23503': // foreign_key_violation
      return wrapDomainError(ErrConflict, constraint, error);
    case '23514': // check_violation
    case '22P02': // invalid_text_representation
    case '22003': // numeric_value_out_of_range
    case '22001': // string_data_right_truncation
    case '23502': // not_null_violation
      return wrapDomainError(ErrInvalidInput, message, error);
    default:
      return new Error(`database error: ${message}`, { cause: error });
  }
}

/**
 * Выполняет callback в транзакции PostgreSQL: COMMIT при успехе, ROLLBACK при ошибке.
 *
 * @template T
 * @param {import('pg').Pool} pool
 * @param {(client: import('pg').PoolClient) => Promise<T>} fn
 * @returns {Promise<T>}
 */
export async function withTx(pool, fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // Сохраняем исходную ошибку транзакции.
    }
    throw error;
  } finally {
    client.release();
  }
}
