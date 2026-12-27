import { authenticate, requireRole } from './auth_middleware.js';
import { HttpError } from './errors.js';
import { sendJson } from './error_handler.js';
import {
  CreateAccountDto,
  CreateBudgetDto,
  CreateCategoryDto,
  CreateSystemCategoryDto,
  CreateTransactionDto,
  CreateUserDto,
  LoginDto,
  RegisterDto,
  ReplaceAccountDto,
  ReplaceBudgetDto,
  ReplaceCategoryDto,
  ReplaceTransactionDto,
  parseJsonBody,
  validateDto,
  validateIdParam,
  validatePaginationQuery,
} from './validation.js';

const TRANSACTION_SORT_FIELDS = ['occurred_at', 'created_at', 'amount'];

/**
 * Маршрутизатор HTTP-обработчиков с JWT-аутентификацией и RBAC.
 * Публичные маршруты: /health, /api/v1/health, /api/v1/auth/register, /api/v1/auth/login.
 */
export function createRouter({ pool, services, jwtProvider }) {
  function requireMethod(request, response, allowed) {
    if (!allowed.includes(request.method)) {
      response.setHeader('Allow', allowed.join(', '));
      throw new HttpError(405, 'METHOD_NOT_ALLOWED', `use ${allowed.join(' or ')}`);
    }
  }

  return async function routeRequest(request, response, url, ctx) {
    const path = url.pathname;

    // === Диагностический Health Check (проверка SELECT 1 к PostgreSQL) ===
    if (path === '/health' || path === '/api/v1/health') {
      requireMethod(request, response, ['GET', 'HEAD']);
      const timestamp = new Date().toISOString();
      try {
        await pool.query({ text: 'SELECT 1', query_timeout: 2000 });
        sendJson(
          response,
          200,
          { status: 'UP', db: 'UP', service: 'finance-tracker-api', timestamp },
          request.method,
        );
        return 200;
      } catch {
        sendJson(
          response,
          503,
          { status: 'DOWN', db: 'DOWN', timestamp },
          request.method,
        );
        return 503;
      }
    }

    // === Публичная аутентификация ===
    if (path === '/api/v1/auth/register') {
      requireMethod(request, response, ['POST']);
      const dto = validateDto(RegisterDto, await parseJsonBody(request));
      const user = await services.auth.register(dto);
      sendJson(response, 201, user);
      return 201;
    }

    if (path === '/api/v1/auth/login') {
      requireMethod(request, response, ['POST']);
      const dto = validateDto(LoginDto, await parseJsonBody(request));
      const authResult = await services.auth.login(dto);
      sendJson(response, 200, authResult);
      return 200;
    }

    // === Все остальные маршруты требуют валидного Bearer JWT ===
    const actor = authenticate(request, jwtProvider);
    ctx.actor = actor;

    // === Администрирование системных категорий (только ADMIN) ===
    if (path === '/api/v1/admin/categories') {
      requireMethod(request, response, ['POST']);
      requireRole(actor, 'ADMIN');
      const dto = validateDto(CreateSystemCategoryDto, await parseJsonBody(request));
      const created = await services.categories.createSystem(dto);
      sendJson(response, 201, created);
      return 201;
    }

    // === /api/v1/users ===
    if (path === '/api/v1/users') {
      requireMethod(request, response, ['GET', 'POST']);
      requireRole(actor, 'ADMIN');
      if (request.method === 'GET') {
        const query = validatePaginationQuery(url.searchParams);
        const items = await services.users.list(query);
        sendJson(response, 200, items);
        return 200;
      }
      const dto = validateDto(CreateUserDto, await parseJsonBody(request));
      const created = await services.users.create(dto);
      sendJson(response, 201, created);
      return 201;
    }

    const userMatch = path.match(/^\/api\/v1\/users\/([^/]+)$/);
    if (userMatch) {
      requireMethod(request, response, ['GET', 'DELETE']);
      const id = validateIdParam(decodeURIComponent(userMatch[1]), 'id');
      if (request.method === 'GET') {
        const user = await services.users.getById(id, actor);
        sendJson(response, 200, user);
        return 200;
      }
      requireRole(actor, 'ADMIN');
      await services.users.delete(id);
      sendJson(response, 204, null);
      return 204;
    }

    // === /api/v1/accounts ===
    if (path === '/api/v1/accounts') {
      requireMethod(request, response, ['GET', 'POST']);
      if (request.method === 'GET') {
        const query = validatePaginationQuery(url.searchParams);
        const items = await services.accounts.list(query, actor);
        sendJson(response, 200, items);
        return 200;
      }
      const dto = validateDto(CreateAccountDto, await parseJsonBody(request));
      const created = await services.accounts.create(dto, actor);
      sendJson(response, 201, created);
      return 201;
    }

    const accountMatch = path.match(/^\/api\/v1\/accounts\/([^/]+)$/);
    if (accountMatch) {
      requireMethod(request, response, ['GET', 'PUT', 'DELETE']);
      const id = validateIdParam(decodeURIComponent(accountMatch[1]), 'id');
      if (request.method === 'GET') {
        const account = await services.accounts.getById(id, actor);
        sendJson(response, 200, account);
        return 200;
      }
      if (request.method === 'PUT') {
        const dto = validateDto(ReplaceAccountDto, await parseJsonBody(request));
        const updated = await services.accounts.replace(id, dto, actor);
        sendJson(response, 200, updated);
        return 200;
      }
      await services.accounts.delete(id, actor);
      sendJson(response, 204, null);
      return 204;
    }

    // === /api/v1/categories ===
    if (path === '/api/v1/categories') {
      requireMethod(request, response, ['GET', 'POST']);
      if (request.method === 'GET') {
        const query = validatePaginationQuery(url.searchParams);
        const items = await services.categories.list(query, actor);
        sendJson(response, 200, items);
        return 200;
      }
      const dto = validateDto(CreateCategoryDto, await parseJsonBody(request));
      const created = await services.categories.create(dto, actor);
      sendJson(response, 201, created);
      return 201;
    }

    const categoryMatch = path.match(/^\/api\/v1\/categories\/([^/]+)$/);
    if (categoryMatch) {
      requireMethod(request, response, ['GET', 'PUT', 'DELETE']);
      const id = validateIdParam(decodeURIComponent(categoryMatch[1]), 'id');
      if (request.method === 'GET') {
        const category = await services.categories.getById(id, actor);
        sendJson(response, 200, category);
        return 200;
      }
      if (request.method === 'PUT') {
        const dto = validateDto(ReplaceCategoryDto, await parseJsonBody(request));
        const updated = await services.categories.replace(id, dto, actor);
        sendJson(response, 200, updated);
        return 200;
      }
      await services.categories.delete(id, actor);
      sendJson(response, 204, null);
      return 204;
    }

    // === /api/v1/transactions ===
    if (path === '/api/v1/transactions') {
      requireMethod(request, response, ['GET', 'POST']);
      if (request.method === 'GET') {
        const query = validatePaginationQuery(url.searchParams, {
          allowedSortBy: TRANSACTION_SORT_FIELDS,
        });
        const items = await services.transactions.list(query, actor);
        sendJson(response, 200, items);
        return 200;
      }
      const dto = validateDto(CreateTransactionDto, await parseJsonBody(request));
      const created = await services.transactions.create(dto, actor);
      sendJson(response, 201, created);
      return 201;
    }

    const txMatch = path.match(/^\/api\/v1\/transactions\/([^/]+)$/);
    if (txMatch) {
      requireMethod(request, response, ['GET', 'PUT', 'DELETE']);
      const id = validateIdParam(decodeURIComponent(txMatch[1]), 'id');
      if (request.method === 'GET') {
        const tx = await services.transactions.getById(id, actor);
        sendJson(response, 200, tx);
        return 200;
      }
      if (request.method === 'PUT') {
        const dto = validateDto(ReplaceTransactionDto, await parseJsonBody(request));
        const updated = await services.transactions.replace(id, dto, actor);
        sendJson(response, 200, updated);
        return 200;
      }
      await services.transactions.delete(id, actor);
      sendJson(response, 204, null);
      return 204;
    }

    // === /api/v1/budgets ===
    if (path === '/api/v1/budgets') {
      requireMethod(request, response, ['GET', 'POST']);
      if (request.method === 'GET') {
        const query = validatePaginationQuery(url.searchParams);
        const items = await services.budgets.list(query, actor);
        sendJson(response, 200, items);
        return 200;
      }
      const dto = validateDto(CreateBudgetDto, await parseJsonBody(request));
      const created = await services.budgets.create(dto, actor);
      sendJson(response, 201, created);
      return 201;
    }

    const budgetMatch = path.match(/^\/api\/v1\/budgets\/([^/]+)$/);
    if (budgetMatch) {
      requireMethod(request, response, ['GET', 'PUT', 'DELETE']);
      const id = validateIdParam(decodeURIComponent(budgetMatch[1]), 'id');
      if (request.method === 'GET') {
        const budget = await services.budgets.getById(id, actor);
        sendJson(response, 200, budget);
        return 200;
      }
      if (request.method === 'PUT') {
        const dto = validateDto(ReplaceBudgetDto, await parseJsonBody(request));
        const updated = await services.budgets.replace(id, dto, actor);
        sendJson(response, 200, updated);
        return 200;
      }
      await services.budgets.delete(id, actor);
      sendJson(response, 204, null);
      return 204;
    }

    throw new HttpError(404, 'NOT_FOUND', 'resource not found');
  };
}
