import bcrypt from 'bcryptjs';
import { ErrNotFound, ErrUnauthorized, isDomainError, wrapDomainError } from '../domain/errors.js';
import { User } from '../domain/user.js';

const BCRYPT_ROUNDS = 10;

/**
 * Сервис регистрации и аутентификации пользователей.
 */
export class AuthService {
  /**
   * @param {import('../repository/interfaces.js').UserRepository} usersRepo
   * @param {import('../auth/jwt_provider.js').JwtProvider} jwtProvider
   */
  constructor(usersRepo, jwtProvider) {
    this.usersRepo = usersRepo;
    this.jwtProvider = jwtProvider;
  }

  async register({ email, password, displayName }) {
    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    const safeDisplayName = displayName?.trim() || email.split('@')[0].slice(0, 100);
    return this.usersRepo.create(
      new User({
        email,
        passwordHash,
        displayName: safeDisplayName,
        role: 'USER',
      }),
    );
  }

  async login({ email, password }) {
    let user;
    try {
      user = await this.usersRepo.getByEmail(email);
    } catch (error) {
      if (isDomainError(error, ErrNotFound)) {
        // Единое сообщение, чтобы злоумышленник не мог перебирать email-адреса.
        throw wrapDomainError(ErrUnauthorized, 'invalid email or password');
      }
      throw error;
    }

    const matches = await bcrypt.compare(password, user.passwordHash);
    if (!matches) {
      throw wrapDomainError(ErrUnauthorized, 'invalid email or password');
    }

    const accessToken = this.jwtProvider.generateToken(user.id, user.role);
    return {
      accessToken,
      tokenType: 'Bearer',
      expiresIn: this.jwtProvider.ttlSeconds,
      user,
    };
  }
}
