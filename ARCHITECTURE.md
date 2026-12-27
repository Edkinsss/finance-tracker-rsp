# Архитектура личного финансового трекера

## 1. Назначение системы

Личный финансовый трекер позволяет пользователю учитывать доходы и расходы,
хранить несколько счетов, назначать операциям категории, контролировать бюджеты
и анализировать движение денежных средств за выбранный период.

Система хранит операции, но не требует сохранять рассчитанный текущий баланс:
баланс счёта можно получить как начальный баланс плюс доходы минус расходы.
Это уменьшает риск рассинхронизации данных.

## 2. Роли и Use Cases

### Пользователь

- зарегистрироваться и войти в систему;
- создать, изменить и закрыть счёт;
- добавить доход или расход;
- выбрать категорию операции;
- исправить или удалить свою операцию;
- просмотреть баланс и список операций;
- отфильтровать операции по датам, счёту и категории;
- установить бюджет на период;
- посмотреть статистику доходов и расходов.

### Администратор

- просматривать и блокировать учётные записи пользователей;
- управлять системными категориями доходов и расходов;
- просматривать техническую статистику приложения.

## 3. Основные бизнес-правила

1. Сумма операции должна быть положительной.
2. Операция принадлежит ровно одному счёту и одному пользователю.
3. Пользователь может работать только со своими счетами, операциями и бюджетами.
4. Тип категории должен соответствовать типу операции: категория доходов
   используется для дохода, категория расходов — для расхода.
5. Дата окончания бюджета не может быть раньше даты начала.
6. Пара `user_id + name` для пользовательских счетов должна быть уникальной.

## 4. Логическая модель базы данных

### User

| Поле | Тип | Назначение |
|---|---|---|
| `user_id` | BIGINT UNSIGNED | Первичный ключ, AUTO_INCREMENT |
| `email` | VARCHAR(255) | Уникальный логин пользователя |
| `password_hash` | VARCHAR(255) | Хэш пароля |
| `display_name` | VARCHAR(100) | Отображаемое имя |
| `role` | VARCHAR(20) | `USER` или `ADMIN` |
| `created_at` | DATETIME | Дата регистрации |

### Account

| Поле | Тип | Назначение |
|---|---|---|
| `account_id` | BIGINT UNSIGNED | Первичный ключ, AUTO_INCREMENT |
| `user_id` | BIGINT UNSIGNED | Внешний ключ на `User` |
| `name` | VARCHAR(100) | Название счёта |
| `currency` | CHAR(3) | Валюта, например RUB |
| `initial_balance` | DECIMAL(14,2) | Начальный баланс |
| `created_at` | DATETIME | Дата создания |

### Category

| Поле | Тип | Назначение |
|---|---|---|
| `category_id` | BIGINT UNSIGNED | Первичный ключ, AUTO_INCREMENT |
| `user_id` | BIGINT UNSIGNED, NULL | Владелец; NULL для системной категории |
| `name` | VARCHAR(100) | Название категории |
| `type` | VARCHAR(10) | `INCOME` или `EXPENSE` |
| `is_archived` | BOOLEAN | Признак архивирования |

### Transaction

| Поле | Тип | Назначение |
|---|---|---|
| `transaction_id` | BIGINT UNSIGNED | Первичный ключ, AUTO_INCREMENT |
| `account_id` | BIGINT UNSIGNED | Внешний ключ на `Account` |
| `category_id` | BIGINT UNSIGNED | Внешний ключ на `Category` |
| `amount` | DECIMAL(14,2) | Положительная сумма операции |
| `type` | VARCHAR(10) | `INCOME` или `EXPENSE` |
| `occurred_at` | DATETIME | Дата совершения операции |
| `description` | VARCHAR(500), NULL | Комментарий пользователя |
| `created_at` | DATETIME | Дата добавления записи |

### Budget

| Поле | Тип | Назначение |
|---|---|---|
| `budget_id` | BIGINT UNSIGNED | Первичный ключ, AUTO_INCREMENT |
| `user_id` | BIGINT UNSIGNED | Внешний ключ на `User` |
| `category_id` | BIGINT UNSIGNED, NULL | Категория бюджета; NULL для общего бюджета |
| `limit_amount` | DECIMAL(14,2) | Лимит бюджета |
| `period_start` | DATE | Начало периода |
| `period_end` | DATE | Конец периода |

Все таблицы имеют атомарные поля, а сведения о пользователях, счетах,
категориях и бюджетах не дублируются в таблице операций. Это соответствует
требованиям 3NF для данной модели.

## 5. Связи между таблицами

- `User 1:N Account` — у пользователя может быть несколько счетов;
- `User 1:N Transaction` реализуется через принадлежность операции счёту;
- `User 1:N Budget` — пользователь может создать несколько бюджетов;
- `Category 1:N Transaction` — одна категория используется во многих операциях;
- `Account 1:N Transaction` — один счёт содержит много операций;
- `Category 1:N Budget` — категория может иметь бюджеты за разные периоды.

## 6. Архитектура контейнеров

Исходник диаграммы находится в [diagrams/c4-container.mmd](diagrams/c4-container.mmd),
готовый SVG — в [diagrams/c4-container.svg](diagrams/c4-container.svg).

- **Web Client** — интерфейс пользователя;
- **Backend API** — аутентификация, бизнес-правила, операции, бюджеты и отчёты;
- **MySQL** — постоянное хранение данных;
- **Redis** — необязательный кэш часто запрашиваемой статистики.

## 7. Диаграмма базы данных

Исходник ER-диаграммы находится в [diagrams/er-diagram.mmd](diagrams/er-diagram.mmd),
готовый SVG — в [diagrams/er-diagram.svg](diagrams/er-diagram.svg).

Готовая SQL-схема MySQL находится в
[database/schema.sql](database/schema.sql). Она содержит таблицы, внешние ключи,
ограничения `CHECK`, уникальные ограничения и индексы.

Модель MySQL Workbench с EER-диаграммой сохранена в
[finance_tracker_lab.mwb](finance_tracker_lab.mwb). Её можно открыть двойным
щелчком в MySQL Workbench.

Связи «один ко многим» реализованы внешними ключами:

- `accounts.user_id → users.user_id`;
- `categories.user_id → users.user_id`;
- `financial_transactions.account_id → accounts.account_id`;
- `financial_transactions.category_id → categories.category_id`;
- `budgets.user_id → users.user_id`;
- `budgets.category_id → categories.category_id`.


## 8. REST API (лабораторная работа №2)

Спецификация API находится в [openapi.yaml](openapi.yaml) и соответствует OpenAPI 3.0.3.
Базовый адрес локального сервера: `http://127.0.0.1:8080/api/v1`.
Защищённые методы используют заголовок `Authorization: Bearer <JWT>`.

| Метод | URI | Назначение | Доступ | Успешный код |
|---|---|---|---|---|
| GET | `/health` | Работоспособность HTTP-сервера (ЛР4) | Все | 200 OK |
| POST | `/auth/register` | Регистрация пользователя | Все | 201 Created |
| POST | `/auth/login` | Вход и получение JWT | Все | 200 OK |
| GET | `/accounts` | Список счетов пользователя | Авторизован | 200 OK |
| POST | `/accounts` | Создание счёта | Авторизован | 201 Created |
| GET | `/accounts/{accountId}` | Получение счёта | Авторизован | 200 OK |
| PUT | `/accounts/{accountId}` | Полная замена счёта | Авторизован | 200 OK |
| PATCH | `/accounts/{accountId}` | Частичное изменение счёта | Авторизован | 200 OK |
| DELETE | `/accounts/{accountId}` | Удаление счёта | Авторизован | 204 No Content |
| GET | `/categories` | Список категорий | Авторизован | 200 OK |
| POST | `/categories` | Создание категории | Авторизован | 201 Created |
| PATCH | `/categories/{categoryId}` | Изменение или архивирование категории | Авторизован | 200 OK |
| DELETE | `/categories/{categoryId}` | Удаление категории | Авторизован | 204 No Content |
| GET | `/transactions` | Список операций с фильтрами | Авторизован | 200 OK |
| POST | `/transactions` | Добавление дохода или расхода | Авторизован | 201 Created |
| GET | `/transactions/{transactionId}` | Получение операции | Авторизован | 200 OK |
| PATCH | `/transactions/{transactionId}` | Изменение операции | Авторизован | 200 OK |
| DELETE | `/transactions/{transactionId}` | Удаление операции | Авторизован | 204 No Content |
| GET | `/budgets` | Список бюджетов | Авторизован | 200 OK |
| POST | `/budgets` | Создание бюджета | Авторизован | 201 Created |
| GET | `/reports/summary` | Сводка доходов и расходов | Авторизован | 200 OK |

Для входящих данных определены схемы `RegisterRequest`, `LoginRequest`,
`CreateAccountRequest`, `CreateCategoryRequest`, `CreateTransactionRequest`,
`UpdateTransactionRequest` и `CreateBudgetRequest`. Для ответов используются
`UserResponse`, `AccountResponse`, `CategoryResponse`, `TransactionResponse`,
`BudgetResponse`, `SummaryReportResponse` и единая `ErrorResponse`.

Файл с краткими ответами на контрольные вопросы: [LAB2_CONTROL_QUESTIONS.md](LAB2_CONTROL_QUESTIONS.md).

## 9. Контейнеризация (лабораторная работа №4)

Реализованный каркас на Node.js использует встроенный `node:http`.
`GET /api/v1/health` и его короткий псевдоним `GET /health` возвращают HTTP 200
и JSON со статусом, именем сервиса, версией, окружением, временем и uptime.
Остальные методы в OpenAPI являются проектом будущего API.
Проверка здоровья подтверждает работу HTTP-процесса; MySQL на этом этапе
не подключена. Схема БД первой лабораторной не изменялась.

`Dockerfile` состоит из этапов установки зависимостей и исполнения.
В финальном образе `node:24-alpine` приложение запускается пользователем `node`.
Порт по умолчанию 8080, bind-адрес `0.0.0.0`.
`HTTP_PORT`, `NODE_ENV`, `APP_NAME` управляются окружением контейнера.
`HEALTHCHECK` опрашивает `/api/v1/health`, stdout/stderr доступны через Docker logs.
`SIGTERM` завершает HTTP-сервер штатно.

На macOS Docker Engine работает в Linux-машине Colima. Docker-контейнер
использует ядро этой Linux-машины, а не ядро macOS.
Сборка, запуск, демонстрация и остановка описаны в [README.md](README.md).
