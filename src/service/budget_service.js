import { Budget } from '../domain/budget.js';
import { ErrConflict, ErrInvalidInput, wrapDomainError } from '../domain/errors.js';
import { createPostgresRepositories, withTx } from '../repository/postgres/index.js';

/**
 * Сервис управления бюджетами.
 */
export class BudgetService {
  /**
   * @param {object} deps
   * @param {(fn: (tx: unknown) => Promise<unknown>) => Promise<unknown>} deps.runInTransaction
   * @param {(tx: unknown) => { users: import('../repository/interfaces.js').UserRepository, categories: import('../repository/interfaces.js').CategoryRepository, budgets: import('../repository/interfaces.js').BudgetRepository }} deps.createRepositories
   * @param {import('../repository/interfaces.js').BudgetRepository} [deps.budgetsRepo]
   */
  constructor({ runInTransaction, createRepositories, budgetsRepo = null }) {
    this.runInTransaction = runInTransaction;
    this.createRepositories = createRepositories;
    this.budgetsRepo = budgetsRepo;
  }

  async create({ userId, categoryId = null, limitAmount, periodStart, periodEnd }) {
    return this.createBudgetWithoutOverlap(
      new Budget({
        userId,
        categoryId,
        limitAmount: Number(limitAmount).toFixed(2),
        periodStart,
        periodEnd,
      }),
    );
  }

  async createBudgetWithoutOverlap(budget) {
    if (budget.periodEnd < budget.periodStart) {
      throw wrapDomainError(ErrInvalidInput, 'periodEnd cannot precede periodStart');
    }

    return this.runInTransaction(async (tx) => {
      const { users, categories, budgets } = this.createRepositories(tx);
      await users.lockByIdForUpdate(budget.userId);
      if (budget.categoryId !== null && categories) {
        await categories.getById(budget.categoryId);
      }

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

  async replace(id, { categoryId = null, limitAmount, periodStart, periodEnd }) {
    if (periodEnd < periodStart) {
      throw wrapDomainError(ErrInvalidInput, 'periodEnd cannot precede periodStart');
    }
    return this.budgetsRepo.update(
      new Budget({
        id,
        categoryId,
        limitAmount: Number(limitAmount).toFixed(2),
        periodStart,
        periodEnd,
      }),
    );
  }

  async getById(id) {
    return this.budgetsRepo.getById(id);
  }

  async list(options) {
    return this.budgetsRepo.list(options);
  }

  async delete(id) {
    return this.budgetsRepo.delete(id);
  }
}

export function createBudgetService(pool, budgetsRepo) {
  return new BudgetService({
    runInTransaction: (fn) => withTx(pool, fn),
    createRepositories: createPostgresRepositories,
    budgetsRepo,
  });
}
