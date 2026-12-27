import assert from 'node:assert/strict';
import test from 'node:test';
import pg from 'pg';

import {
  Account,
  Budget,
  Category,
  ErrAlreadyExists,
  ErrConflict,
  ErrInvalidInput,
  ErrNotFound,
  Transaction,
  User,
  isDomainError,
} from '../src/domain/index.js';
import { createPostgresRepositories } from '../src/repository/postgres/index.js';
import { createBudgetService } from '../src/service/budget_service.js';

const { Pool } = pg;
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL?.trim();

function uniqueTag(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

if (!TEST_DATABASE_URL) {
  test('PostgreSQL repository integration suite (set TEST_DATABASE_URL to run)', { skip: 'TEST_DATABASE_URL is not set' }, () => {});
} else {
  const pool = new Pool({ connectionString: TEST_DATABASE_URL, max: 10 });
  const repos = createPostgresRepositories(pool);
  const budgetService = createBudgetService(pool);

  test.after(async () => {
    await pool.end();
  });

  async function createTestUser(t, prefix = 'user') {
    const tag = uniqueTag(prefix);
    const created = await repos.users.create(
      new User({
        email: `${tag}@example.test`,
        passwordHash: '$2b$10$hashedPasswordSecretValue',
        displayName: `Test ${tag}`,
        role: 'USER',
      }),
    );
    t.after(async () => {
      try {
        await repos.users.delete(created.id);
      } catch (error) {
        if (!isDomainError(error, ErrNotFound)) throw error;
      }
    });
    return created;
  }

  test('Scenario 1: create and read User, Account, Category, Transaction, Budget with DB defaults and exact NUMERIC strings', async (t) => {
    const user = await createTestUser(t, 'crud');
    assert.ok(user.id);
    assert.ok(user.createdAt instanceof Date);
    assert.equal(JSON.stringify(user).includes('hashedPasswordSecretValue'), false);

    const fetchedUser = await repos.users.getById(user.id);
    assert.equal(fetchedUser.email, user.email);

    const account = await repos.accounts.create(
      new Account({
        userId: user.id,
        name: uniqueTag('MainCard'),
        currency: 'RUB',
        initialBalance: '1234.56',
      }),
    );
    assert.ok(account.id);
    assert.equal(account.initialBalance, '1234.56');

    const category = await repos.categories.create(
      new Category({
        userId: user.id,
        name: uniqueTag('Groceries'),
        type: 'EXPENSE',
      }),
    );
    assert.ok(category.id);

    const tx = await repos.transactions.create(
      new Transaction({
        accountId: account.id,
        categoryId: category.id,
        amount: '0.10',
        type: 'EXPENSE',
        occurredAt: new Date('2026-12-01T12:30:00.000Z'),
        description: 'Coffee',
      }),
    );
    assert.ok(tx.id);
    assert.ok(tx.createdAt instanceof Date);
    assert.equal(tx.amount, '0.10');

    const fetchedTx = await repos.transactions.getById(tx.id);
    assert.equal(fetchedTx.amount, '0.10');
    assert.equal(fetchedTx.description, 'Coffee');

    const budget = await repos.budgets.create(
      new Budget({
        userId: user.id,
        categoryId: category.id,
        limitAmount: '25000.50',
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
      }),
    );
    assert.equal(budget.limitAmount, '25000.50');
    assert.equal(budget.periodStart, '2026-12-01');
    assert.equal(budget.periodEnd, '2026-12-31');
  });

  test('Scenario 2: reading non-existent record returns ErrNotFound and malformed ID returns ErrInvalidInput', async () => {
    await assert.rejects(
      () => repos.users.getById('999999999999'),
      (err) => isDomainError(err, ErrNotFound),
    );
    await assert.rejects(
      () => repos.accounts.getById('999999999999'),
      (err) => isDomainError(err, ErrNotFound),
    );
    await assert.rejects(
      () => repos.transactions.getById('not-a-number'),
      (err) => isDomainError(err, ErrInvalidInput),
    );
  });

  test('Scenario 3: duplicate unique values return ErrAlreadyExists', async (t) => {
    const user = await createTestUser(t, 'dup');

    await assert.rejects(
      () =>
        repos.users.create(
          new User({
            email: user.email,
            passwordHash: 'hash2',
            displayName: 'Duplicate Email',
          }),
        ),
      (err) => isDomainError(err, ErrAlreadyExists),
    );

    const accName = uniqueTag('Wallet');
    await repos.accounts.create(new Account({ userId: user.id, name: accName }));
    await assert.rejects(
      () => repos.accounts.create(new Account({ userId: user.id, name: accName })),
      (err) => isDomainError(err, ErrAlreadyExists),
    );

    const catName = uniqueTag('Salary');
    await repos.categories.create(new Category({ userId: user.id, name: catName, type: 'INCOME' }));
    await assert.rejects(
      () => repos.categories.create(new Category({ userId: user.id, name: catName, type: 'INCOME' })),
      (err) => isDomainError(err, ErrAlreadyExists),
    );
  });

  test('Scenario 4: paginated List enforces limit, deterministic order, and sort whitelist', async (t) => {
    const user = await createTestUser(t, 'page');
    const createdNames = [];
    for (let i = 1; i <= 5; i += 1) {
      const name = uniqueTag(`Account-${i}`);
      createdNames.push(name);
      await repos.accounts.create(new Account({ userId: user.id, name }));
    }

    const page1 = await repos.accounts.list({ limit: 2, offset: 0 });
    const page2 = await repos.accounts.list({ limit: 2, offset: 2 });
    assert.equal(page1.length, 2);
    assert.equal(page2.length, 2);

    const page1Ids = new Set(page1.map((a) => a.id));
    for (const item of page2) {
      assert.equal(page1Ids.has(item.id), false);
    }

    const capped = await repos.accounts.list({ limit: 500, offset: 0 });
    assert.ok(capped.length <= 100);

    // Проверка белого списка сортировки при попытке SQL-инъекции в sortBy
    const txList = await repos.transactions.list({
      limit: 5,
      offset: 0,
      sortBy: 'occurred_at DESC; DROP TABLE users; --',
    });
    assert.ok(Array.isArray(txList));
    assert.ok(txList.length <= 5);
  });

  test('Scenario 5: update, delete, ErrNotFound on missing rows, and ErrConflict on FK RESTRICT', async (t) => {
    const user = await createTestUser(t, 'upd');
    const account = await repos.accounts.create(
      new Account({ userId: user.id, name: uniqueTag('Card'), currency: 'RUB', initialBalance: '100.00' }),
    );

    account.name = uniqueTag('CardUpdated');
    account.currency = 'USD';
    account.initialBalance = '999.99';
    const updated = await repos.accounts.update(account);
    assert.equal(updated.name, account.name);
    assert.equal(updated.currency, 'USD');
    assert.equal(updated.initialBalance, '999.99');

    await assert.rejects(
      () =>
        repos.accounts.update(
          new Account({ id: '999999999999', userId: user.id, name: 'Ghost', currency: 'RUB', initialBalance: '0.00' }),
        ),
      (err) => isDomainError(err, ErrNotFound),
    );

    const category = await repos.categories.create(
      new Category({ userId: user.id, name: uniqueTag('Transport'), type: 'EXPENSE' }),
    );
    const tx = await repos.transactions.create(
      new Transaction({
        accountId: account.id,
        categoryId: category.id,
        amount: '55.00',
        type: 'EXPENSE',
        occurredAt: new Date('2026-12-01T14:00:00.000Z'),
      }),
    );

    // ON DELETE RESTRICT не даёт удалить категорию, пока на неё есть транзакция -> ErrConflict
    await assert.rejects(
      () => repos.categories.delete(category.id),
      (err) => isDomainError(err, ErrConflict),
    );

    await repos.transactions.delete(tx.id);
    await assert.rejects(
      () => repos.transactions.getById(tx.id),
      (err) => isDomainError(err, ErrNotFound),
    );
    await assert.rejects(
      () => repos.transactions.delete(tx.id),
      (err) => isDomainError(err, ErrNotFound),
    );

    await repos.categories.delete(category.id);
    await repos.accounts.delete(account.id);
    await assert.rejects(
      () => repos.accounts.getById(account.id),
      (err) => isDomainError(err, ErrNotFound),
    );
  });

  test('Scenario 6: SQL injection in GetByEmail returns ErrNotFound and leaks no data', async (t) => {
    await createTestUser(t, 'sqli');

    for (const payload of [
      "' OR '1'='1",
      "' OR 1=1 --",
      "nobody@example.test' UNION SELECT user_id, email, password_hash, display_name, role, created_at FROM users --",
    ]) {
      await assert.rejects(
        () => repos.users.getByEmail(payload),
        (err) => isDomainError(err, ErrNotFound),
      );
    }
  });

  test('Scenario 7: PostgreSQL CHECK constraints map to ErrInvalidInput', async (t) => {
    const user = await createTestUser(t, 'chk');
    const account = await repos.accounts.create(
      new Account({ userId: user.id, name: uniqueTag('ChkAcc') }),
    );
    const category = await repos.categories.create(
      new Category({ userId: user.id, name: uniqueTag('ChkCat'), type: 'EXPENSE' }),
    );

    await assert.rejects(
      () =>
        repos.transactions.create(
          new Transaction({
            accountId: account.id,
            categoryId: category.id,
            amount: '-10.00',
            type: 'EXPENSE',
            occurredAt: new Date(),
          }),
        ),
      (err) => isDomainError(err, ErrInvalidInput),
    );

    await assert.rejects(
      () =>
        repos.accounts.create(
          new Account({ userId: user.id, name: uniqueTag('BadCur'), currency: 'rub' }),
        ),
      (err) => isDomainError(err, ErrInvalidInput),
    );

    await assert.rejects(
      () =>
        repos.budgets.create(
          new Budget({
            userId: user.id,
            categoryId: category.id,
            limitAmount: '1000.00',
            periodStart: '2026-05-10',
            periodEnd: '2026-05-01',
          }),
        ),
      (err) => isDomainError(err, ErrInvalidInput),
    );
  });

  test('Scenario 8 (Bonus): transactional budget creation with SELECT ... FOR UPDATE rejects overlapping periods', async (t) => {
    const user = await createTestUser(t, 'txbudget');
    const category = await repos.categories.create(
      new Category({ userId: user.id, name: uniqueTag('Dining'), type: 'EXPENSE' }),
    );

    const march = await budgetService.createBudgetWithoutOverlap(
      new Budget({
        userId: user.id,
        categoryId: category.id,
        limitAmount: '12000.00',
        periodStart: '2026-03-01',
        periodEnd: '2026-03-31',
      }),
    );
    assert.ok(march.id);

    // Пересекающийся бюджет (2026-03-15 .. 2026-04-15) должен быть отклонён с ErrConflict
    await assert.rejects(
      () =>
        budgetService.createBudgetWithoutOverlap(
          new Budget({
            userId: user.id,
            categoryId: category.id,
            limitAmount: '5000.00',
            periodStart: '2026-03-15',
            periodEnd: '2026-04-15',
          }),
        ),
      (err) => isDomainError(err, ErrConflict),
    );

    // Непересекающийся период (апрель) проходит успешно
    const april = await budgetService.createBudgetWithoutOverlap(
      new Budget({
        userId: user.id,
        categoryId: category.id,
        limitAmount: '15000.00',
        periodStart: '2026-04-01',
        periodEnd: '2026-04-30',
      }),
    );
    assert.ok(april.id);

    // Конкурентная попытка создать два пересекающихся бюджета на май:
    // SELECT ... FOR UPDATE на строке пользователя гарантирует ровно 1 успех и 1 отказ с ErrConflict
    const results = await Promise.allSettled([
      budgetService.createBudgetWithoutOverlap(
        new Budget({
          userId: user.id,
          categoryId: category.id,
          limitAmount: '9000.00',
          periodStart: '2026-05-01',
          periodEnd: '2026-05-20',
        }),
      ),
      budgetService.createBudgetWithoutOverlap(
        new Budget({
          userId: user.id,
          categoryId: category.id,
          limitAmount: '9500.00',
          periodStart: '2026-05-10',
          periodEnd: '2026-05-31',
        }),
      ),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');
    assert.equal(fulfilled.length, 1);
    assert.equal(rejected.length, 1);
    assert.equal(isDomainError(rejected[0].reason, ErrConflict), true);
  });
}
