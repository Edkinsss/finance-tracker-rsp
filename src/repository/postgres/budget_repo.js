import { Budget } from '../../domain/budget.js';
import { ErrNotFound, wrapDomainError } from '../../domain/errors.js';
import { BudgetRepository } from '../interfaces.js';
import { mapPgError, normalizePagination } from './db.js';

const BUDGET_COLUMNS =
  'budget_id, user_id, category_id, limit_amount, period_start::text AS period_start, period_end::text AS period_end';

function mapRowToBudget(row) {
  return new Budget({
    id: String(row.budget_id),
    userId: String(row.user_id),
    categoryId: row.category_id === null ? null : String(row.category_id),
    limitAmount: String(row.limit_amount),
    periodStart: row.period_start,
    periodEnd: row.period_end,
  });
}

/**
 * PostgreSQL-реализация репозитория бюджетов.
 */
export class PostgresBudgetRepository extends BudgetRepository {
  /**
   * @param {{ query: Function }} db
   */
  constructor(db) {
    super();
    this.db = db;
  }

  async create(budget) {
    const sql = `
      INSERT INTO budgets (user_id, category_id, limit_amount, period_start, period_end)
      VALUES ($1, $2, $3, $4, $5)
      RETURNING ${BUDGET_COLUMNS}
    `;
    try {
      const result = await this.db.query(sql, [
        budget.userId,
        budget.categoryId ?? null,
        budget.limitAmount,
        budget.periodStart,
        budget.periodEnd,
      ]);
      const created = mapRowToBudget(result.rows[0]);
      budget.id = created.id;
      return created;
    } catch (error) {
      throw mapPgError(error);
    }
  }

  async getById(id) {
    const sql = `
      SELECT ${BUDGET_COLUMNS}
      FROM budgets
      WHERE budget_id = $1
    `;
    try {
      const result = await this.db.query(sql, [id]);
      if (result.rows.length === 0) {
        throw wrapDomainError(ErrNotFound, `budget ${id}`);
      }
      return mapRowToBudget(result.rows[0]);
    } catch (error) {
      throw mapPgError(error);
    }
  }

  async list(options = {}) {
    const { limit, offset } = normalizePagination(options);
    const sql = `
      SELECT ${BUDGET_COLUMNS}
      FROM budgets
      ORDER BY period_start DESC, budget_id ASC
      LIMIT $1 OFFSET $2
    `;
    try {
      const result = await this.db.query(sql, [limit, offset]);
      return result.rows.map(mapRowToBudget);
    } catch (error) {
      throw mapPgError(error);
    }
  }

  async listByUser(userId, options = {}) {
    const { limit, offset } = normalizePagination(options);
    const sql = `
      SELECT ${BUDGET_COLUMNS}
      FROM budgets
      WHERE user_id = $1
      ORDER BY period_start DESC, budget_id ASC
      LIMIT $2 OFFSET $3
    `;
    try {
      const result = await this.db.query(sql, [userId, limit, offset]);
      return result.rows.map(mapRowToBudget);
    } catch (error) {
      throw mapPgError(error);
    }
  }

  async update(budget) {
    const sql = `
      UPDATE budgets
      SET category_id = $1, limit_amount = $2, period_start = $3, period_end = $4
      WHERE budget_id = $5
      RETURNING ${BUDGET_COLUMNS}
    `;
    try {
      const result = await this.db.query(sql, [
        budget.categoryId ?? null,
        budget.limitAmount,
        budget.periodStart,
        budget.periodEnd,
        budget.id,
      ]);
      if (result.rowCount === 0) {
        throw wrapDomainError(ErrNotFound, `budget ${budget.id}`);
      }
      return mapRowToBudget(result.rows[0]);
    } catch (error) {
      throw mapPgError(error);
    }
  }

  async delete(id) {
    const sql = `
      DELETE FROM budgets
      WHERE budget_id = $1
    `;
    try {
      const result = await this.db.query(sql, [id]);
      if (result.rowCount === 0) {
        throw wrapDomainError(ErrNotFound, `budget ${id}`);
      }
    } catch (error) {
      throw mapPgError(error);
    }
  }

  async hasOverlappingPeriod(userId, categoryId, periodStart, periodEnd) {
    const sql = `
      SELECT 1
      FROM budgets
      WHERE user_id = $1
        AND category_id IS NOT DISTINCT FROM $2
        AND period_start <= $4::date
        AND period_end >= $3::date
      LIMIT 1
    `;
    try {
      const result = await this.db.query(sql, [
        userId,
        categoryId ?? null,
        periodStart,
        periodEnd,
      ]);
      return result.rows.length > 0;
    } catch (error) {
      throw mapPgError(error);
    }
  }
}
