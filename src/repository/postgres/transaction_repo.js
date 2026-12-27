import { Transaction } from '../../domain/transaction.js';
import { ErrNotFound, wrapDomainError } from '../../domain/errors.js';
import { TransactionRepository } from '../interfaces.js';
import { mapPgError, normalizePagination } from './db.js';

const TRANSACTION_COLUMNS =
  'transaction_id, account_id, category_id, amount, type, occurred_at, description, created_at';

// Белый список допустимых полей сортировки; защищает ORDER BY от SQL-инъекции.
const ALLOWED_SORT_COLUMNS = Object.freeze({
  occurred_at: 'occurred_at',
  created_at: 'created_at',
  amount: 'amount',
});

function mapRowToTransaction(row) {
  return new Transaction({
    id: String(row.transaction_id),
    accountId: String(row.account_id),
    categoryId: String(row.category_id),
    amount: String(row.amount),
    type: row.type,
    occurredAt: row.occurred_at,
    description: row.description,
    createdAt: row.created_at,
  });
}

/**
 * PostgreSQL-реализация репозитория финансовых операций.
 */
export class PostgresTransactionRepository extends TransactionRepository {
  /**
   * @param {{ query: Function }} db
   */
  constructor(db) {
    super();
    this.db = db;
  }

  async create(tx) {
    const sql = `
      INSERT INTO financial_transactions (account_id, category_id, amount, type, occurred_at, description)
      VALUES ($1, $2, $3, $4, $5, $6)
      RETURNING ${TRANSACTION_COLUMNS}
    `;
    try {
      const result = await this.db.query(sql, [
        tx.accountId,
        tx.categoryId,
        tx.amount,
        tx.type,
        tx.occurredAt,
        tx.description ?? null,
      ]);
      const created = mapRowToTransaction(result.rows[0]);
      tx.id = created.id;
      tx.createdAt = created.createdAt;
      return created;
    } catch (error) {
      throw mapPgError(error);
    }
  }

  async getById(id) {
    const sql = `
      SELECT ${TRANSACTION_COLUMNS}
      FROM financial_transactions
      WHERE transaction_id = $1
    `;
    try {
      const result = await this.db.query(sql, [id]);
      if (result.rows.length === 0) {
        throw wrapDomainError(ErrNotFound, `transaction ${id}`);
      }
      return mapRowToTransaction(result.rows[0]);
    } catch (error) {
      throw mapPgError(error);
    }
  }

  async list(options = {}) {
    const { limit, offset } = normalizePagination(options);
    const sortKey = typeof options.sortBy === 'string' ? options.sortBy : 'occurred_at';
    const sortColumn = Object.hasOwn(ALLOWED_SORT_COLUMNS, sortKey)
      ? ALLOWED_SORT_COLUMNS[sortKey]
      : ALLOWED_SORT_COLUMNS.occurred_at;

    const sql = `
      SELECT ${TRANSACTION_COLUMNS}
      FROM financial_transactions
      ORDER BY ${sortColumn} DESC, transaction_id DESC
      LIMIT $1 OFFSET $2
    `;
    try {
      const result = await this.db.query(sql, [limit, offset]);
      return result.rows.map(mapRowToTransaction);
    } catch (error) {
      throw mapPgError(error);
    }
  }

  async listByUser(userId, options = {}) {
    const { limit, offset } = normalizePagination(options);
    const sortKey = typeof options.sortBy === 'string' ? options.sortBy : 'occurred_at';
    const sortColumn = Object.hasOwn(ALLOWED_SORT_COLUMNS, sortKey)
      ? ALLOWED_SORT_COLUMNS[sortKey]
      : ALLOWED_SORT_COLUMNS.occurred_at;

    const sql = `
      SELECT t.transaction_id, t.account_id, t.category_id, t.amount, t.type, t.occurred_at, t.description, t.created_at
      FROM financial_transactions t
      JOIN accounts a ON a.account_id = t.account_id
      WHERE a.user_id = $1
      ORDER BY t.${sortColumn} DESC, t.transaction_id DESC
      LIMIT $2 OFFSET $3
    `;
    try {
      const result = await this.db.query(sql, [userId, limit, offset]);
      return result.rows.map(mapRowToTransaction);
    } catch (error) {
      throw mapPgError(error);
    }
  }

  async update(tx) {
    const sql = `
      UPDATE financial_transactions
      SET category_id = $1, amount = $2, type = $3, occurred_at = $4, description = $5
      WHERE transaction_id = $6
      RETURNING ${TRANSACTION_COLUMNS}
    `;
    try {
      const result = await this.db.query(sql, [
        tx.categoryId,
        tx.amount,
        tx.type,
        tx.occurredAt,
        tx.description ?? null,
        tx.id,
      ]);
      if (result.rowCount === 0) {
        throw wrapDomainError(ErrNotFound, `transaction ${tx.id}`);
      }
      return mapRowToTransaction(result.rows[0]);
    } catch (error) {
      throw mapPgError(error);
    }
  }

  async delete(id) {
    const sql = `
      DELETE FROM financial_transactions
      WHERE transaction_id = $1
    `;
    try {
      const result = await this.db.query(sql, [id]);
      if (result.rowCount === 0) {
        throw wrapDomainError(ErrNotFound, `transaction ${id}`);
      }
    } catch (error) {
      throw mapPgError(error);
    }
  }
}
