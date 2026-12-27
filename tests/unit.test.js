import assert from 'node:assert/strict';
import test from 'node:test';
import { once } from 'node:events';

import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import {
  Budget,
  ErrAlreadyExists,
  ErrConflict,
  ErrInvalidInput,
  User,
  isDomainError,
} from '../src/domain/index.js';
import {
  DEFAULT_LIMIT,
  MAX_LIMIT,
  mapPgError,
  normalizePagination,
} from '../src/repository/postgres/db.js';
import { BudgetService } from '../src/service/budget_service.js';

const validConfig = {
  DB_HOST: 'db',
  DB_PORT: '5432',
  DB_USER: 'finance_app',
  DB_PASSWORD: 'safeSecret123',
  DB_NAME: 'finance_tracker',
  DB_MAX_CONNS: '10',
};

test('configuration requires PostgreSQL credentials and bounds pool size', () => {
  assert.equal(loadConfig(validConfig).dbMaxConns, 10);
  assert.equal(loadConfig({ ...validConfig, DB_MAX_CONNS: '2' }).dbMaxConns, 2);

  for (const key of ['DB_HOST', 'DB_USER', 'DB_PASSWORD', 'DB_NAME']) {
    const env = { ...validConfig };
    delete env[key];
    assert.throws(() => loadConfig(env), new RegExp(key));
  }

  for (const DB_MAX_CONNS of ['0', '-1', 'abc', '1.5']) {
    assert.throws(() => loadConfig({ ...validConfig, DB_MAX_CONNS }), /DB_MAX_CONNS/);
  }
});

test('health reports 200 while PostgreSQL responds and 503 while it is down', async (t) => {
  let available = true;
  const pool = {
    query: async () => {
      if (!available) throw new Error('db unavailable');
      return { rows: [{ '?column?': 1 }] };
    },
  };
  const server = createApp({ service: 'finance-tracker-api' }, pool, {}, () => {});
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => server.close((e) => (e ? reject(e) : resolve()))));

  const url = `http://127.0.0.1:${server.address().port}/health`;
  const ok = await fetch(url);
  assert.equal(ok.status, 200);
  const okBody = await ok.json();
  assert.equal(okBody.status, 'ok');
  assert.equal(okBody.db, 'up');

  available = false;
  const down = await fetch(url);
  assert.equal(down.status, 503);
  const downBody = await down.json();
  assert.equal(downBody.status, 'unavailable');
  assert.equal(downBody.db, 'down');
});

test('User.toJSON omits passwordHash from serialized JSON', () => {
  const user = new User({
    id: '42',
    email: 'alice@example.com',
    passwordHash: '$2b$12$supersecret',
    displayName: 'Alice',
    role: 'USER',
    createdAt: '2026-12-01T10:00:00.000Z',
  });

  const serialized = JSON.stringify(user);
  assert.equal(serialized.includes('supersecret'), false);
  assert.equal(serialized.includes('passwordHash'), false);
  assert.equal(serialized.includes('password_hash'), false);

  const parsed = JSON.parse(serialized);
  assert.deepEqual(parsed, {
    id: '42',
    email: 'alice@example.com',
    display_name: 'Alice',
    role: 'USER',
    created_at: '2026-12-01T10:00:00.000Z',
  });
});

test('mapPgError translates PostgreSQL SQLSTATE codes to domain errors', () => {
  assert.equal(isDomainError(mapPgError({ code: '23505', constraint: 'users_email_key' }), ErrAlreadyExists), true);
  assert.equal(isDomainError(mapPgError({ code: '23503', constraint: 'fk_tx_category' }), ErrConflict), true);
  assert.equal(isDomainError(mapPgError({ code: '23514', message: 'check failed' }), ErrInvalidInput), true);
  assert.equal(isDomainError(mapPgError({ code: '22P02', message: 'invalid bigint' }), ErrInvalidInput), true);

  const rawErr = new Error('connection terminated');
  const wrapped = mapPgError(rawErr);
  assert.equal(wrapped.cause, rawErr);
  assert.match(wrapped.message, /database error/);
});

test('normalizePagination bounds limit and offset safely', () => {
  assert.deepEqual(normalizePagination(), { limit: DEFAULT_LIMIT, offset: 0 });
  assert.deepEqual(normalizePagination({ limit: -5, offset: -10 }), { limit: DEFAULT_LIMIT, offset: 0 });
  assert.deepEqual(normalizePagination({ limit: 500, offset: 40 }), { limit: MAX_LIMIT, offset: 40 });
  assert.deepEqual(normalizePagination({ limit: 15, offset: 30 }), { limit: 15, offset: 30 });
});

test('BudgetService works with in-memory fake repositories without PostgreSQL', async () => {
  const storedBudgets = [];
  let lockedUserId = null;

  const service = new BudgetService({
    runInTransaction: async (fn) => fn('fake-tx'),
    createRepositories: () => ({
      users: {
        lockByIdForUpdate: async (id) => {
          lockedUserId = id;
          return id;
        },
      },
      budgets: {
        hasOverlappingPeriod: async (userId, categoryId, start, end) =>
          storedBudgets.some(
            (b) =>
              b.userId === userId &&
              b.categoryId === categoryId &&
              b.periodStart <= end &&
              b.periodEnd >= start,
          ),
        create: async (budget) => {
          const created = new Budget({ ...budget, id: String(storedBudgets.length + 1) });
          storedBudgets.push(created);
          return created;
        },
      },
    }),
  });

  const first = await service.createBudgetWithoutOverlap(
    new Budget({
      userId: '1',
      categoryId: '10',
      limitAmount: '15000.00',
      periodStart: '2026-03-01',
      periodEnd: '2026-03-31',
    }),
  );
  assert.equal(lockedUserId, '1');
  assert.equal(first.id, '1');

  await assert.rejects(
    () =>
      service.createBudgetWithoutOverlap(
        new Budget({
          userId: '1',
          categoryId: '10',
          limitAmount: '10000.00',
          periodStart: '2026-03-15',
          periodEnd: '2026-04-10',
        }),
      ),
    (err) => isDomainError(err, ErrConflict),
  );
});
