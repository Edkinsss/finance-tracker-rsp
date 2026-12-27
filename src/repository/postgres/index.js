import { PostgresUserRepository } from './user_repo.js';
import { PostgresAccountRepository } from './account_repo.js';
import { PostgresCategoryRepository } from './category_repo.js';
import { PostgresTransactionRepository } from './transaction_repo.js';
import { PostgresBudgetRepository } from './budget_repo.js';

export {
  DEFAULT_LIMIT,
  MAX_LIMIT,
  normalizePagination,
  mapPgError,
  withTx,
} from './db.js';
export { PostgresUserRepository } from './user_repo.js';
export { PostgresAccountRepository } from './account_repo.js';
export { PostgresCategoryRepository } from './category_repo.js';
export { PostgresTransactionRepository } from './transaction_repo.js';
export { PostgresBudgetRepository } from './budget_repo.js';

/**
 * Создаёт набор PostgreSQL-репозиториев, привязанных к переданному пулу или транзакции (DBTX).
 *
 * @param {{ query: Function }} db
 */
export function createPostgresRepositories(db) {
  return {
    users: new PostgresUserRepository(db),
    accounts: new PostgresAccountRepository(db),
    categories: new PostgresCategoryRepository(db),
    transactions: new PostgresTransactionRepository(db),
    budgets: new PostgresBudgetRepository(db),
  };
}
