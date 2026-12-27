import { Budget } from '../domain/budget.js';
import { ErrConflict, ErrInvalidInput, wrapDomainError } from '../domain/errors.js';
import { createPostgresRepositories, withTx } from '../repository/postgres/index.js';
import { assertOwnerOrAdmin } from './ownership.js';

/**
 * Сервис управления бюджетами с проверкой владения и транзакционным контролем пересечений.
 */
export class BudgetService {
  constructor({ runInTransaction, createRepositories, budgetsRepo = null }) {
    this.runInTransaction = runInTransaction;
    this.createRepositories = createRepositories;
    this.budgetsRepo = budgetsRepo;
  }

  async create({ userId, categoryId = null, limitAmount, periodStart, periodEnd }, actor) {
    const ownerId = userId ?? actor.userId;
    assertOwnerOrAdmin(ownerId, actor, 'budget');

    return this.createBudgetWithoutOverlap(
      new Budget({
        userId: ownerId,
        categoryId,
        limitAmount: Number(limitAmount).toFixed(2),
        periodStart,
        periodEnd,
      }),
      actor,
    );
  }

  async createBudgetWithoutOverlap(budget, actor = null) {
    if (budget.periodEnd < budget.periodStart) {
      throw wrapDomainError(ErrInvalidInput, 'periodEnd cannot precede periodStart');
    }

    return this.runInTransaction(async (tx) => {
      const { users, categories, budgets } = this.createRepositories(tx);
      await users.lockByIdForUpdate(budget.userId);
      if (budget.categoryId !== null && categories) {
        const category = await categories.getById(budget.categoryId);
        if (actor && category.userId !== null) {
          assertOwnerOrAdmin(category.userId, actor, 'category');
        }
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

  async replace(id, { categoryId = null, limitAmount, periodStart, periodEnd }, actor) {
    const existing = await this.budgetsRepo.getById(id);
    assertOwnerOrAdmin(existing.userId, actor, 'budget');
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

  async getById(id, actor) {
    const budget = await this.budgetsRepo.getById(id);
    assertOwnerOrAdmin(budget.userId, actor, 'budget');
    return budget;
  }

  async list(options, actor) {
    if (actor.role === 'ADMIN') {
      return this.budgetsRepo.list(options);
    }
    return this.budgetsRepo.listByUser(actor.userId, options);
  }

  async delete(id, actor) {
    const existing = await this.budgetsRepo.getById(id);
    assertOwnerOrAdmin(existing.userId, actor, 'budget');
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
