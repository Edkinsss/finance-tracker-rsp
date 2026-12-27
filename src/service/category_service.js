import { Category } from '../domain/category.js';
import { ErrForbidden, wrapDomainError } from '../domain/errors.js';
import { assertOwnerOrAdmin } from './ownership.js';

/**
 * Сервис управления категориями (пользовательские и системные).
 */
export class CategoryService {
  /**
   * @param {import('../repository/interfaces.js').CategoryRepository} categoriesRepo
   * @param {import('../repository/interfaces.js').UserRepository} usersRepo
   */
  constructor(categoriesRepo, usersRepo) {
    this.categoriesRepo = categoriesRepo;
    this.usersRepo = usersRepo;
  }

  async create({ userId, name, type }, actor) {
    const ownerId = userId === undefined ? actor.userId : userId;
    if (ownerId === null) {
      if (actor.role !== 'ADMIN') {
        throw wrapDomainError(ErrForbidden, 'only ADMIN can create system categories');
      }
    } else {
      assertOwnerOrAdmin(ownerId, actor, 'category');
      await this.usersRepo.getById(ownerId);
    }
    return this.categoriesRepo.create(
      new Category({
        userId: ownerId,
        name,
        type,
        isArchived: false,
      }),
    );
  }

  async createSystem({ name, type }) {
    return this.categoriesRepo.create(
      new Category({
        userId: null,
        name,
        type,
        isArchived: false,
      }),
    );
  }

  async replace(id, { name, type, isArchived }, actor) {
    const existing = await this.categoriesRepo.getById(id);
    if (existing.userId === null) {
      if (actor.role !== 'ADMIN') {
        throw wrapDomainError(ErrForbidden, 'only ADMIN can modify system categories');
      }
    } else {
      assertOwnerOrAdmin(existing.userId, actor, 'category');
    }
    return this.categoriesRepo.update(
      new Category({
        id,
        name,
        type,
        isArchived,
      }),
    );
  }

  async getById(id, actor) {
    const category = await this.categoriesRepo.getById(id);
    if (category.userId !== null) {
      assertOwnerOrAdmin(category.userId, actor, 'category');
    }
    return category;
  }

  async list(options, actor) {
    if (actor.role === 'ADMIN') {
      return this.categoriesRepo.list(options);
    }
    return this.categoriesRepo.listVisibleForUser(actor.userId, options);
  }

  async delete(id, actor) {
    const existing = await this.categoriesRepo.getById(id);
    if (existing.userId === null) {
      if (actor.role !== 'ADMIN') {
        throw wrapDomainError(ErrForbidden, 'only ADMIN can delete system categories');
      }
    } else {
      assertOwnerOrAdmin(existing.userId, actor, 'category');
    }
    return this.categoriesRepo.delete(id);
  }
}
