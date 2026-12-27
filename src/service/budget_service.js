import { ErrConflict, ErrInvalidInput, wrapDomainError } from '../domain/errors.js';
import { createPostgresRepositories, withTx } from '../repository/postgres/index.js';

/**
 * Сервис управления бюджетами. Не зависит от драйвера pg напрямую:
 * границы транзакции и создание репозиториев передаются через зависимости.
 */
export class BudgetService {
  /**
   * @param {object} deps
   * @param {(fn: (tx: unknown) => Promise<unknown>) => Promise<unknown>} deps.runInTransaction
   * @param {(tx: unknown) => { users: import('../repository/interfaces.js').UserRepository, budgets: import('../repository/interfaces.js').BudgetRepository }} deps.createRepositories
   */
  constructor({ runInTransaction, createRepositories }) {
    this.runInTransaction = runInTransaction;
    this.createRepositories = createRepositories;
  }

  /**
   * Создаёт бюджет в транзакции: блокирует строку пользователя (SELECT ... FOR UPDATE),
   * проверяет отсутствие пересечений по периоду и выполняет вставку.
   *
   * @param {import('../domain/budget.js').Budget} budget
   * @returns {Promise<import('../domain/budget.js').Budget>}
   */
  async createBudgetWithoutOverlap(budget) {
    if (budget.periodEnd < budget.periodStart) {
      throw wrapDomainError(ErrInvalidInput, 'period_end cannot precede period_start');
    }

    return this.runInTransaction(async (tx) => {
      const { users, budgets } = this.createRepositories(tx);
      await users.lockByIdForUpdate(budget.userId);

      const overlaps = await budgets.hasOverlappingPeriod(
        budget.userId,
        budget.categoryId ?? null,
        budget.periodStart,
        budget.periodEnd,
      );
      if (overlaps) {
        throw wrapDomainError(ErrConflict, 'budget period overlaps with an existing budget');
      }

      return budgets.create(budget);
    });
  }
}

/**
 * Фабрика BudgetService поверх пула PostgreSQL.
 *
 * @param {import('pg').Pool} pool
 * @returns {BudgetService}
 */
export function createBudgetService(pool) {
  return new BudgetService({
    runInTransaction: (fn) => withTx(pool, fn),
    createRepositories: createPostgresRepositories,
  });
}
