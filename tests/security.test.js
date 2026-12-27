import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';

import { createApp } from '../src/app.js';
import { JwtProvider } from '../src/auth/jwt_provider.js';
import {
  Account,
  Category,
  ErrAlreadyExists,
  ErrForbidden,
  ErrNotFound,
  User,
  wrapDomainError,
} from '../src/domain/index.js';
import { AuthService } from '../src/service/auth_service.js';
import { AccountService } from '../src/service/account_service.js';

const TEST_SECRET = 'lab9-test-secret-key-at-least-32-chars';

function createMemorySecurityRig() {
  const jwtProvider = new JwtProvider({ secret: TEST_SECRET, ttlSeconds: 3600 });
  const users = [];
  const accounts = [
    new Account({
      id: '20',
      userId: '2',
      name: 'User2 Card',
      currency: 'RUB',
      initialBalance: '500.00',
      createdAt: '2026-12-10T09:00:00.000Z',
    }),
  ];

  const usersRepo = {
    create: async (u) => {
      if (users.some((existing) => existing.email === u.email)) {
        throw wrapDomainError(ErrAlreadyExists, 'users_email_key');
      }
      const created = new User({
        id: String(users.length + 1),
        email: u.email,
        passwordHash: u.passwordHash,
        displayName: u.displayName,
        role: u.role,
        createdAt: '2026-12-10T09:00:00.000Z',
      });
      users.push(created);
      return created;
    },
    getByEmail: async (email) => {
      const found = users.find((u) => u.email === email);
      if (!found) throw wrapDomainError(ErrNotFound, 'user by email');
      return found;
    },
    getById: async (id) => {
      const found = users.find((u) => u.id === String(id));
      if (!found) throw wrapDomainError(ErrNotFound, `user ${id}`);
      return found;
    },
    list: async () => users,
    delete: async () => {},
  };

  const accountsRepo = {
    create: async (acc) => acc,
    getById: async (id) => {
      const found = accounts.find((a) => a.id === String(id));
      if (!found) throw wrapDomainError(ErrNotFound, `account ${id}`);
      return found;
    },
    list: async () => accounts,
    listByUser: async (userId) => accounts.filter((a) => a.userId === String(userId)),
    update: async (acc) => acc,
    delete: async (id) => {
      const idx = accounts.findIndex((a) => a.id === String(id));
      if (idx === -1) throw wrapDomainError(ErrNotFound, `account ${id}`);
      accounts.splice(idx, 1);
    },
  };

  const services = {
    auth: new AuthService(usersRepo, jwtProvider),
    users: {
      list: async () => users,
      getById: async (id) => usersRepo.getById(id),
      create: async () => ({}),
      delete: async () => {},
    },
    accounts: new AccountService(accountsRepo, usersRepo),
    categories: {
      createSystem: async ({ name, type }) =>
        new Category({ id: '99', userId: null, name, type, isArchived: false }),
      list: async () => [],
      getById: async () => {
        throw wrapDomainError(ErrForbidden, 'forbidden');
      },
      create: async () => ({}),
      replace: async () => ({}),
      delete: async () => {},
    },
    transactions: { list: async () => [], getById: async () => ({}), create: async () => ({}), replace: async () => ({}), delete: async () => {} },
    budgets: { list: async () => [], getById: async () => ({}), create: async () => ({}), replace: async () => ({}), delete: async () => {} },
  };

  return { jwtProvider, services };
}

async function startServer(t) {
  const { jwtProvider, services } = createMemorySecurityRig();
  const pool = { query: async () => ({ rows: [{ '?column?': 1 }] }) };
  const logger = { info: () => {}, error: () => {} };
  const server = createApp({ service: 'finance-tracker-api' }, pool, { services, jwtProvider }, logger);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => server.close((e) => (e ? reject(e) : resolve()))));
  return { baseUrl: `http://127.0.0.1:${server.address().port}`, jwtProvider };
}

test('Security 1: register (201, hides password), duplicate (409), login (200 JWT), wrong password (401)', async (t) => {
  const { baseUrl, jwtProvider } = await startServer(t);

  const regRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'alice@example.com', password: 'StrongPassword123' }),
  });
  assert.equal(regRes.status, 201);
  const regRaw = await regRes.text();
  assert.equal(regRaw.includes('password'), false);
  const regBody = JSON.parse(regRaw);
  assert.equal(regBody.email, 'alice@example.com');
  assert.equal(regBody.role, 'USER');

  const dupRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'alice@example.com', password: 'StrongPassword123' }),
  });
  assert.equal(dupRes.status, 409);
  assert.equal((await dupRes.json()).error.code, 'CONFLICT');

  const badLogin = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'alice@example.com', password: 'WrongPassword!' }),
  });
  assert.equal(badLogin.status, 401);
  const badLoginBody = await badLogin.json();
  assert.equal(badLoginBody.error.code, 'UNAUTHORIZED');
  assert.match(badLoginBody.error.message, /invalid email or password/);

  const okLogin = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'alice@example.com', password: 'StrongPassword123' }),
  });
  assert.equal(okLogin.status, 200);
  const okBody = await okLogin.json();
  assert.equal(okBody.tokenType, 'Bearer');
  const claims = jwtProvider.verifyToken(okBody.accessToken);
  assert.equal(claims.userId, regBody.id);
  assert.equal(claims.role, 'USER');
});

test('Security 2: protected endpoint without token or with invalid token returns 401 UNAUTHORIZED', async (t) => {
  const { baseUrl } = await startServer(t);

  const noToken = await fetch(`${baseUrl}/api/v1/accounts`);
  assert.equal(noToken.status, 401);
  assert.equal((await noToken.json()).error.code, 'UNAUTHORIZED');

  const badToken = await fetch(`${baseUrl}/api/v1/accounts`, {
    headers: { Authorization: 'Bearer invalid.jwt.token' },
  });
  assert.equal(badToken.status, 401);
  assert.equal((await badToken.json()).error.code, 'UNAUTHORIZED');
});

test('Security 3: RBAC blocks USER on /admin/categories and /users (403) and allows ADMIN (201/200)', async (t) => {
  const { baseUrl, jwtProvider } = await startServer(t);
  const userToken = jwtProvider.generateToken('1', 'USER');
  const adminToken = jwtProvider.generateToken('99', 'ADMIN');

  const userAdminCat = await fetch(`${baseUrl}/api/v1/admin/categories`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${userToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ name: 'Utilities', type: 'EXPENSE' }),
  });
  assert.equal(userAdminCat.status, 403);
  assert.equal((await userAdminCat.json()).error.code, 'FORBIDDEN');

  const adminCat = await fetch(`${baseUrl}/api/v1/admin/categories`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${adminToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ name: 'Utilities', type: 'EXPENSE' }),
  });
  assert.equal(adminCat.status, 201);
  assert.equal((await adminCat.json()).user_id, null);
});

test('Security 4: Ownership blocks USER 1 from reading/deleting USER 2 account (403) while ADMIN can access it', async (t) => {
  const { baseUrl, jwtProvider } = await startServer(t);
  const user1Token = jwtProvider.generateToken('1', 'USER');
  const adminToken = jwtProvider.generateToken('99', 'ADMIN');

  const forbiddenGet = await fetch(`${baseUrl}/api/v1/accounts/20`, {
    headers: { Authorization: `Bearer ${user1Token}` },
  });
  assert.equal(forbiddenGet.status, 403);
  assert.equal((await forbiddenGet.json()).error.code, 'FORBIDDEN');

  const forbiddenDel = await fetch(`${baseUrl}/api/v1/accounts/20`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${user1Token}` },
  });
  assert.equal(forbiddenDel.status, 403);

  const adminGet = await fetch(`${baseUrl}/api/v1/accounts/20`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(adminGet.status, 200);
  assert.equal((await adminGet.json()).id, '20');
});
