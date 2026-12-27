/**
 * Доменная модель счёта пользователя.
 * Денежное поле initialBalance хранится строкой (PostgreSQL NUMERIC), а не float.
 */
export class Account {
  /**
   * @param {object} props
   * @param {string|null} [props.id]
   * @param {string} props.userId
   * @param {string} props.name
   * @param {string} [props.currency]
   * @param {string} [props.initialBalance]
   * @param {Date|string|null} [props.createdAt]
   */
  constructor({
    id = null,
    userId,
    name,
    currency = 'RUB',
    initialBalance = '0.00',
    createdAt = null,
  }) {
    this.id = id;
    this.userId = userId;
    this.name = name;
    this.currency = currency;
    this.initialBalance = initialBalance;
    this.createdAt = createdAt;
  }

  toJSON() {
    return {
      id: this.id,
      user_id: this.userId,
      name: this.name,
      currency: this.currency,
      initial_balance: this.initialBalance,
      created_at: this.createdAt,
    };
  }
}
