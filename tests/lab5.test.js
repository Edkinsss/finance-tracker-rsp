import assert from 'node:assert/strict';
import test from 'node:test';
import { once } from 'node:events';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';

const valid = {
  DB_HOST: 'db', DB_PORT: '5432', DB_USER: 'finance_app',
  DB_PASSWORD: 'safeSecret123', DB_NAME: 'finance_tracker', DB_MAX_CONNS: '10',
};

test('configuration requires PostgreSQL credentials and bounds pool size', () => {
  assert.equal(loadConfig(valid).dbMaxConns, 10);
  assert.equal(loadConfig({ ...valid, DB_MAX_CONNS: '2' }).dbMaxConns, 2);
  for (const key of ['DB_HOST', 'DB_USER', 'DB_PASSWORD', 'DB_NAME']) {
    const env = { ...valid }; delete env[key];
    assert.throws(() => loadConfig(env), new RegExp(key));
  }
  for (const DB_MAX_CONNS of ['0', '-1', 'abc', '1.5']) {
    assert.throws(() => loadConfig({ ...valid, DB_MAX_CONNS }), /DB_MAX_CONNS/);
  }
});

test('health reports 200 while PostgreSQL responds and 503 while it is down', async (t) => {
  let available = true;
  const pool = { query: async () => { if (!available) throw new Error('db unavailable'); return { rows: [{ '?column?': 1 }] }; } };
  const server = createApp({ service: 'finance-tracker-api' }, pool, () => {});
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => server.close((e) => e ? reject(e) : resolve())));
  const url = `http://127.0.0.1:${server.address().port}/health`;
  const ok = await fetch(url);
  assert.equal(ok.status, 200);
  const okBody = await ok.json();
  assert.equal(okBody.status, 'ok');
  assert.equal(okBody.db, 'up');
  assert.ok(Number.isFinite(Date.parse(okBody.timestamp)));

  available = false;
  const down = await fetch(url);
  assert.equal(down.status, 503);
  const downBody = await down.json();
  assert.equal(downBody.status, 'unavailable');
  assert.equal(downBody.db, 'down');
  assert.ok(Number.isFinite(Date.parse(downBody.timestamp)));
});
