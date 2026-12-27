/**
 * Доменная модель бюджета пользователя на период.
 * Денежное поле limitAmount хранится строкой (PostgreSQL NUMERIC), а не float.
 */
export class Budget {
  /**
   * @param {object} props
   * @param {string|null} [props.id]
   * @param {string} props.userId
   * @param {string|null} [props.categoryId]
   * @param {string} props.limitAmount
   * @param {string} props.periodStart - Дата формата YYYY-MM-DD
   * @param {string} props.periodEnd - Дата формата YYYY-MM-DD
   */
  constructor({
    id = null,
    userId,
    categoryId = null,
    limitAmount,
    periodStart,
    periodEnd,
  }) {
    this.id = id;
    this.userId = userId;
    this.categoryId = categoryId;
    this.limitAmount = limitAmount;
    this.periodStart = periodStart;
    this.periodEnd = periodEnd;
  }

  toJSON() {
    return {
      id: this.id,
      user_id: this.userId,
      category_id: this.categoryId,
      limit_amount: this.limitAmount,
      period_start: this.periodStart,
      period_end: this.periodEnd,
    };
  }
}
