# Личный финансовый трекер

Учебный проект по дисциплине «Разработка серверных приложений».

## Лабораторная работа №1: Архитектура и проектирование БД
- [ARCHITECTURE.md](ARCHITECTURE.md) — предметная область, бизнес-правила, 3NF-схема и связи.
- `database/schema.sql` — SQL-схема пяти таблиц (`users`, `accounts`, `categories`, `financial_transactions`, `budgets`).
- `diagrams/` — ER- и C4-диаграммы (`.mmd`, `.svg`).
- `finance_tracker_lab.mwb` — модель MySQL Workbench.
- [CONTROL_QUESTIONS.md](CONTROL_QUESTIONS.md) — ответы на контрольные вопросы.

## Лабораторная работа №2: REST API и OpenAPI 3.0.3
- [openapi.yaml](openapi.yaml) — полная спецификация REST API (JWT Bearer, схемы запросов/ответов и ошибок).
- [LAB2_CONTROL_QUESTIONS.md](LAB2_CONTROL_QUESTIONS.md) — ответы на контрольные вопросы.

## Лабораторная работа №3: Базовый HTTP-сервер Node.js
- `src/config.js`, `src/app.js`, `src/server.js` — загрузка конфигурации из окружения, `GET /api/v1/health` и `GET /health`, graceful shutdown по `SIGTERM`/`SIGINT`.
- `tests/health.test.js` — автотесты сервера (`npm test`).

## Лабораторная работа №4: Контейнеризация в Docker
- `Dockerfile` (двухэтапная сборка на `node:24-alpine`, запуск под `USER node`, `HEALTHCHECK`) и `.dockerignore`.
- `scripts/lab4.sh`, `lab4-start.command` — сборка, запуск и проверка контейнера.
