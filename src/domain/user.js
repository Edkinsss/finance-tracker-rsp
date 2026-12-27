/**
 * Доменная модель пользователя финансового трекера.
 */
export class User {
  /**
   * @param {object} props
   * @param {string|null} [props.id]
   * @param {string} props.email
   * @param {string} props.passwordHash
   * @param {string} props.displayName
   * @param {string} [props.role]
   * @param {Date|string|null} [props.createdAt]
   */
  constructor({
    id = null,
    email,
    passwordHash,
    displayName,
    role = 'USER',
    createdAt = null,
  }) {
    this.id = id;
    this.email = email;
    this.passwordHash = passwordHash;
    this.displayName = displayName;
    this.role = role;
    this.createdAt = createdAt;
  }

  /**
   * Сериализация в JSON без утечки конфиденциального passwordHash.
   */
  toJSON() {
    return {
      id: this.id,
      email: this.email,
      display_name: this.displayName,
      role: this.role,
      created_at: this.createdAt,
    };
  }
}
