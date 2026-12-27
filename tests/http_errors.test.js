import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';

import { createApp } from '../src/app.js';
import { JwtProvider } from '../src/auth/jwt_provider.js';
import {
  Account,
  ErrConflict,
  ErrInvalidInput,
  ErrNotFound,
  wrapDomainError,
} from '../src/domain/index.js';

const jwtProvider = new JwtProvider({
  secret: 'lab9-validation-test-secret-32chars!',
  ttlSeconds: 3600,
});
const userHeader = { Authorization: `Bearer ${jwtProvider.generateToken('1', 'USER')}` };

function createStubServices(overrides = {}) {
  const noopList = async () => [];
  return {
    auth: { register: async () => ({}), login: async () => ({}) },
    users: { list: noopList, getById: async () => ({}), create: async () => ({}), delete: async () => {} },
    accounts: {
      list: noopList,
      getById: async (id) => {
        throw wrapDomainError(ErrNotFound, `account ${id}`);
      },
      create: async (dto, actor) =>
        new Account({
          id: '10',
          userId: dto.userId ?? actor.userId,
          name: dto.name,
          currency: dto.currency,
          initialBalance: Number(dto.initialBalance).toFixed(2),
          createdAt: '2026-12-10T09:00:00.000Z',
        }),
      replace: async (id, dto) =>
        new Account({
          id,
          userId: '1',
          name: dto.name,
          currency: dto.currency,
          initialBalance: Number(dto.initialBalance).toFixed(2),
          createdAt: '2026-12-10T09:00:00.000Z',
        }),
      delete: async () => {},
      ...overrides.accounts,
    },
    categories: { list: noopList, getById: async () => ({}), create: async () => ({}), createSystem: async () => ({}), replace: async () => ({}), delete: async () => {} },
    transactions: {
      list: noopList,
      getById: async () => ({}),
      create: async () => ({}),
      replace: async () => ({}),
      delete: async () => {},
      ...overrides.transactions,
    },
    budgets: {
      list: noopList,
      getById: async () => ({}),
      create: async () => ({}),
      replace: async () => ({}),
      delete: async () => {},
      ...overrides.budgets,
    },
  };
}

async function startServer(t, overrides = {}) {
  const errorLogs = [];
  const logger = {
    info: () => {},
    error: (msg) => errorLogs.push(JSON.parse(msg)),
  };
  const pool = { query: async () => ({ rows: [{ '?column?': 1 }] }) };
  const server = createApp(
    { service: 'finance-tracker-api' },
    pool,
    { services: createStubServices(overrides), jwtProvider },
    logger,
  );
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => server.close((e) => (e ? reject(e) : resolve()))));
  return { baseUrl: `http://127.0.0.1:${server.address().port}`, errorLogs };
}

test('Validation: multiple invalid fields, unknown field, and 500 hiding continue working under JWT', async (t) => {
  const { baseUrl, errorLogs } = await startServer(t, {
    accounts: {
      getById: async () => {
        throw new Error('relation "accounts" does not exist');
      },
    },
    transactions: {
      create: async () => {
        throw wrapDomainError(ErrInvalidInput, 'category type must match transaction type');
      },
    },
    budgets: {
      create: async () => {
        throw wrapDomainError(ErrConflict, 'budget overlaps');
      },
    },
  });

  const valRes = await fetch(`${baseUrl}/api/v1/accounts`, {
    method: 'POST',
    headers: { ...userHeader, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: '', currency: 'rub', initialBalance: -1 }),
  });
  assert.equal(valRes.status, 400);
  const valBody = await valRes.json();
  assert.equal(valBody.error.code, 'VALIDATION_ERROR');
  assert.deepEqual(
    valBody.error.details.map((d) => d.field),
    ['name', 'currency', 'initialBalance'],
  );

  const massRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'x@example.com', password: 'StrongPassword123', role: 'ADMIN' }),
  });
  assert.equal(massRes.status, 400);
  assert.equal((await massRes.json()).error.code, 'MALFORMED_JSON');

  const err500 = await fetch(`${baseUrl}/api/v1/accounts/1`, { headers: userHeader });
  assert.equal(err500.status, 500);
  const err500Body = await err500.json();
  assert.equal(err500Body.error.message, 'internal server error');
  assert.equal(errorLogs[0].requestId, err500Body.error.requestId);
});
