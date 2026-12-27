#!/usr/bin/env bash
set -euo pipefail
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
cd "$(dirname "$0")/.."

set -a
source .env
set +a

mkdir -p output
exec > >(tee output/lab6-verification.log) 2>&1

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

echo '=== 1. Static checks ==='
npm run check
if grep -rn "SELECT \*" src/; then
  echo 'ERROR: SELECT * found in src/'
  exit 1
fi
echo 'No SELECT * found in src/'

echo '=== 2. Unit tests ==='
npm test

echo '=== 3. Docker Compose startup, PostgreSQL health, and main migration ==='
docker compose up --build -d
wait_for_service db
wait_for_service app
docker compose ps -a
docker compose logs --no-color migrate

echo '=== 4. Verify /health endpoint ==='
curl -fsS -i "http://127.0.0.1:${HTTP_PORT:-8080}/health"
echo ''

echo '=== 5. Prepare isolated test database and apply migrations ==='
TEST_DB_NAME="${TEST_DB_NAME:-finance_tracker_test}"
if ! docker compose exec -T db psql -U "$DB_USER" -d "$DB_NAME" -tAc "SELECT 1 FROM pg_database WHERE datname='${TEST_DB_NAME}'" | grep -q 1; then
  docker compose exec -T db psql -v ON_ERROR_STOP=1 -U "$DB_USER" -d "$DB_NAME" -c "CREATE DATABASE ${TEST_DB_NAME};"
fi
docker compose run --rm migrate \
  -path=/migrations \
  -database="postgres://${DB_USER}:${DB_PASSWORD}@db:5432/${TEST_DB_NAME}?sslmode=disable" \
  up
docker compose exec -T db psql -v ON_ERROR_STOP=1 -U "$DB_USER" -d "$TEST_DB_NAME" -c '\dt'

echo '=== 6. Run PostgreSQL integration tests ==='
export TEST_DATABASE_URL="postgres://${DB_USER}:${DB_PASSWORD}@127.0.0.1:${DB_HOST_PORT:-55432}/${TEST_DB_NAME}?sslmode=disable"
npm run test:integration

echo '=== All Lab 6 checks completed successfully ==='
