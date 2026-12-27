#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
set -a
source .env
set +a
mkdir -p output
exec > >(tee output/lab5-verification.log) 2>&1
wait_for_app() {
  for attempt in {1..45}; do
    status=$(docker compose ps --format json app | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{try{console.log(JSON.parse(s).Health||'')}catch{}})")
    [ "$status" = healthy ] && return
    sleep 2
  done
  docker compose ps -a
  return 1
}
echo '=== Compose startup, PostgreSQL health, and migration ==='
docker compose up --build -d
wait_for_app
docker compose ps -a
docker compose logs --no-color migrate
curl -i http://127.0.0.1:"${HTTP_PORT:-8080}"/health

echo '=== Health returns 503 while PostgreSQL is stopped ==='
docker compose stop db
code=$(curl -sS --max-time 5 -o output/health-down.json -w '%{http_code}' http://127.0.0.1:"${HTTP_PORT:-8080}"/health)
cat output/health-down.json
[ "$code" = 503 ]
docker compose start db
for attempt in {1..30}; do
  status=$(docker inspect --format '{{.State.Health.Status}}' "$(docker compose ps -q db)")
  [ "$status" = healthy ] && break
  sleep 2
done
curl -i http://127.0.0.1:"${HTTP_PORT:-8080}"/health

echo '=== Tables and migration version ==='
docker compose exec -T db psql -v ON_ERROR_STOP=1 -U "$DB_USER" -d "$DB_NAME" -c '\dt'
docker compose exec -T db psql -v ON_ERROR_STOP=1 -U "$DB_USER" -d "$DB_NAME" -c 'SELECT version, dirty FROM schema_migrations;'

echo '=== Create test records, then prove CHECK rejects a negative amount ==='
docker compose exec -T db psql -v ON_ERROR_STOP=1 -U "$DB_USER" -d "$DB_NAME" <<'SQL'
INSERT INTO users(email,password_hash,display_name) VALUES ('lab5@example.test','not-a-real-password-hash','Lab 5') ON CONFLICT(email) DO NOTHING;
INSERT INTO accounts(user_id,name,currency,initial_balance) SELECT user_id,'Lab 5 account','RUB',1000 FROM users WHERE email='lab5@example.test' ON CONFLICT(user_id,name) DO NOTHING;
INSERT INTO categories(user_id,name,type) SELECT user_id,'Lab 5 expense','EXPENSE' FROM users WHERE email='lab5@example.test' ON CONFLICT DO NOTHING;
INSERT INTO financial_transactions(account_id,category_id,amount,type,occurred_at,description)
SELECT a.account_id,c.category_id,125.50,'EXPENSE',now(),'Lab 5 test row' FROM accounts a JOIN users u USING(user_id) JOIN categories c USING(user_id)
WHERE u.email='lab5@example.test' AND a.name='Lab 5 account' AND c.name='Lab 5 expense'
AND NOT EXISTS (SELECT 1 FROM financial_transactions WHERE description='Lab 5 test row');
SELECT email, name, amount FROM users JOIN accounts USING(user_id) JOIN financial_transactions USING(account_id) WHERE email='lab5@example.test';
SQL
set +e
error=$(docker compose exec -T db psql -U "$DB_USER" -d "$DB_NAME" -c "INSERT INTO financial_transactions(account_id,category_id,amount,type,occurred_at) SELECT a.account_id,c.category_id,-1,'EXPENSE',now() FROM accounts a JOIN categories c USING(user_id) JOIN users u USING(user_id) WHERE u.email='lab5@example.test' LIMIT 1;" 2>&1)
result=$?
set -e
[ "$result" -ne 0 ]
echo 'Negative amount rejected by CHECK (expected).'

echo '=== Prove data survives compose down/up ==='
docker compose down
docker compose up -d
wait_for_app
docker compose exec -T db psql -v ON_ERROR_STOP=1 -U "$DB_USER" -d "$DB_NAME" -c "SELECT email, name FROM users JOIN accounts USING(user_id) WHERE email='lab5@example.test';"

echo '=== Roll migration back, then apply again ==='
docker compose run --rm migrate -path=/migrations -database "postgres://${DB_USER}:${DB_PASSWORD}@db:5432/${DB_NAME}?sslmode=disable" down 1
docker compose exec -T db psql -U "$DB_USER" -d "$DB_NAME" -c '\dt'
docker compose run --rm migrate -path=/migrations -database "postgres://${DB_USER}:${DB_PASSWORD}@db:5432/${DB_NAME}?sslmode=disable" up
docker compose exec -T db psql -U "$DB_USER" -d "$DB_NAME" -c '\dt'
docker compose exec -T db psql -U "$DB_USER" -d "$DB_NAME" -c 'SELECT version, dirty FROM schema_migrations;'

echo '=== Final running state ==='
docker compose up -d
wait_for_app
docker compose ps -a
curl -i http://127.0.0.1:"${HTTP_PORT:-8080}"/health
echo 'All Lab 5 checks completed.'
