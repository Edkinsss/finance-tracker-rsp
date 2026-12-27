function notImplemented(methodName) {
  throw new Error(`Method ${methodName} must be implemented`);
}

/**
 * Контракт репозитория пользователей.
 */
export class UserRepository {
  async create(_user) { notImplemented('UserRepository.create'); }
  async getById(_id) { notImplemented('UserRepository.getById'); }
  async getByEmail(_email) { notImplemented('UserRepository.getByEmail'); }
  async list(_options) { notImplemented('UserRepository.list'); }
  async delete(_id) { notImplemented('UserRepository.delete'); }
  async lockByIdForUpdate(_id) { notImplemented('UserRepository.lockByIdForUpdate'); }
}

/**
 * Контракт репозитория счетов.
 */
export class AccountRepository {
  async create(_account) { notImplemented('AccountRepository.create'); }
  async getById(_id) { notImplemented('AccountRepository.getById'); }
  async list(_options) { notImplemented('AccountRepository.list'); }
  async update(_account) { notImplemented('AccountRepository.update'); }
  async delete(_id) { notImplemented('AccountRepository.delete'); }
}

/**
 * Контракт репозитория категорий.
 */
export class CategoryRepository {
  async create(_category) { notImplemented('CategoryRepository.create'); }
  async getById(_id) { notImplemented('CategoryRepository.getById'); }
  async list(_options) { notImplemented('CategoryRepository.list'); }
  async update(_category) { notImplemented('CategoryRepository.update'); }
  async delete(_id) { notImplemented('CategoryRepository.delete'); }
}

/**
 * Контракт репозитория финансовых операций.
 */
export class TransactionRepository {
  async create(_transaction) { notImplemented('TransactionRepository.create'); }
  async getById(_id) { notImplemented('TransactionRepository.getById'); }
  async list(_options) { notImplemented('TransactionRepository.list'); }
  async update(_transaction) { notImplemented('TransactionRepository.update'); }
  async delete(_id) { notImplemented('TransactionRepository.delete'); }
}

/**
 * Контракт репозитория бюджетов.
 */
export class BudgetRepository {
  async create(_budget) { notImplemented('BudgetRepository.create'); }
  async getById(_id) { notImplemented('BudgetRepository.getById'); }
  async list(_options) { notImplemented('BudgetRepository.list'); }
  async update(_budget) { notImplemented('BudgetRepository.update'); }
  async delete(_id) { notImplemented('BudgetRepository.delete'); }
  async hasOverlappingPeriod(_userId, _categoryId, _periodStart, _periodEnd) {
    notImplemented('BudgetRepository.hasOverlappingPeriod');
  }
}
