import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';

import { createApp } from '../src/app.js';
import { JwtProvider } from '../src/auth/jwt_provider.js';

const jwtProvider = new JwtProvider({
  secret: 'lab10-observability-secret-key-32chars!',
  ttlSeconds: 3600,
});

test('Observability 1: /api/v1/health returns 200 UP/UP when DB responds and 503 DOWN/DOWN when DB fails', async (t) => {
  let dbHealthy = true;
  const pool = {
    query: async () => {
      if (!dbHealthy) throw new Error('connection refused');
      return { rows: [{ '?column?': 1 }] };
    },
  };
  const logger = { info: () => {}, error: () => {} };
  const server = createApp(
    { service: 'finance-tracker-api' },
    pool,
    { services: {}, jwtProvider },
    logger,
  );
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => server.close((e) => (e ? reject(e) : resolve()))));

  const url = `http://127.0.0.1:${server.address().port}/api/v1/health`;
  const okRes = await fetch(url);
  assert.equal(okRes.status, 200);
  const okBody = await okRes.json();
  assert.equal(okBody.status, 'UP');
  assert.equal(okBody.db, 'UP');

  dbHealthy = false;
  const downRes = await fetch(url);
  assert.equal(downRes.status, 503);
  const downBody = await downRes.json();
  assert.equal(downBody.status, 'DOWN');
  assert.equal(downBody.db, 'DOWN');
});

test('Observability 2: access logs record requestId, method, path, status, latency_ms, userId without tokens or passwords', async (t) => {
  const rawLogs = [];
  const logger = {
    info: (line) => rawLogs.push(line),
    error: () => {},
  };
  const pool = { query: async () => ({ rows: [{ '?column?': 1 }] }) };
  const services = {
    accounts: { list: async () => [] },
  };
  const server = createApp(
    { service: 'finance-tracker-api' },
    pool,
    { services, jwtProvider },
    logger,
  );
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => server.close((e) => (e ? reject(e) : resolve()))));

  const token = jwtProvider.generateToken('42', 'USER');
  const res = await fetch(`http://127.0.0.1:${server.address().port}/api/v1/accounts`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(res.status, 200);
  const reqId = res.headers.get('x-request-id');

  assert.equal(rawLogs.length, 1);
  assert.equal(rawLogs[0].includes('Bearer'), false);
  assert.equal(rawLogs[0].includes(token), false);

  const parsed = JSON.parse(rawLogs[0]);
  assert.equal(parsed.requestId, reqId);
  assert.equal(parsed.method, 'GET');
  assert.equal(parsed.path, '/api/v1/accounts');
  assert.equal(parsed.status, 200);
  assert.equal(parsed.userId, '42');
  assert.equal(typeof parsed.latency_ms, 'number');
  assert.ok(parsed.latency_ms >= 0);
});
