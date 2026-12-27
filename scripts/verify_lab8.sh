#!/usr/bin/env bash
set -euo pipefail
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
cd "$(dirname "$0")/.."

mkdir -p output
exec > >(tee output/lab8-verification.log) 2>&1

wait_for_service() {
  local service="$1"
  local cid
  cid="$(docker compose ps -q "$service")"
  for _ in {1..45}; do
    local status
    status="$(docker inspect --format '{{.State.Health.Status}}' "$cid" 2>/dev/null || true)"
    if [ "$status" = "healthy" ]; then
      return 0
    fi
    sleep 2
  done
  docker compose ps -a
  return 1
}

echo '=== 1. Static check & HTTP tests (without DB) ==='
npm run check
npm test

echo '=== 2. Docker Compose startup ==='
docker compose up --build -d
wait_for_service db
wait_for_service app
docker compose ps -a

export API_BASE="http://127.0.0.1:${HTTP_PORT:-8080}/api/v1"

echo '=== 3. Acceptance checks P1-P8 ==='
node --input-type=module <<'NODE'
import assert from 'node:assert/strict';

const API = process.env.API_BASE;
const tag = Date.now();

async function request(method, path, body) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${API}${path}`, {
    method,
    headers,
    body: typeof body === 'string' ? body : body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return {
    status: res.status,
    requestId: res.headers.get('x-request-id'),
    json: text ? JSON.parse(text) : null,
  };
}

// Подготовка тестовых данных через API
const u = await request('POST', '/users', {
  email: `lab8-${tag}@example.test`,
  password: 'StrongPassword123',
  displayName: 'Lab 8 User',
});
assert.equal(u.status, 201);
const userId = Number(u.json.id);

const acc = await request('POST', '/accounts', {
  userId,
  name: `Card-${tag}`,
  currency: 'RUB',
  initialBalance: 1000,
});
assert.equal(acc.status, 201);
const accountId = Number(acc.json.id);

const expCat = await request('POST', '/categories', {
  userId,
  name: `Groceries-${tag}`,
  type: 'EXPENSE',
});
assert.equal(expCat.status, 201);
const expenseCategoryId = Number(expCat.json.id);

// П1: несколько ошибочных полей
const p1 = await request('POST', '/accounts', {
  userId,
  name: '',
  currency: 'rub',
  initialBalance: -10,
});
assert.equal(p1.status, 400);
assert.equal(p1.json.error.code, 'VALIDATION_ERROR');
assert.equal(p1.json.error.requestId, p1.requestId);
assert.deepEqual(
  p1.json.error.details.map((d) => d.field),
  ['name', 'currency', 'initialBalance'],
);
console.log('P1 PASS:', JSON.stringify(p1.json));

// П2: нарушение связи двух полей (periodEnd < periodStart)
const p2 = await request('POST', '/budgets', {
  userId,
  categoryId: expenseCategoryId,
  limitAmount: 5000,
  periodStart: '2026-12-31',
  periodEnd: '2026-12-01',
});
assert.equal(p2.status, 400);
assert.equal(p2.json.error.code, 'VALIDATION_ERROR');
assert.equal(p2.json.error.details[0].field, 'periodEnd');
console.log('P2 PASS:', JSON.stringify(p2.json));

// П3: неизвестное поле ("role":"admin")
const p3 = await request('POST', '/users', {
  email: `mass-${tag}@example.test`,
  password: 'StrongPassword123',
  displayName: 'Hacker',
  role: 'admin',
});
assert.equal(p3.status, 400);
assert.equal(p3.json.error.code, 'MALFORMED_JSON');
assert.deepEqual(p3.json.error.details, [{ field: 'role', issue: 'unknown field' }]);
console.log('P3 PASS:', JSON.stringify(p3.json));

// П4: синтаксически неверный JSON
const p4 = await request('POST', '/accounts', '{"name":');
assert.equal(p4.status, 400);
assert.equal(p4.json.error.code, 'MALFORMED_JSON');
console.log('P4 PASS:', JSON.stringify(p4.json));

// П5: limit=1000
const p5 = await request('GET', '/accounts?limit=1000');
assert.equal(p5.status, 400);
assert.equal(p5.json.error.code, 'VALIDATION_ERROR');
assert.equal(p5.json.error.details[0].field, 'limit');
console.log('P5 PASS:', JSON.stringify(p5.json));

// П6: id=abc
const p6 = await request('GET', '/accounts/abc');
assert.equal(p6.status, 400);
assert.equal(p6.json.error.code, 'VALIDATION_ERROR');
assert.equal(p6.json.error.details[0].field, 'id');
console.log('P6 PASS:', JSON.stringify(p6.json));

// П7: нарушение бизнес-правила (тип операции INCOME для EXPENSE-категории)
const p7 = await request('POST', '/transactions', {
  accountId,
  categoryId: expenseCategoryId,
  amount: 250,
  type: 'INCOME',
  occurredAt: '2026-12-01T10:00:00Z',
});
assert.equal(p7.status, 400);
assert.equal(p7.json.error.code, 'INVALID_INPUT');
console.log('P7 PASS:', JSON.stringify(p7.json));

// П8: ресурс не найден
const p8 = await request('GET', '/accounts/999999999');
assert.equal(p8.status, 404);
assert.equal(p8.json.error.code, 'NOT_FOUND');
console.log('P8 PASS:', JSON.stringify(p8.json));
NODE

echo '=== 4. Acceptance check P9 (500 INTERNAL_ERROR without details + requestId in app log) ==='
docker compose stop db
p9_headers="$(mktemp)"
p9_body="$(mktemp)"
trap 'rm -f "$p9_headers" "$p9_body"' EXIT

p9_status="$(curl -sS -D "$p9_headers" -o "$p9_body" -w '%{http_code}' "${API_BASE}/accounts")"
echo "P9 HTTP status: ${p9_status}"
cat "$p9_body"
echo ''
[ "$p9_status" = "500" ]

p9_req_id="$(node -e "const fs=require('fs');const body=JSON.parse(fs.readFileSync(process.argv[1],'utf8'));if(body.error.code!=='INTERNAL_ERROR'||body.error.message!=='internal server error'||!body.error.requestId)process.exit(1);console.log(body.error.requestId);" "$p9_body")"
echo "P9 requestId: ${p9_req_id}"
grep -i "^X-Request-ID: ${p9_req_id}" "$p9_headers"
docker compose logs --no-color app | grep "$p9_req_id"

echo '=== 5. Restore db and verify /health ==='
docker compose start db
wait_for_service db
curl -fsS -i "http://127.0.0.1:${HTTP_PORT:-8080}/health"
echo ''
echo '=== All Lab 8 checks (P1-P9) completed successfully ==='
