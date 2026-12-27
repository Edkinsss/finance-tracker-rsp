import bcrypt from 'bcryptjs';
import { User } from '../domain/user.js';
import { assertOwnerOrAdmin } from './ownership.js';

/**
 * Сервис управления пользователями.
 */
export class UserService {
  /**
   * @param {import('../repository/interfaces.js').UserRepository} usersRepo
   */
  constructor(usersRepo) {
    this.usersRepo = usersRepo;
  }

  async create({ email, password, displayName }) {
    const passwordHash = await bcrypt.hash(password, 10);
    return this.usersRepo.create(
      new User({
        email,
        passwordHash,
        displayName,
        role: 'USER',
      }),
    );
  }

  async getById(id, actor) {
    assertOwnerOrAdmin(id, actor, 'user');
    return this.usersRepo.getById(id);
  }

  async list(options) {
    return this.usersRepo.list(options);
  }

  async delete(id) {
    return this.usersRepo.delete(id);
  }
}
