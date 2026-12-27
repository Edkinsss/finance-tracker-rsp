import assert from 'node:assert/strict';
import test from 'node:test';

import {
  Account,
  Budget,
  Category,
  ErrConflict,
  ErrForbidden,
  ErrInvalidInput,
  isDomainError,
} from '../src/domain/index.js';
import { AccountService } from '../src/service/account_service.js';
import { BudgetService } from '../src/service/budget_service.js';
import { TransactionService } from '../src/service/transaction_service.js';

const actorUser1 = { userId: '1', role: 'USER' };
const actorUser2 = { userId: '2', role: 'USER' };
const actorAdmin = { userId: '99', role: 'ADMIN' };

test('Unit 1: TransactionService rejects future occurredAt, archived category, and type mismatch', async () => {
  const accountsRepo = {
    getById: async () => new Account({ id: '10', userId: '1', name: 'Card', currency: 'RUB' }),
  };
  let categoryToReturn = new Category({ id: '5', userId: '1', name: 'Food', type: 'EXPENSE', isArchived: false });
  const categoriesRepo = {
    getById: async () => categoryToReturn,
  };
  const transactionsRepo = {
    create: async (tx) => tx,
  };
  const service = new TransactionService(transactionsRepo, accountsRepo, categoriesRepo);

  // Дата в будущем
  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  await assert.rejects(
    () =>
      service.create(
        { accountId: '10', categoryId: '5', amount: 100, type: 'EXPENSE', occurredAt: tomorrow },
        actorUser1,
      ),
    (err) => isDomainError(err, ErrInvalidInput),
  );

  // Несовпадение типа (INCOME для EXPENSE-категории)
  const past = new Date(Date.now() - 60_000).toISOString();
  await assert.rejects(
    () =>
      service.create(
        { accountId: '10', categoryId: '5', amount: 100, type: 'INCOME', occurredAt: past },
        actorUser1,
      ),
    (err) => isDomainError(err, ErrInvalidInput),
  );

  // Архивная категория
  categoryToReturn = new Category({ id: '5', userId: '1', name: 'Old', type: 'EXPENSE', isArchived: true });
  await assert.rejects(
    () =>
      service.create(
        { accountId: '10', categoryId: '5', amount: 100, type: 'EXPENSE', occurredAt: past },
        actorUser1,
      ),
    (err) => isDomainError(err, ErrInvalidInput),
  );
});

test('Unit 2: Ownership blocks non-owner and allows owner or ADMIN', async () => {
  const account = new Account({ id: '10', userId: '1', name: 'Main', currency: 'RUB' });
  const service = new AccountService(
    { getById: async () => account },
    { getById: async () => ({}) },
  );

  assert.equal((await service.getById('10', actorUser1)).id, '10');
  assert.equal((await service.getById('10', actorAdmin)).id, '10');

  await assert.rejects(
    () => service.getById('10', actorUser2),
    (err) => isDomainError(err, ErrForbidden),
  );
});

test('Unit 3: BudgetService rejects overlapping periods and inverted dates without DB', async () => {
  const stored = [];
  const service = new BudgetService({
    runInTransaction: async (fn) => fn('tx'),
    createRepositories: () => ({
      users: { lockByIdForUpdate: async (id) => id },
      categories: { getById: async () => new Category({ id: '5', userId: '1', name: 'Food', type: 'EXPENSE' }) },
      budgets: {
        hasOverlappingPeriod: async (userId, catId, start, end) =>
          stored.some((b) => b.userId === userId && b.categoryId === catId && b.periodStart <= end && b.periodEnd >= start),
        create: async (b) => {
          stored.push(b);
          return new Budget({ ...b, id: String(stored.length) });
        },
      },
    }),
  });

  await assert.rejects(
    () =>
      service.create(
        { userId: '1', categoryId: '5', limitAmount: 5000, periodStart: '2026-12-31', periodEnd: '2026-12-01' },
        actorUser1,
      ),
    (err) => isDomainError(err, ErrInvalidInput),
  );

  const created = await service.create(
    { userId: '1', categoryId: '5', limitAmount: 5000, periodStart: '2026-12-01', periodEnd: '2026-12-31' },
    actorUser1,
  );
  assert.equal(created.id, '1');

  await assert.rejects(
    () =>
      service.create(
        { userId: '1', categoryId: '5', limitAmount: 3000, periodStart: '2026-12-15', periodEnd: '2027-01-15' },
        actorUser1,
      ),
    (err) => isDomainError(err, ErrConflict),
  );
});
