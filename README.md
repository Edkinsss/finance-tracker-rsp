# Лабораторная работа №8

**Тема:** Валидация входных данных и централизованная обработка ошибок  
**Проект:** Личный финансовый трекер (`Node.js` + `zod` + `PostgreSQL 16`)

Папка самодостаточна: построена поверх доменного и репозиторного слоя из ЛР №6 (папки `лб 5/` и `Л:р № 6/` не изменялись).

## ЛР 8: Валидация, формат ошибок и тесты

1. **Декларативные DTO-схемы (`src/http/validation.js`, библиотека `zod`)**:
   - Для всех запросов `POST` и `PUT` описаны строгие DTO (`.strict()` запрещает неизвестные поля — защита от массового присваивания, например `"role":"admin"`).
   - Проверка связи двух полей в `CreateBudgetDto` / `ReplaceBudgetDto`: `periodEnd` не может быть раньше `periodStart`.
   - Проверка query-параметров (`limit` от `1` до `100`, `offset >= 0`) и path-параметра `id` (положительное целое).
   - Различение отсутствующего поля (`is required`) и явного `0` (например, `PUT /api/v1/accounts/:id` с `initialBalance: 0`).
2. **Бизнес-правила в сервисах (`src/service/`)**:
   - Проверка, что `occurredAt` не в будущем, категория не архивирована и её тип (`INCOME`/`EXPENSE`) совпадает с типом операции (`ErrInvalidInput` -> `400 INVALID_INPUT`).
3. **Централизованный обработчик ошибок и `X-Request-ID` (`src/http/error_handler.js`, `src/http/request_id.js`)**:
   - Middleware `assignRequestId` присваивает каждому запросу UUID, возвращает его в заголовке `X-Request-ID` и передаёт в структурированный журнал.
   - Единый формат ответа об ошибке:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "request validation failed",
    "details": [{ "field": "initialBalance", "issue": "must be greater than or equal to 0.00" }],
    "requestId": "946e6624-40bc-4e56-abe0-5ddc60f16423",
    "timestamp": "2026-12-03T09:00:00.000Z"
  }
}
```

   - При `500 INTERNAL_ERROR` клиент получает только `"internal server error"` и `requestId`, а исходная ошибка и стек записываются в лог сервера.
4. **OpenAPI (`openapi.yaml`)**: добавлены схемы `Error`, `ErrorBody`, `FieldIssue`, заголовок `X-Request-ID` и ответы `400`, `404`, `409`, `500`.

## Команды запуска и тестов

Быстрые HTTP-тесты (без БД, с заглушками сервисов):

```bash
npm run check
npm test
```

Полная проверка с Docker Compose и приёмочными сценариями **П1–П9** (включая остановку БД для проверки `500` и поиск `requestId` в логах):

```bash
./scripts/verify_lab8.sh
```

Либо двойной щелчок по `запустить лб 8.command` в Finder.

> Если до этого была запущена ЛР №5 или ЛР №6, остановите её без `-v` (`docker compose down` в её папке), чтобы освободить порты `8080` и `55432`.

## Документы

- `CONTROL_QUESTIONS.md` — короткие ответы на 8 контрольных вопросов.
- `lab8_report_and_questions.pdf` (и копия `output/pdf/lab8_report_and_questions.pdf`) — памятка для защиты в формате ЛР №5 и №6.
- `output/lab8-verification.log` — полный протокол проверки П1–П9.
