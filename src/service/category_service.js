import { Category } from '../domain/category.js';

/**
 * Сервис управления категориями доходов и расходов.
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

  async create({ userId = null, name, type }) {
    if (userId !== null) {
      await this.usersRepo.getById(userId);
    }
    return this.categoriesRepo.create(
      new Category({
        userId,
        name,
        type,
        isArchived: false,
      }),
    );
  }

  async replace(id, { name, type, isArchived }) {
    return this.categoriesRepo.update(
      new Category({
        id,
        name,
        type,
        isArchived,
      }),
    );
  }

  async getById(id) {
    return this.categoriesRepo.getById(id);
  }

  async list(options) {
    return this.categoriesRepo.list(options);
  }

  async delete(id) {
    return this.categoriesRepo.delete(id);
  }
}
