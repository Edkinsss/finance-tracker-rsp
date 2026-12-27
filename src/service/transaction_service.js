import { ErrInvalidInput, wrapDomainError } from '../domain/errors.js';
import { Transaction } from '../domain/transaction.js';
import { assertOwnerOrAdmin } from './ownership.js';

/**
 * Сервис финансовых операций с проверкой бизнес-правил и владения ресурсом.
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

  async #validateCategoryAndRules({ categoryId, type, occurredAt }, actor) {
    if (new Date(occurredAt).getTime() > Date.now()) {
      throw wrapDomainError(ErrInvalidInput, 'occurredAt cannot be in the future');
    }

    const category = await this.categoriesRepo.getById(categoryId);
    if (category.userId !== null) {
      assertOwnerOrAdmin(category.userId, actor, 'category');
    }
    if (category.isArchived) {
      throw wrapDomainError(ErrInvalidInput, 'cannot use an archived category');
    }
    if (category.type !== type) {
      throw wrapDomainError(ErrInvalidInput, 'category type must match transaction type');
    }
  }

  async create({ accountId, categoryId, amount, type, occurredAt, description = null }, actor) {
    const account = await this.accountsRepo.getById(accountId);
    assertOwnerOrAdmin(account.userId, actor, 'account');
    await this.#validateCategoryAndRules({ categoryId, type, occurredAt }, actor);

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

  async replace(id, { categoryId, amount, type, occurredAt, description = null }, actor) {
    const existing = await this.transactionsRepo.getById(id);
    const account = await this.accountsRepo.getById(existing.accountId);
    assertOwnerOrAdmin(account.userId, actor, 'transaction');
    await this.#validateCategoryAndRules({ categoryId, type, occurredAt }, actor);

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

  async getById(id, actor) {
    const tx = await this.transactionsRepo.getById(id);
    const account = await this.accountsRepo.getById(tx.accountId);
    assertOwnerOrAdmin(account.userId, actor, 'transaction');
    return tx;
  }

  async list(options, actor) {
    if (actor.role === 'ADMIN') {
      return this.transactionsRepo.list(options);
    }
    return this.transactionsRepo.listByUser(actor.userId, options);
  }

  async delete(id, actor) {
    const tx = await this.transactionsRepo.getById(id);
    const account = await this.accountsRepo.getById(tx.accountId);
    assertOwnerOrAdmin(account.userId, actor, 'transaction');
    return this.transactionsRepo.delete(id);
  }
}
