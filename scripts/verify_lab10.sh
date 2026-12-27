#!/usr/bin/env bash
set -euo pipefail
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
cd "$(dirname "$0")/.."

set -a
source .env
set +a

mkdir -p output
exec > >(tee output/lab10-verification.log) 2>&1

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

echo '=== P1: Clean Docker Compose startup (down -v && up --build -d) ==='
docker compose down -v
docker compose up --build -d
wait_for_service db
wait_for_service app
docker compose ps -a
docker compose logs --no-color migrate

echo '=== P2: GET /api/v1/health returns 200 UP/UP while DB is running ==='
curl -fsS -i "http://127.0.0.1:${HTTP_PORT:-8080}/api/v1/health"
echo ''

echo '=== P3: GET /api/v1/health returns 503 DOWN/DOWN while DB is stopped ==='
docker compose stop db
p3_body="$(mktemp)"
trap 'rm -f "$p3_body"' EXIT
p3_status="$(curl -sS --max-time 5 -o "$p3_body" -w '%{http_code}' "http://127.0.0.1:${HTTP_PORT:-8080}/api/v1/health")"
cat "$p3_body"
echo ''
[ "$p3_status" = "503" ]
grep -q '"status":"DOWN"' "$p3_body"
grep -q '"db":"DOWN"' "$p3_body"
docker compose start db
wait_for_service db
curl -fsS "http://127.0.0.1:${HTTP_PORT:-8080}/api/v1/health" | grep -q '"status":"UP"'

echo '=== P4: Structured access logs (requestId, method, path, status, latency_ms, no secrets) ==='
export API_BASE="http://127.0.0.1:${HTTP_PORT:-8080}/api/v1"
P4_EMAIL="lab10-log-$(date +%s)@example.test"
P4_PASS="LogSecretPass123!"
curl -fsS -X POST "${API_BASE}/auth/register" -H 'Content-Type: application/json' \
  -d "{\"email\":\"${P4_EMAIL}\",\"password\":\"${P4_PASS}\"}" > /dev/null
P4_TOKEN="$(curl -fsS -X POST "${API_BASE}/auth/login" -H 'Content-Type: application/json' \
  -d "{\"email\":\"${P4_EMAIL}\",\"password\":\"${P4_PASS}\"}" | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>console.log(JSON.parse(d).accessToken))")"
curl -fsS "${API_BASE}/accounts" -H "Authorization: Bearer ${P4_TOKEN}" > /dev/null

docker compose logs --no-color --tail=15 app
if docker compose logs --no-color app | grep -qE "Bearer |${P4_PASS}|${P4_TOKEN}"; then
  echo 'ERROR: password or Bearer token leaked into app logs!'
  exit 1
fi
docker compose logs --no-color --tail=10 app | grep -q '"latency_ms":'

echo '=== P5: Prepare isolated test DB and run ALL tests in ONE command ==='
TEST_DB_NAME="${TEST_DB_NAME:-finance_tracker_test}"
if ! docker compose exec -T db psql -U "$DB_USER" -d "$DB_NAME" -tAc "SELECT 1 FROM pg_database WHERE datname='${TEST_DB_NAME}'" | grep -q 1; then
  docker compose exec -T db psql -v ON_ERROR_STOP=1 -U "$DB_USER" -d "$DB_NAME" -c "CREATE DATABASE ${TEST_DB_NAME};"
fi
docker compose run --rm migrate \
  -path=/migrations \
  -database="postgres://${DB_USER}:${DB_PASSWORD}@db:5432/${TEST_DB_NAME}?sslmode=disable" \
  up

npm run check
export TEST_DATABASE_URL="postgres://${DB_USER}:${DB_PASSWORD}@127.0.0.1:${DB_HOST_PORT:-55432}/${TEST_DB_NAME}?sslmode=disable"
npm test

echo '=== P6: Lint openapi.yaml ==='
npx --yes @redocly/cli lint openapi.yaml

echo '=== P7: Hygiene check (.gitignore & .env.example) ==='
grep -q '^\.env$' .gitignore
grep -q '^node_modules/' .gitignore
for key in DB_HOST DB_PORT DB_USER DB_PASSWORD DB_NAME DB_MAX_CONNS DB_HOST_PORT HTTP_PORT NODE_ENV JWT_SECRET JWT_TTL; do
  grep -q "^${key}=" .env.example
done
echo 'All env variables documented in .env.example and ignored properly.'

echo '=== All Lab 10 checks (P1-P7) completed successfully ==='
