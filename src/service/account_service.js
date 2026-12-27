import { Account } from '../domain/account.js';
import { assertOwnerOrAdmin } from './ownership.js';

/**
 * Сервис управления счетами с проверкой владения (Ownership).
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

  async create({ userId, name, currency, initialBalance = 0 }, actor) {
    const ownerId = userId ?? actor.userId;
    assertOwnerOrAdmin(ownerId, actor, 'account');
    await this.usersRepo.getById(ownerId);
    return this.accountsRepo.create(
      new Account({
        userId: ownerId,
        name,
        currency,
        initialBalance: Number(initialBalance).toFixed(2),
      }),
    );
  }

  async replace(id, { name, currency, initialBalance }, actor) {
    const existing = await this.accountsRepo.getById(id);
    assertOwnerOrAdmin(existing.userId, actor, 'account');
    return this.accountsRepo.update(
      new Account({
        id,
        name,
        currency,
        initialBalance: Number(initialBalance).toFixed(2),
      }),
    );
  }

  async getById(id, actor) {
    const account = await this.accountsRepo.getById(id);
    assertOwnerOrAdmin(account.userId, actor, 'account');
    return account;
  }

  async list(options, actor) {
    if (actor.role === 'ADMIN') {
      return this.accountsRepo.list(options);
    }
    return this.accountsRepo.listByUser(actor.userId, options);
  }

  async delete(id, actor) {
    const existing = await this.accountsRepo.getById(id);
    assertOwnerOrAdmin(existing.userId, actor, 'account');
    return this.accountsRepo.delete(id);
  }
}
