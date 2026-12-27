/**
 * Доменная модель категории доходов или расходов.
 * userId === null означает системную категорию.
 */
export class Category {
  /**
   * @param {object} props
   * @param {string|null} [props.id]
   * @param {string|null} [props.userId]
   * @param {string} props.name
   * @param {string} props.type - 'INCOME' | 'EXPENSE'
   * @param {boolean} [props.isArchived]
   */
  constructor({
    id = null,
    userId = null,
    name,
    type,
    isArchived = false,
  }) {
    this.id = id;
    this.userId = userId;
    this.name = name;
    this.type = type;
    this.isArchived = isArchived;
  }

  toJSON() {
    return {
      id: this.id,
      user_id: this.userId,
      name: this.name,
      type: this.type,
      is_archived: this.isArchived,
    };
  }
}
