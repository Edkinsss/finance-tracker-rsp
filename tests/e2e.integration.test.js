import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import pg from 'pg';

import { createApp } from '../src/app.js';
import { JwtProvider } from '../src/auth/jwt_provider.js';
import { createPostgresRepositories } from '../src/repository/postgres/index.js';
import { createServices } from '../src/service/index.js';

const { Pool } = pg;
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL?.trim();

if (!TEST_DATABASE_URL) {
  test(
    'End-to-End API lifecycle test (set TEST_DATABASE_URL to run)',
    { skip: 'TEST_DATABASE_URL is not set' },
    () => {},
  );
} else {
  const pool = new Pool({ connectionString: TEST_DATABASE_URL, max: 10 });
  const jwtProvider = new JwtProvider({
    secret: 'lab10-e2e-integration-secret-key-32!',
    ttlSeconds: 3600,
  });
  const repositories = createPostgresRepositories(pool);
  const services = createServices(pool, repositories, jwtProvider);

  test.after(async () => {
    await pool.end();
  });

  test('E2E API lifecycle: health -> register -> login -> account -> category -> transaction -> budget -> conflict -> delete', async (t) => {
    const server = createApp(
      { service: 'finance-tracker-api' },
      pool,
      { repositories, services, jwtProvider },
      { info: () => {}, error: () => {} },
    );
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => new Promise((resolve, reject) => server.close((e) => (e ? reject(e) : resolve()))));

    const api = `http://127.0.0.1:${server.address().port}/api/v1`;
    const tag = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const email = `e2e-${tag}@example.test`;
    let createdUserId = null;

    t.after(async () => {
      if (createdUserId) {
        try {
          await repositories.users.delete(createdUserId);
        } catch {
          // Уже удалён или очищен
        }
      }
    });

    async function call(method, path, { body, token } = {}) {
      const headers = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      const res = await fetch(`${api}${path}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const text = await res.text();
      return { status: res.status, json: text ? JSON.parse(text) : null };
    }

    // 1. Health UP/UP
    const health = await call('GET', '/health');
    assert.equal(health.status, 200);
    assert.equal(health.json.status, 'UP');
    assert.equal(health.json.db, 'UP');

    // 2. Регистрация и вход
    const reg = await call('POST', '/auth/register', {
      body: { email, password: 'E2ePassword123!', displayName: 'E2E User' },
    });
    assert.equal(reg.status, 201);
    createdUserId = reg.json.id;

    const login = await call('POST', '/auth/login', {
      body: { email, password: 'E2ePassword123!' },
    });
    assert.equal(login.status, 200);
    const token = login.json.accessToken;
    assert.ok(token);

    // 3. Создание и чтение счёта + проверка конфликта дубликата
    const acc = await call('POST', '/accounts', {
      token,
      body: { name: `E2E Card ${tag}`, currency: 'RUB', initialBalance: 5000 },
    });
    assert.equal(acc.status, 201);
    const accountId = Number(acc.json.id);

    const accList = await call('GET', '/accounts', { token });
    assert.equal(accList.status, 200);
    assert.ok(accList.json.some((a) => Number(a.id) === accountId));

    const dupAcc = await call('POST', '/accounts', {
      token,
      body: { name: `E2E Card ${tag}`, currency: 'RUB', initialBalance: 100 },
    });
    assert.equal(dupAcc.status, 409);
    assert.equal(dupAcc.json.error.code, 'CONFLICT');

    // 4. Категория и финансовая операция (включая отказ при несовпадении типа)
    const cat = await call('POST', '/categories', {
      token,
      body: { name: `Food ${tag}`, type: 'EXPENSE' },
    });
    assert.equal(cat.status, 201);
    const categoryId = Number(cat.json.id);

    const occurredAt = new Date(Date.now() - 60_000).toISOString();
    const mismatchTx = await call('POST', '/transactions', {
      token,
      body: { accountId, categoryId, amount: 250.5, type: 'INCOME', occurredAt },
    });
    assert.equal(mismatchTx.status, 400);
    assert.equal(mismatchTx.json.error.code, 'INVALID_INPUT');

    const tx = await call('POST', '/transactions', {
      token,
      body: { accountId, categoryId, amount: 250.5, type: 'EXPENSE', occurredAt, description: 'Lunch' },
    });
    assert.equal(tx.status, 201);
    assert.equal(tx.json.amount, '250.50');

    // 5. Бюджет и конфликт пересечения периодов (SELECT ... FOR UPDATE)
    const b1 = await call('POST', '/budgets', {
      token,
      body: { categoryId, limitAmount: 20000, periodStart: '2026-12-01', periodEnd: '2026-12-31' },
    });
    assert.equal(b1.status, 201);

    const bOverlap = await call('POST', '/budgets', {
      token,
      body: { categoryId, limitAmount: 10000, periodStart: '2026-12-15', periodEnd: '2027-01-15' },
    });
    assert.equal(bOverlap.status, 409);
    assert.equal(bOverlap.json.error.code, 'CONFLICT');

    // 6. Удаление транзакции, счёта и проверка 404 после удаления
    assert.equal((await call('DELETE', `/transactions/${tx.json.id}`, { token })).status, 204);
    assert.equal((await call('DELETE', `/accounts/${accountId}`, { token })).status, 204);
    assert.equal((await call('GET', `/accounts/${accountId}`, { token })).status, 404);
  });
}
