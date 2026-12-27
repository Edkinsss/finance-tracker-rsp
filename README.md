# Лабораторная работа №9

**Тема:** Аутентификация и авторизация пользователей (JWT и ролевая модель доступа)  
**Проект:** Личный финансовый трекер (`Node.js` + `bcryptjs` + `jsonwebtoken` + `PostgreSQL 16`)

Папка самодостаточна: построена поверх ЛР №8 (папки `лб 5/`, `Л:р № 6/` и `Л:р № 8/` не изменялись).

## ЛР 9: аутентификация и авторизация JWT

1. **Конфигурация (`src/config.js`, `.env.example`, `docker-compose.yml`)**:
   - `JWT_SECRET` (секрет подписи токена) и `JWT_TTL` (время жизни в секундах, по умолчанию `3600`) загружаются из переменных окружения; секрет не хранится в исходном коде.
2. **Регистрация и вход (`src/service/auth_service.js`, `src/auth/jwt_provider.js`)**:
   - `POST /api/v1/auth/register` — хэширует пароль через `bcryptjs` (соль генерируется автоматически), проверяет уникальность `email` (`409 CONFLICT`), присваивает роль `USER` и возвращает пользователя (`201`) без `password` и `passwordHash`.
   - `POST /api/v1/auth/login` — проверяет пару `email + password`, при ошибке возвращает единое `401 UNAUTHORIZED` (`invalid email or password`), при успехе выдаёт подписанный HS256 JWT с `sub` (`userId`) и `role`.
3. **Защита маршрутов, RBAC и Ownership**:
   - Публичны **только** `/health`, `/api/v1/health`, `/api/v1/auth/register`, `/api/v1/auth/login`.
   - **RBAC (роли):** `POST /api/v1/admin/categories`, `GET /api/v1/users`, `DELETE /api/v1/users/:id` доступны только роли `ADMIN` (роль `USER` получает `403 FORBIDDEN`).
   - **Ownership (владение):** в `accounts`, `categories`, `transactions`, `budgets` обычный пользователь (`USER`) видит и изменяет только свои ресурсы (попытка обратиться к чужому счёту/операции/бюджету даёт `403 FORBIDDEN`; для `ADMIN` доступ разрешён).

| Роут | Доступ | Роль / Проверка |
|---|---|---|
| `GET /api/v1/health` | Публичный | — |
| `POST /api/v1/auth/register`, `POST /api/v1/auth/login` | Публичный | — |
| `POST /api/v1/admin/categories`, `GET/DELETE /api/v1/users` | JWT | Только `ADMIN` (`403` для `USER`) |
| `/api/v1/accounts`, `/categories`, `/transactions`, `/budgets` | JWT | `USER` только своё (Ownership), `ADMIN` — всё |

### Пример авторизованного запроса

```bash
TOKEN=$(curl -s -X POST http://127.0.0.1:8080/api/v1/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"user@example.com","password":"StrongPassword123"}' | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>console.log(JSON.parse(d).accessToken))")

curl -i http://127.0.0.1:8080/api/v1/accounts -H "Authorization: Bearer $TOKEN"
```

## Запуск и тесты

```bash
npm test                     # тесты безопасности и валидации (без БД)
./scripts/verify_lab9.sh     # сборка Docker Compose и все проверки П1–П9
```

Или двойным щелчком по `запустить лб 9.command` в Finder.

## Документы

- `lab9_report_and_questions.pdf` (и `output/pdf/lab9_report_and_questions.pdf`) — памятка для защиты с ответами на контрольные вопросы через простые примеры.
- `CONTROL_QUESTIONS.md` — ответы на контрольные вопросы.
- `output/lab9-verification.log` — протокол проверок П1–П9.
