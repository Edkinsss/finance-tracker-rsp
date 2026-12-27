import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';

import { createApp } from '../src/app.js';
import {
  Account,
  ErrAlreadyExists,
  ErrConflict,
  ErrInvalidInput,
  ErrNotFound,
  User,
  wrapDomainError,
} from '../src/domain/index.js';

function createStubServices(overrides = {}) {
  const noopList = async () => [];
  return {
    users: {
      list: noopList,
      getById: async (id) => {
        throw wrapDomainError(ErrNotFound, `user ${id}`);
      },
      create: async ({ email, displayName }) =>
        new User({
          id: '1',
          email,
          passwordHash: 'scrypt$secret$hash',
          displayName,
          role: 'USER',
          createdAt: '2026-12-03T09:00:00.000Z',
        }),
      delete: async () => {},
      ...overrides.users,
    },
    accounts: {
      list: noopList,
      getById: async (id) => {
        throw wrapDomainError(ErrNotFound, `account ${id}`);
      },
      create: async (dto) =>
        new Account({
          id: '10',
          userId: dto.userId,
          name: dto.name,
          currency: dto.currency,
          initialBalance: Number(dto.initialBalance).toFixed(2),
          createdAt: '2026-12-03T09:00:00.000Z',
        }),
      replace: async (id, dto) =>
        new Account({
          id,
          userId: '1',
          name: dto.name,
          currency: dto.currency,
          initialBalance: Number(dto.initialBalance).toFixed(2),
          createdAt: '2026-12-03T09:00:00.000Z',
        }),
      delete: async () => {},
      ...overrides.accounts,
    },
    categories: {
      list: noopList,
      getById: async (id) => {
        throw wrapDomainError(ErrNotFound, `category ${id}`);
      },
      create: async () => ({}),
      replace: async () => ({}),
      delete: async () => {},
      ...overrides.categories,
    },
    transactions: {
      list: noopList,
      getById: async (id) => {
        throw wrapDomainError(ErrNotFound, `transaction ${id}`);
      },
      create: async () => ({}),
      replace: async () => ({}),
      delete: async () => {},
      ...overrides.transactions,
    },
    budgets: {
      list: noopList,
      getById: async (id) => {
        throw wrapDomainError(ErrNotFound, `budget ${id}`);
      },
      create: async () => ({}),
      replace: async () => ({}),
      delete: async () => {},
      ...overrides.budgets,
    },
  };
}

async function startTestServer(t, { servicesOverrides = {}, poolQuery } = {}) {
  const infoLogs = [];
  const errorLogs = [];
  const logger = {
    info: (msg) => infoLogs.push(JSON.parse(msg)),
    error: (msg) => errorLogs.push(JSON.parse(msg)),
  };
  const pool = {
    query: poolQuery ?? (async () => ({ rows: [{ '?column?': 1 }] })),
  };
  const services = createStubServices(servicesOverrides);
  const server = createApp({ service: 'finance-tracker-api' }, pool, { services }, logger);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => server.close((e) => (e ? reject(e) : resolve()))));

  return {
    baseUrl: `http://127.0.0.1:${server.address().port}`,
    infoLogs,
    errorLogs,
  };
}

test('HTTP 1: POST with multiple invalid fields returns 400 VALIDATION_ERROR with all fields in details', async (t) => {
  const { baseUrl } = await startTestServer(t);
  const res = await fetch(`${baseUrl}/api/v1/accounts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId: 1, name: '', currency: 'rub', initialBalance: -10 }),
  });

  assert.equal(res.status, 400);
  const body = await res.json();
  const headerReqId = res.headers.get('x-request-id');
  assert.ok(headerReqId);
  assert.equal(body.error.code, 'VALIDATION_ERROR');
  assert.equal(body.error.requestId, headerReqId);
  assert.ok(Number.isFinite(Date.parse(body.error.timestamp)));

  const fields = body.error.details.map((d) => d.field);
  assert.ok(fields.includes('name'));
  assert.ok(fields.includes('currency'));
  assert.ok(fields.includes('initialBalance'));
});

test('HTTP 2: cross-field rule (periodEnd < periodStart) returns 400 VALIDATION_ERROR', async (t) => {
  const { baseUrl } = await startTestServer(t);
  const res = await fetch(`${baseUrl}/api/v1/budgets`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      userId: 1,
      categoryId: 2,
      limitAmount: 15000,
      periodStart: '2026-12-31',
      periodEnd: '2026-12-01',
    }),
  });

  assert.equal(res.status, 400);
  const body = await res.json();
  assert.equal(body.error.code, 'VALIDATION_ERROR');
  assert.equal(body.error.details[0].field, 'periodEnd');
});

test('HTTP 3: unknown field (mass assignment attempt "role":"admin") returns 400 MALFORMED_JSON', async (t) => {
  const { baseUrl } = await startTestServer(t);
  const res = await fetch(`${baseUrl}/api/v1/users`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'alice@example.com',
      password: 'StrongPassword123',
      displayName: 'Alice',
      role: 'ADMIN',
    }),
  });

  assert.equal(res.status, 400);
  const body = await res.json();
  assert.equal(body.error.code, 'MALFORMED_JSON');
  assert.deepEqual(body.error.details, [{ field: 'role', issue: 'unknown field' }]);
});

test('HTTP 4: syntactically broken JSON returns 400 MALFORMED_JSON', async (t) => {
  const { baseUrl } = await startTestServer(t);
  const res = await fetch(`${baseUrl}/api/v1/accounts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{"name":',
  });

  assert.equal(res.status, 400);
  const body = await res.json();
  assert.equal(body.error.code, 'MALFORMED_JSON');
});

test('HTTP 5: distinguishes missing required field from explicit 0 value', async (t) => {
  const { baseUrl } = await startTestServer(t);

  // PUT /accounts/1 без initialBalance -> "is required" (400)
  const missingRes = await fetch(`${baseUrl}/api/v1/accounts/1`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Main Card', currency: 'RUB' }),
  });
  assert.equal(missingRes.status, 400);
  const missingBody = await missingRes.json();
  assert.equal(missingBody.error.code, 'VALIDATION_ERROR');
  assert.deepEqual(missingBody.error.details, [{ field: 'initialBalance', issue: 'is required' }]);

  // PUT /accounts/1 с initialBalance: 0 -> 200 OK
  const zeroRes = await fetch(`${baseUrl}/api/v1/accounts/1`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Main Card', currency: 'RUB', initialBalance: 0 }),
  });
  assert.equal(zeroRes.status, 200);
  const zeroBody = await zeroRes.json();
  assert.equal(zeroBody.initial_balance, '0.00');
});

test('HTTP 6: invalid query params (limit=1000, offset=-1) and path id=abc return 400 VALIDATION_ERROR', async (t) => {
  const { baseUrl } = await startTestServer(t);

  const queryRes = await fetch(`${baseUrl}/api/v1/accounts?limit=1000&offset=-1`);
  assert.equal(queryRes.status, 400);
  const queryBody = await queryRes.json();
  assert.equal(queryBody.error.code, 'VALIDATION_ERROR');
  assert.deepEqual(
    queryBody.error.details.map((d) => d.field),
    ['limit', 'offset'],
  );

  const idRes = await fetch(`${baseUrl}/api/v1/accounts/abc`);
  assert.equal(idRes.status, 400);
  const idBody = await idRes.json();
  assert.equal(idBody.error.code, 'VALIDATION_ERROR');
  assert.deepEqual(idBody.error.details, [{ field: 'id', issue: 'must be a positive integer' }]);
});

test('HTTP 7: domain errors map centrally to 400 INVALID_INPUT, 404 NOT_FOUND, and 409 CONFLICT', async (t) => {
  const { baseUrl } = await startTestServer(t, {
    servicesOverrides: {
      transactions: {
        create: async () => {
          throw wrapDomainError(ErrInvalidInput, 'category type must match transaction type');
        },
      },
      budgets: {
        create: async () => {
          throw wrapDomainError(ErrConflict, 'budget period overlaps with an existing budget');
        },
      },
      users: {
        create: async () => {
          throw wrapDomainError(ErrAlreadyExists, 'users_email_key');
        },
      },
    },
  });

  const invalidRes = await fetch(`${baseUrl}/api/v1/transactions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      accountId: 1,
      categoryId: 2,
      amount: 100,
      type: 'INCOME',
      occurredAt: '2026-12-01T10:00:00Z',
    }),
  });
  assert.equal(invalidRes.status, 400);
  assert.equal((await invalidRes.json()).error.code, 'INVALID_INPUT');

  const notFoundRes = await fetch(`${baseUrl}/api/v1/accounts/999999`);
  assert.equal(notFoundRes.status, 404);
  assert.equal((await notFoundRes.json()).error.code, 'NOT_FOUND');

  const conflictRes = await fetch(`${baseUrl}/api/v1/budgets`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      userId: 1,
      categoryId: 2,
      limitAmount: 5000,
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
    }),
  });
  assert.equal(conflictRes.status, 409);
  assert.equal((await conflictRes.json()).error.code, 'CONFLICT');
});

test('HTTP 8: internal 500 hides DB details from client and logs full error + stack with matching requestId', async (t) => {
  const { baseUrl, errorLogs, infoLogs } = await startTestServer(t, {
    servicesOverrides: {
      accounts: {
        getById: async () => {
          throw new Error('relation "accounts" does not exist at character 15');
        },
      },
    },
  });

  const res = await fetch(`${baseUrl}/api/v1/accounts/1`);
  assert.equal(res.status, 500);
  const headerReqId = res.headers.get('x-request-id');
  assert.ok(headerReqId);

  const rawText = await res.text();
  assert.equal(rawText.includes('relation'), false);
  assert.equal(rawText.includes('does not exist'), false);

  const body = JSON.parse(rawText);
  assert.equal(body.error.code, 'INTERNAL_ERROR');
  assert.equal(body.error.message, 'internal server error');
  assert.equal(body.error.requestId, headerReqId);

  assert.equal(errorLogs.length, 1);
  assert.equal(errorLogs[0].requestId, headerReqId);
  assert.match(errorLogs[0].error, /relation "accounts" does not exist/);
  assert.ok(typeof errorLogs[0].stack === 'string' && errorLogs[0].stack.length > 0);
  assert.equal(infoLogs[0].requestId, headerReqId);
  assert.equal(infoLogs[0].status, 500);
});

test('HTTP 9: valid POST /api/v1/users succeeds with 201, X-Request-ID header, and omits passwordHash', async (t) => {
  const { baseUrl } = await startTestServer(t);
  const res = await fetch(`${baseUrl}/api/v1/users`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'alice@example.com',
      password: 'StrongPassword123',
      displayName: 'Alice',
    }),
  });

  assert.equal(res.status, 201);
  assert.ok(res.headers.get('x-request-id'));
  const raw = await res.text();
  assert.equal(raw.includes('passwordHash'), false);
  assert.equal(raw.includes('scrypt'), false);
  const body = JSON.parse(raw);
  assert.equal(body.email, 'alice@example.com');
  assert.equal(body.role, 'USER');
});
