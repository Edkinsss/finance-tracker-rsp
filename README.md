# Лабораторная работа №6

**Тема:** Реализация слоя доступа к данным (паттерн Repository)  
**Предметная область:** Личный финансовый трекер (`Node.js` + `pg` + `PostgreSQL 16`)

Папка самодостаточна: опирается на схему и Docker Compose из ЛР №5 (`лб 5/` оставлена без изменений).

## Что реализовано

1. **Доменные модели и ошибки (`src/domain/`)**:
   - `errors.js` — класс `DomainError`, эталонные ошибки `ErrNotFound`, `ErrAlreadyExists`, `ErrConflict`, `ErrInvalidInput`, функции `wrapDomainError` и `isDomainError` (без зависимости от `pg` и HTTP).
   - Модели `User`, `Account`, `Category`, `Transaction`, `Budget`.
   - Денежные значения (`initialBalance`, `amount`, `limitAmount`) хранятся и передаются строками (`NUMERIC(14, 2)`), без использования `float`.
   - `User.toJSON()` исключает `passwordHash` при сериализации в JSON.
2. **Интерфейсы репозиториев (`src/repository/interfaces.js`)**:
   - Абстрактные классы `UserRepository`, `AccountRepository`, `CategoryRepository`, `TransactionRepository`, `BudgetRepository` отделены от PostgreSQL-реализаций.
   - Для всех сущностей описаны `create`, `getById`, `list`, `delete`, а также `update` (для счетов, категорий, операций и бюджетов) и `getByEmail` (для пользователей).
3. **PostgreSQL-реализации (`src/repository/postgres/`)**:
   - `db.js` — `mapPgError` (преобразование `SQLSTATE` `23505`, `23503`, `23514`, `22P02` в доменные ошибки), `normalizePagination` (`limit <= 100`, `offset >= 0`) и `withTx` (управление транзакцией `BEGIN` / `COMMIT` / `ROLLBACK`).
   - Реализации для всех пяти таблиц: только параметризованные запросы (`$1, $2, ...`), явные списки столбцов вместо `SELECT *`, детерминированная сортировка в `list`, белый список полей сортировки в `PostgresTransactionRepository`, проверка `rowCount === 0` в `update` и `delete`.
4. **Дополнительное задание — транзакционная бизнес-операция (`src/service/budget_service.js`)**:
   - `BudgetService.createBudgetWithoutOverlap(budget)` в одной транзакции блокирует строку пользователя (`SELECT ... FOR UPDATE`), проверяет отсутствие пересекающихся бюджетов для той же категории/общего бюджета и вставляет запись либо выбрасывает `ErrConflict` с откатом транзакции.
5. **Интеграционные и модульные тесты (`tests/`)**:
   - `tests/unit.test.js` — проверка конфигурации, `/health`, маскирования `passwordHash`, `mapPgError`, `normalizePagination` и `BudgetService` с fake-репозиториями в памяти.
   - `tests/repository.integration.test.js` — 8 интеграционных сценариев на реальной тестовой БД PostgreSQL (`finance_tracker_test`), включая защиту от SQL-инъекций, ограничения `CHECK`/`UNIQUE`/`RESTRICT`, постраничную выборку и конкурентную проверку `SELECT ... FOR UPDATE`.

## Таблица соответствия ошибок

| Ситуация | Признак в PostgreSQL / `pg` | Доменная ошибка | Будущий HTTP-статус |
|---|---|---|---|
| Запись не найдена | `rows.length === 0` или `rowCount === 0` | `ErrNotFound` | `404 Not Found` |
| Дубликат уникального поля (`email`, `(user_id, name)`) | `SQLSTATE 23505` (`unique_violation`) | `ErrAlreadyExists` | `409 Conflict` |
| Нарушение внешнего ключа (`ON DELETE RESTRICT` на категорию с операциями) или пересечение периодов бюджета | `SQLSTATE 23503` (`foreign_key_violation`) или проверка в транзакции | `ErrConflict` | `409 Conflict` |
| Нарушение `CHECK` (`amount <= 0`, `currency`, `period_end < period_start`) или некорректный ID (`'abc'` для `BIGINT`) | `SQLSTATE 23514`, `22P02`, `22003`, `23502` | `ErrInvalidInput` | `400 Bad Request` |
| Прочие ошибки БД (сеть, таймаут) | Любой другой код / ошибка | Обычная `Error` с `{ cause }` | `500 Internal Server Error` |

## Запуск и проверка

Из папки `Л:р № 6`:

```bash
./scripts/verify_lab6.sh
```

Скрипт:
1. Выполнит статическую проверку синтаксиса (`npm run check`) и проверит отсутствие `SELECT *` в `src/`.
2. Запустит модульные тесты (`npm test`).
3. Поднимет `db`, `migrate`, `app` через `docker compose up --build -d` и проверит `/health`.
4. Создаст изолированную тестовую БД `finance_tracker_test` и применит к ней миграции из `migrations/`.
5. Запустит интеграционные тесты (`npm run test:integration`) против `finance_tracker_test`.
6. Сохранит полный протокол в `output/lab6-verification.log`.

Также можно запустить двойным щелчком `запустить лб 6.command` в Finder.

## Структура файлов

- `src/domain/` — доменные модели (`user.js`, `account.js`, `category.js`, `transaction.js`, `budget.js`) и ошибки (`errors.js`).
- `src/repository/interfaces.js` — абстрактные интерфейсы репозиториев.
- `src/repository/postgres/` — `db.js`, `user_repo.js`, `account_repo.js`, `category_repo.js`, `transaction_repo.js`, `budget_repo.js`.
- `src/service/budget_service.js` — транзакционный сервис создания бюджета без пересечения периодов.
- `src/server.js`, `src/app.js`, `src/database.js`, `src/config.js` — инициализация пула, репозиториев, сервисов и HTTP `/health`.
- `tests/unit.test.js`, `tests/repository.integration.test.js` — модульные и интеграционные тесты.
- `CONTROL_QUESTIONS.md` — ответы на 7 контрольных вопросов.
- `output/pdf/lab6_report_and_questions.pdf` — памятка, краткий отчёт, инструкция запуска и ответы на контрольные вопросы (в формате ЛР №5).
