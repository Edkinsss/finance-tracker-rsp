import { Account } from '../domain/account.js';

/**
 * Сервис управления счетами.
 */
export class AccountService {
  /**
   * @param {import('../repository/interfaces.js').AccountRepository} accountsRepo
   * @param {import('../repository/interfaces.js').UserRepository} usersRepo
   */
  constructor(accountsRepo, usersRepo) {
    this.accountsRepo = accountsRepo;
    this.usersRepo = usersRepo;
  }

  async create({ userId, name, currency, initialBalance = 0 }) {
    await this.usersRepo.getById(userId);
    return this.accountsRepo.create(
      new Account({
        userId,
        name,
        currency,
        initialBalance: Number(initialBalance).toFixed(2),
      }),
    );
  }

  async replace(id, { name, currency, initialBalance }) {
    return this.accountsRepo.update(
      new Account({
        id,
        name,
        currency,
        initialBalance: Number(initialBalance).toFixed(2),
      }),
    );
  }

  async getById(id) {
    return this.accountsRepo.getById(id);
  }

  async list(options) {
    return this.accountsRepo.list(options);
  }

  async delete(id) {
    return this.accountsRepo.delete(id);
  }
}
