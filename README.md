# Личный финансовый трекер (ЛР №10 — итоговая сборка)

**Предметная область:** REST API для учёта личных доходов и расходов (несколько счетов, категории, операции, бюджеты на периоды и контроль прав доступа).  
**Стек:** `Node.js 20+` (`node:http`), `PostgreSQL 16`, `pg`, `zod`, `bcryptjs`, `jsonwebtoken`, `Docker Compose`, `golang-migrate`.

## Архитектура

Приложение построено по многослойной архитектуре (подробнее о схеме БД 3НФ и C4 — в [./ARCHITECTURE.md](./ARCHITECTURE.md)):

- **HTTP-слой (`src/http/`)**: `assignRequestId` (`X-Request-ID`) → `controllers.js` + `auth_middleware.js` (Bearer JWT, RBAC) + `validation.js` (`zod`, `.strict()`) → централизованный `error_handler.js` → `access_log.js` (`latency_ms`, `userId`, без секретов).
- **Сервисный слой (`src/service/`)**: `AuthService`, `UserService`, `AccountService`, `CategoryService`, `TransactionService`, `BudgetService` — бизнес-правила, проверка владения (Ownership) и транзакционная проверка пересечений бюджетов (`SELECT ... FOR UPDATE`).
- **Слой данных (`src/domain/`, `src/repository/`)**: доменные модели и ошибки, интерфейсы репозиториев и параметризованные PostgreSQL-запросы.

## Переменные окружения (`.env.example`)

| Переменная | Назначение | Пример |
|---|---|---|
| `DB_HOST` | Хост PostgreSQL внутри Docker-сети | `db` |
| `DB_PORT` | Порт PostgreSQL внутри контейнера | `5432` |
| `DB_USER` | Пользователь БД | `finance_app` |
| `DB_PASSWORD` | Пароль БД (только в `.env`) | `ChangeThisPassword123` |
| `DB_NAME` | Имя базы данных | `finance_tracker` |
| `DB_MAX_CONNS` | Максимум соединений пула `pg` | `10` |
| `DB_HOST_PORT` | Порт PostgreSQL на компьютере | `55432` |
| `HTTP_PORT` | Порт HTTP-сервера | `8080` |
| `NODE_ENV` | Режим работы приложения | `production` |
| `JWT_SECRET` | Секретный ключ подписи JWT (только в `.env`) | `ChangeThisJwtSecretKey...` |
| `JWT_TTL` | Время жизни JWT в секундах | `3600` |

## Запуск с нуля через Docker Compose

```bash
cp .env.example .env
docker compose down -v && docker compose up --build -d
curl -i http://127.0.0.1:8080/api/v1/health
```

## Запуск всех тестов (одной командой)

```bash
# Без БД (unit + security + validation + observability):
npm test

# Вместе со сквозным E2E-тестом против PostgreSQL:
./scripts/verify_lab10.sh
```

Или двойным щелчком по `запустить лб 10.command` в Finder.

## Примеры curl-запросов

```bash
# 1. Регистрация и вход
curl -s -X POST http://127.0.0.1:8080/api/v1/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"email":"demo@example.com","password":"StrongPassword123","displayName":"Demo"}'

TOKEN=$(curl -s -X POST http://127.0.0.1:8080/api/v1/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"demo@example.com","password":"StrongPassword123"}' \
  | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>console.log(JSON.parse(d).accessToken))")

# 2. Создание счёта и просмотр счетов
curl -i -X POST http://127.0.0.1:8080/api/v1/accounts \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"name":"Основная карта","currency":"RUB","initialBalance":15000}'

curl -i http://127.0.0.1:8080/api/v1/accounts -H "Authorization: Bearer $TOKEN"
```

## Документы для защиты

- `lab10_report_and_questions.pdf` (и `output/pdf/lab10_report_and_questions.pdf`) — памятка и ответы на 7 контрольных вопросов простыми словами и на примерах.
- `CONTROL_QUESTIONS.md` — текстовая версия ответов.
- `output/lab10-verification.log` — протокол всех приёмочных проверок П1–П7.

## Ветки по лабораторным работам

| Ветка | Содержимое |
|---|---|
| `lab1` | Архитектура, ER/C4-диаграммы и SQL-схема БД |
| `lab2` | Спецификация REST API (`openapi.yaml`, OpenAPI 3.0.3) |
| `lab3` | Базовый HTTP-сервер Node.js, конфигурация и `/health` |
| `lab4` | Контейнеризация сервера в Docker (`Dockerfile`, `.dockerignore`) |
| `lab5` | PostgreSQL, SQL-миграции, пул соединений и Docker Compose (тег `lab5`) |
| `lab6` | Слой доступа к данным (паттерн Repository, транзакции) (тег `lab6`) |
| `lab7` | Сервисный слой и CRUD-обработчики REST API (тег `lab7`) |
| `lab8` | Валидация DTO (`zod`), `X-Request-ID`, единый обработчик ошибок (тег `lab8`) |
| `lab9` | Аутентификация JWT (`bcryptjs`), роли RBAC и Ownership (тег `lab9`) |
| `lab10` / `main` | Диагностический `/health`, `access_log`, пирамида тестов (Unit + E2E) и финальная сборка (тег `lab10`) |
