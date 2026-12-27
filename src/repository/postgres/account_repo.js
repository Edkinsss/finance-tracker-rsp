import { Account } from '../../domain/account.js';
import { ErrNotFound, wrapDomainError } from '../../domain/errors.js';
import { AccountRepository } from '../interfaces.js';
import { mapPgError, normalizePagination } from './db.js';

function mapRowToAccount(row) {
  return new Account({
    id: String(row.account_id),
    userId: String(row.user_id),
    name: row.name,
    currency: row.currency,
    initialBalance: String(row.initial_balance),
    createdAt: row.created_at,
  });
}

const ACCOUNT_COLUMNS = 'account_id, user_id, name, currency, initial_balance, created_at';

/**
 * PostgreSQL-реализация репозитория счетов.
 */
export class PostgresAccountRepository extends AccountRepository {
  /**
   * @param {{ query: Function }} db
   */
  constructor(db) {
    super();
    this.db = db;
  }

  async create(account) {
    const sql = `
      INSERT INTO accounts (user_id, name, currency, initial_balance)
      VALUES ($1, $2, $3, $4)
      RETURNING ${ACCOUNT_COLUMNS}
    `;
    try {
      const result = await this.db.query(sql, [
        account.userId,
        account.name,
        account.currency ?? 'RUB',
        account.initialBalance ?? '0.00',
      ]);
      const created = mapRowToAccount(result.rows[0]);
      account.id = created.id;
      account.createdAt = created.createdAt;
      return created;
    } catch (error) {
      throw mapPgError(error);
    }
  }

  async getById(id) {
    const sql = `
      SELECT ${ACCOUNT_COLUMNS}
      FROM accounts
      WHERE account_id = $1
    `;
    try {
      const result = await this.db.query(sql, [id]);
      if (result.rows.length === 0) {
        throw wrapDomainError(ErrNotFound, `account ${id}`);
      }
      return mapRowToAccount(result.rows[0]);
    } catch (error) {
      throw mapPgError(error);
    }
  }

  async list(options = {}) {
    const { limit, offset } = normalizePagination(options);
    const sql = `
      SELECT ${ACCOUNT_COLUMNS}
      FROM accounts
      ORDER BY created_at DESC, account_id ASC
      LIMIT $1 OFFSET $2
    `;
    try {
      const result = await this.db.query(sql, [limit, offset]);
      return result.rows.map(mapRowToAccount);
    } catch (error) {
      throw mapPgError(error);
    }
  }

  async listByUser(userId, options = {}) {
    const { limit, offset } = normalizePagination(options);
    const sql = `
      SELECT ${ACCOUNT_COLUMNS}
      FROM accounts
      WHERE user_id = $1
      ORDER BY created_at DESC, account_id ASC
      LIMIT $2 OFFSET $3
    `;
    try {
      const result = await this.db.query(sql, [userId, limit, offset]);
      return result.rows.map(mapRowToAccount);
    } catch (error) {
      throw mapPgError(error);
    }
  }

  async update(account) {
    const sql = `
      UPDATE accounts
      SET name = $1, currency = $2, initial_balance = $3
      WHERE account_id = $4
      RETURNING ${ACCOUNT_COLUMNS}
    `;
    try {
      const result = await this.db.query(sql, [
        account.name,
        account.currency,
        account.initialBalance,
        account.id,
      ]);
      if (result.rowCount === 0) {
        throw wrapDomainError(ErrNotFound, `account ${account.id}`);
      }
      return mapRowToAccount(result.rows[0]);
    } catch (error) {
      throw mapPgError(error);
    }
  }

  async delete(id) {
    const sql = `
      DELETE FROM accounts
      WHERE account_id = $1
    `;
    try {
      const result = await this.db.query(sql, [id]);
      if (result.rowCount === 0) {
        throw wrapDomainError(ErrNotFound, `account ${id}`);
      }
    } catch (error) {
      throw mapPgError(error);
    }
  }
}
