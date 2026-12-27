import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';

test('configuration defaults and environment overrides', () => {
  assert.deepEqual(loadConfig({}), {
    host: '0.0.0.0', port: 8080, environment: 'development', service: 'finance-tracker-api',
  });
  assert.deepEqual(loadConfig({ HTTP_PORT: '9090', NODE_ENV: 'production', APP_NAME: 'test-api' }), {
    host: '0.0.0.0', port: 9090, environment: 'production', service: 'test-api',
  });
});

test('invalid ports fail before server startup', () => {
  for (const HTTP_PORT of ['', '0', '-1', '65536', '8080abc', '1.5']) {
    assert.throws(() => loadConfig({ HTTP_PORT }), /HTTP_PORT/);
  }
});

test('HTTP health, method handling and unknown resources', async (t) => {
  const server = createApp(loadConfig({ NODE_ENV: 'test', APP_NAME: 'test-api' }), () => {});
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => server.close((e) => e ? reject(e) : resolve())));
  const base = `http://127.0.0.1:${server.address().port}`;

  for (const path of ['/api/v1/health', '/health', '/api/v1/health?probe=1']) {
    const response = await fetch(base + path);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /application\/json/);
    const body = await response.json();
    assert.equal(body.status, 'ok');
    assert.equal(body.environment, 'test');
    assert.equal(body.service, 'test-api');
    assert.ok(Number.isFinite(Date.parse(body.timestamp)));
  }

  const head = await fetch(base + '/health', { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');

  const invalidMethod = await fetch(base + '/health', { method: 'POST' });
  assert.equal(invalidMethod.status, 405);
  assert.equal(invalidMethod.headers.get('allow'), 'GET, HEAD');

  const missing = await fetch(base + '/api/v1/accounts');
  assert.equal(missing.status, 404);
  const error = await missing.json();
  assert.equal(error.code, 'NOT_FOUND');
  assert.ok(error.message && error.timestamp);
});
