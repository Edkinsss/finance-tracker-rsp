import { AccountService } from './account_service.js';
import { createBudgetService } from './budget_service.js';
import { CategoryService } from './category_service.js';
import { TransactionService } from './transaction_service.js';
import { UserService } from './user_service.js';

export { UserService } from './user_service.js';
export { AccountService } from './account_service.js';
export { CategoryService } from './category_service.js';
export { TransactionService } from './transaction_service.js';
export { BudgetService, createBudgetService } from './budget_service.js';

/**
 * Собирает сервисный слой поверх пула соединений и репозиториев.
 *
 * @param {import('pg').Pool} pool
 * @param {ReturnType<import('../repository/postgres/index.js').createPostgresRepositories>} repositories
 */
export function createServices(pool, repositories) {
  return {
    users: new UserService(repositories.users),
    accounts: new AccountService(repositories.accounts, repositories.users),
    categories: new CategoryService(repositories.categories, repositories.users),
    transactions: new TransactionService(
      repositories.transactions,
      repositories.accounts,
      repositories.categories,
    ),
    budgets: createBudgetService(pool, repositories.budgets),
  };
}
