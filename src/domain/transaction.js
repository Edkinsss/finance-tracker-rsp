/**
 * Доменная модель финансовой операции.
 * Денежное поле amount хранится строкой (PostgreSQL NUMERIC), а не float.
 */
export class Transaction {
  /**
   * @param {object} props
   * @param {string|null} [props.id]
   * @param {string} props.accountId
   * @param {string} props.categoryId
   * @param {string} props.amount
   * @param {string} props.type - 'INCOME' | 'EXPENSE'
   * @param {Date|string} props.occurredAt
   * @param {string|null} [props.description]
   * @param {Date|string|null} [props.createdAt]
   */
  constructor({
    id = null,
    accountId,
    categoryId,
    amount,
    type,
    occurredAt,
    description = null,
    createdAt = null,
  }) {
    this.id = id;
    this.accountId = accountId;
    this.categoryId = categoryId;
    this.amount = amount;
    this.type = type;
    this.occurredAt = occurredAt;
    this.description = description;
    this.createdAt = createdAt;
  }

  toJSON() {
    return {
      id: this.id,
      account_id: this.accountId,
      category_id: this.categoryId,
      amount: this.amount,
      type: this.type,
      occurred_at: this.occurredAt,
      description: this.description,
      created_at: this.createdAt,
    };
  }
}
