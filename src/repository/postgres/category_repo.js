import { Category } from '../../domain/category.js';
import { ErrNotFound, wrapDomainError } from '../../domain/errors.js';
import { CategoryRepository } from '../interfaces.js';
import { mapPgError, normalizePagination } from './db.js';

function mapRowToCategory(row) {
  return new Category({
    id: String(row.category_id),
    userId: row.user_id === null ? null : String(row.user_id),
    name: row.name,
    type: row.type,
    isArchived: row.is_archived,
  });
}

const CATEGORY_COLUMNS = 'category_id, user_id, name, type, is_archived';

/**
 * PostgreSQL-реализация репозитория категорий.
 */
export class PostgresCategoryRepository extends CategoryRepository {
  /**
   * @param {{ query: Function }} db
   */
  constructor(db) {
    super();
    this.db = db;
  }

  async create(category) {
    const sql = `
      INSERT INTO categories (user_id, name, type, is_archived)
      VALUES ($1, $2, $3, $4)
      RETURNING ${CATEGORY_COLUMNS}
    `;
    try {
      const result = await this.db.query(sql, [
        category.userId ?? null,
        category.name,
        category.type,
        Boolean(category.isArchived),
      ]);
      const created = mapRowToCategory(result.rows[0]);
      category.id = created.id;
      return created;
    } catch (error) {
      throw mapPgError(error);
    }
  }

  async getById(id) {
    const sql = `
      SELECT ${CATEGORY_COLUMNS}
      FROM categories
      WHERE category_id = $1
    `;
    try {
      const result = await this.db.query(sql, [id]);
      if (result.rows.length === 0) {
        throw wrapDomainError(ErrNotFound, `category ${id}`);
      }
      return mapRowToCategory(result.rows[0]);
    } catch (error) {
      throw mapPgError(error);
    }
  }

  async list(options = {}) {
    const { limit, offset } = normalizePagination(options);
    const sql = `
      SELECT ${CATEGORY_COLUMNS}
      FROM categories
      ORDER BY name ASC, category_id ASC
      LIMIT $1 OFFSET $2
    `;
    try {
      const result = await this.db.query(sql, [limit, offset]);
      return result.rows.map(mapRowToCategory);
    } catch (error) {
      throw mapPgError(error);
    }
  }

  async listVisibleForUser(userId, options = {}) {
    const { limit, offset } = normalizePagination(options);
    const sql = `
      SELECT ${CATEGORY_COLUMNS}
      FROM categories
      WHERE user_id IS NULL OR user_id = $1
      ORDER BY name ASC, category_id ASC
      LIMIT $2 OFFSET $3
    `;
    try {
      const result = await this.db.query(sql, [userId, limit, offset]);
      return result.rows.map(mapRowToCategory);
    } catch (error) {
      throw mapPgError(error);
    }
  }

  async update(category) {
    const sql = `
      UPDATE categories
      SET name = $1, type = $2, is_archived = $3
      WHERE category_id = $4
      RETURNING ${CATEGORY_COLUMNS}
    `;
    try {
      const result = await this.db.query(sql, [
        category.name,
        category.type,
        Boolean(category.isArchived),
        category.id,
      ]);
      if (result.rowCount === 0) {
        throw wrapDomainError(ErrNotFound, `category ${category.id}`);
      }
      return mapRowToCategory(result.rows[0]);
    } catch (error) {
      throw mapPgError(error);
    }
  }

  async delete(id) {
    const sql = `
      DELETE FROM categories
      WHERE category_id = $1
    `;
    try {
      const result = await this.db.query(sql, [id]);
      if (result.rowCount === 0) {
        throw wrapDomainError(ErrNotFound, `category ${id}`);
      }
    } catch (error) {
      throw mapPgError(error);
    }
  }
}
