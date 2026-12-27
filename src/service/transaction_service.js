import { ErrInvalidInput, wrapDomainError } from '../domain/errors.js';
import { Transaction } from '../domain/transaction.js';

/**
 * Сервис финансовых операций. Проверяет бизнес-правила, зависящие от времени и состояния.
 */
export class TransactionService {
  /**
   * @param {import('../repository/interfaces.js').TransactionRepository} transactionsRepo
   * @param {import('../repository/interfaces.js').AccountRepository} accountsRepo
   * @param {import('../repository/interfaces.js').CategoryRepository} categoriesRepo
   */
  constructor(transactionsRepo, accountsRepo, categoriesRepo) {
    this.transactionsRepo = transactionsRepo;
    this.accountsRepo = accountsRepo;
    this.categoriesRepo = categoriesRepo;
  }

  async #validateBusinessRules({ categoryId, type, occurredAt }) {
    if (new Date(occurredAt).getTime() > Date.now()) {
      throw wrapDomainError(ErrInvalidInput, 'occurredAt cannot be in the future');
    }

    const category = await this.categoriesRepo.getById(categoryId);
    if (category.isArchived) {
      throw wrapDomainError(ErrInvalidInput, 'cannot use an archived category');
    }
    if (category.type !== type) {
      throw wrapDomainError(ErrInvalidInput, 'category type must match transaction type');
    }
  }

  async create({ accountId, categoryId, amount, type, occurredAt, description = null }) {
    await this.accountsRepo.getById(accountId);
    await this.#validateBusinessRules({ categoryId, type, occurredAt });

    return this.transactionsRepo.create(
      new Transaction({
        accountId,
        categoryId,
        amount: Number(amount).toFixed(2),
        type,
        occurredAt,
        description,
      }),
    );
  }

  async replace(id, { categoryId, amount, type, occurredAt, description = null }) {
    await this.#validateBusinessRules({ categoryId, type, occurredAt });

    return this.transactionsRepo.update(
      new Transaction({
        id,
        categoryId,
        amount: Number(amount).toFixed(2),
        type,
        occurredAt,
        description,
      }),
    );
  }

  async getById(id) {
    return this.transactionsRepo.getById(id);
  }

  async list(options) {
    return this.transactionsRepo.list(options);
  }

  async delete(id) {
    return this.transactionsRepo.delete(id);
  }
}
