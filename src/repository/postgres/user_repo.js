import { User } from '../../domain/user.js';
import { ErrNotFound, wrapDomainError } from '../../domain/errors.js';
import { UserRepository } from '../interfaces.js';
import { mapPgError, normalizePagination } from './db.js';

function mapRowToUser(row) {
  return new User({
    id: String(row.user_id),
    email: row.email,
    passwordHash: row.password_hash,
    displayName: row.display_name,
    role: row.role,
    createdAt: row.created_at,
  });
}

const USER_COLUMNS = 'user_id, email, password_hash, display_name, role, created_at';

/**
 * PostgreSQL-реализация репозитория пользователей.
 */
export class PostgresUserRepository extends UserRepository {
  /**
   * @param {{ query: Function }} db - Пул соединений или клиент транзакции (DBTX).
   */
  constructor(db) {
    super();
    this.db = db;
  }

  async create(user) {
    const sql = `
      INSERT INTO users (email, password_hash, display_name, role)
      VALUES ($1, $2, $3, $4)
      RETURNING ${USER_COLUMNS}
    `;
    try {
      const result = await this.db.query(sql, [
        user.email,
        user.passwordHash,
        user.displayName,
        user.role ?? 'USER',
      ]);
      const created = mapRowToUser(result.rows[0]);
      user.id = created.id;
      user.createdAt = created.createdAt;
      return created;
    } catch (error) {
      throw mapPgError(error);
    }
  }

  async getById(id) {
    const sql = `
      SELECT ${USER_COLUMNS}
      FROM users
      WHERE user_id = $1
    `;
    try {
      const result = await this.db.query(sql, [id]);
      if (result.rows.length === 0) {
        throw wrapDomainError(ErrNotFound, `user ${id}`);
      }
      return mapRowToUser(result.rows[0]);
    } catch (error) {
      throw mapPgError(error);
    }
  }

  async getByEmail(email) {
    const sql = `
      SELECT ${USER_COLUMNS}
      FROM users
      WHERE email = $1
    `;
    try {
      const result = await this.db.query(sql, [email]);
      if (result.rows.length === 0) {
        throw wrapDomainError(ErrNotFound, 'user by email');
      }
      return mapRowToUser(result.rows[0]);
    } catch (error) {
      throw mapPgError(error);
    }
  }

  async list(options = {}) {
    const { limit, offset } = normalizePagination(options);
    const sql = `
      SELECT ${USER_COLUMNS}
      FROM users
      ORDER BY created_at DESC, user_id ASC
      LIMIT $1 OFFSET $2
    `;
    try {
      const result = await this.db.query(sql, [limit, offset]);
      return result.rows.map(mapRowToUser);
    } catch (error) {
      throw mapPgError(error);
    }
  }

  async delete(id) {
    const sql = `
      DELETE FROM users
      WHERE user_id = $1
    `;
    try {
      const result = await this.db.query(sql, [id]);
      if (result.rowCount === 0) {
        throw wrapDomainError(ErrNotFound, `user ${id}`);
      }
    } catch (error) {
      throw mapPgError(error);
    }
  }

  async lockByIdForUpdate(id) {
    const sql = `
      SELECT user_id
      FROM users
      WHERE user_id = $1
      FOR UPDATE
    `;
    try {
      const result = await this.db.query(sql, [id]);
      if (result.rows.length === 0) {
        throw wrapDomainError(ErrNotFound, `user ${id}`);
      }
      return String(result.rows[0].user_id);
    } catch (error) {
      throw mapPgError(error);
    }
  }
}
