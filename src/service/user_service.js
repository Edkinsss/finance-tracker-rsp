import { randomBytes, scryptSync } from 'node:crypto';
import { User } from '../domain/user.js';

function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 32).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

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
    return this.usersRepo.create(
      new User({
        email,
        passwordHash: hashPassword(password),
        displayName,
        role: 'USER',
      }),
    );
  }

  async getById(id) {
    return this.usersRepo.getById(id);
  }

  async list(options) {
    return this.usersRepo.list(options);
  }

  async delete(id) {
    return this.usersRepo.delete(id);
  }
}
