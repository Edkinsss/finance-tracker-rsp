#!/usr/bin/env bash
set -euo pipefail
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
cd "$(dirname "$0")/.."

set -a
source .env
set +a

mkdir -p output
exec > >(tee output/lab9-verification.log) 2>&1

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

echo '=== 1. Static check & HTTP security tests (without DB) ==='
npm run check
npm test

echo '=== 2. Docker Compose startup ==='
docker compose up --build -d
wait_for_service db
wait_for_service app
docker compose ps -a

export API_BASE="http://127.0.0.1:${HTTP_PORT:-8080}/api/v1"
export TEST_TAG="$(date +%s)"
export ADMIN_EMAIL="lab9-admin-${TEST_TAG}@example.test"

echo '=== 3. Seed ADMIN account via registration + DB promotion ==='
curl -fsS -X POST "${API_BASE}/auth/register" \
  -H 'Content-Type: application/json' \
  -d "{\"email\":\"${ADMIN_EMAIL}\",\"password\":\"AdminPass123!\",\"displayName\":\"Lab9 Admin\"}" > /dev/null
docker compose exec -T db psql -v ON_ERROR_STOP=1 -U "$DB_USER" -d "$DB_NAME" \
  -c "UPDATE users SET role = 'ADMIN' WHERE email = '${ADMIN_EMAIL}';"

echo '=== 4. Acceptance checks P1-P9 ==='
node --input-type=module <<'NODE'
import assert from 'node:assert/strict';

const API = process.env.API_BASE;
const tag = process.env.TEST_TAG;
const adminEmail = process.env.ADMIN_EMAIL;
const user1Email = `lab9-user1-${tag}@example.test`;
const user2Email = `lab9-user2-${tag}@example.test`;

async function req(method, path, { body, token } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${API}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, raw: text, json: text ? JSON.parse(text) : null };
}

// П1: Регистрация нового пользователя (201, без password и password_hash)
const p1 = await req('POST', '/auth/register', {
  body: { email: user1Email, password: 'UserPass123!', displayName: 'User One' },
});
assert.equal(p1.status, 201);
assert.equal(p1.raw.includes('password'), false);
assert.equal(p1.json.role, 'USER');
console.log('P1 PASS:', p1.raw);

// П2: Повторная регистрация с тем же email -> 409 CONFLICT
const p2 = await req('POST', '/auth/register', {
  body: { email: user1Email, password: 'UserPass123!' },
});
assert.equal(p2.status, 409);
assert.equal(p2.json.error.code, 'CONFLICT');
console.log('P2 PASS:', p2.raw);

// П3: Вход с неверным паролем -> 401 UNAUTHORIZED с общим сообщением
const p3 = await req('POST', '/auth/login', {
  body: { email: user1Email, password: 'WrongPassword!' },
});
assert.equal(p3.status, 401);
assert.equal(p3.json.error.code, 'UNAUTHORIZED');
assert.match(p3.json.error.message, /invalid email or password/);
console.log('P3 PASS:', p3.raw);

// П4: Вход с корректными данными -> 200 OK + JWT accessToken
const p4 = await req('POST', '/auth/login', {
  body: { email: user1Email, password: 'UserPass123!' },
});
assert.equal(p4.status, 200);
assert.ok(p4.json.accessToken);
const user1Token = p4.json.accessToken;
console.log('P4 PASS: user1 accessToken received');

// Регистрация и вход user2 + вход admin
await req('POST', '/auth/register', {
  body: { email: user2Email, password: 'UserPass123!', displayName: 'User Two' },
});
const user2Token = (await req('POST', '/auth/login', {
  body: { email: user2Email, password: 'UserPass123!' },
})).json.accessToken;
const adminToken = (await req('POST', '/auth/login', {
  body: { email: adminEmail, password: 'AdminPass123!' },
})).json.accessToken;

// П5: Обращение к защищённому эндпоинту без заголовка Authorization -> 401 UNAUTHORIZED
const p5 = await req('GET', '/accounts');
assert.equal(p5.status, 401);
assert.equal(p5.json.error.code, 'UNAUTHORIZED');
console.log('P5 PASS:', p5.raw);

// П6: Обращение с повреждённым токеном -> 401 UNAUTHORIZED
const p6 = await req('GET', '/accounts', { token: 'invalid.token' });
assert.equal(p6.status, 401);
assert.equal(p6.json.error.code, 'UNAUTHORIZED');
console.log('P6 PASS:', p6.raw);

// П7: Вызов административного эндпоинта с токеном роли USER -> 403 FORBIDDEN
const p7 = await req('POST', '/admin/categories', {
  token: user1Token,
  body: { name: `SysCat-${tag}`, type: 'EXPENSE' },
});
assert.equal(p7.status, 403);
assert.equal(p7.json.error.code, 'FORBIDDEN');
console.log('P7 PASS:', p7.raw);

// П8: Вызов того же эндпоинта с токеном роли ADMIN -> 201 Created
const p8 = await req('POST', '/admin/categories', {
  token: adminToken,
  body: { name: `SysCat-${tag}`, type: 'EXPENSE' },
});
assert.equal(p8.status, 201);
assert.equal(p8.json.user_id, null);
console.log('P8 PASS:', p8.raw);

// П9: Попытка user1 получить/удалить счёт, созданный user2 -> 403 FORBIDDEN
const user2Acc = await req('POST', '/accounts', {
  token: user2Token,
  body: { name: `SecretAcc-${tag}`, currency: 'RUB', initialBalance: 500 },
});
assert.equal(user2Acc.status, 201);
const acc2Id = user2Acc.json.id;

const p9Get = await req('GET', `/accounts/${acc2Id}`, { token: user1Token });
assert.equal(p9Get.status, 403);
assert.equal(p9Get.json.error.code, 'FORBIDDEN');

const p9Del = await req('DELETE', `/accounts/${acc2Id}`, { token: user1Token });
assert.equal(p9Del.status, 403);
assert.equal(p9Del.json.error.code, 'FORBIDDEN');
console.log('P9 PASS:', p9Get.raw);
NODE

echo '=== 5. Check app logs contain no Authorization header or password ==='
if docker compose logs --no-color app | grep -qiE 'Bearer |UserPass123|AdminPass123'; then
  echo 'ERROR: sensitive auth data leaked to app logs!'
  exit 1
fi
echo 'No tokens or passwords leaked in app logs.'

echo '=== All Lab 9 checks (P1-P9) completed successfully ==='
