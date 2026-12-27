import { createServer } from 'node:http';
import { ErrAlreadyExists, ErrConflict, ErrInvalidInput, ErrNotFound, isDomainError } from './domain/errors.js';

function sendJson(response, status, payload) {
  if (status === 204) {
    response.writeHead(204);
    response.end();
    return;
  }
  const json = JSON.stringify(payload);
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(json),
  });
  response.end(json);
}

async function readJson(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString('utf-8') || '{}');
}

function handleDomainError(response, error) {
  if (isDomainError(error, ErrNotFound)) return sendJson(response, 404, { error: error.message });
  if (isDomainError(error, ErrInvalidInput)) return sendJson(response, 400, { error: error.message });
  if (isDomainError(error, ErrConflict) || isDomainError(error, ErrAlreadyExists)) {
    return sendJson(response, 409, { error: error.message });
  }
  return sendJson(response, 500, { error: 'internal server error' });
}

export function createApp(config, pool, deps = {}) {
  const { services } = deps;

  return createServer(async (request, response) => {
    const url = new URL(request.url, 'http://localhost');
    const path = url.pathname;
    const limit = Number(url.searchParams.get('limit') ?? 20);
    const offset = Number(url.searchParams.get('offset') ?? 0);

    try {
      if (path === '/health' || path === '/api/v1/health') {
        await pool.query('SELECT 1');
        return sendJson(response, 200, { status: 'ok', db: 'up', service: 'finance-tracker-api' });
      }

      if (path === '/api/v1/users' && request.method === 'GET') {
        return sendJson(response, 200, await services.users.list({ limit, offset }));
      }
      if (path === '/api/v1/users' && request.method === 'POST') {
        return sendJson(response, 201, await services.users.create(await readJson(request)));
      }
      const userMatch = path.match(/^\/api\/v1\/users\/(\d+)$/);
      if (userMatch && request.method === 'GET') {
        return sendJson(response, 200, await services.users.getById(userMatch[1]));
      }
      if (userMatch && request.method === 'DELETE') {
        await services.users.delete(userMatch[1]);
        return sendJson(response, 204, null);
      }

      if (path === '/api/v1/accounts' && request.method === 'GET') {
        return sendJson(response, 200, await services.accounts.list({ limit, offset }));
      }
      if (path === '/api/v1/accounts' && request.method === 'POST') {
        return sendJson(response, 201, await services.accounts.create(await readJson(request)));
      }
      const accMatch = path.match(/^\/api\/v1\/accounts\/(\d+)$/);
      if (accMatch && request.method === 'GET') {
        return sendJson(response, 200, await services.accounts.getById(accMatch[1]));
      }
      if (accMatch && request.method === 'PUT') {
        return sendJson(response, 200, await services.accounts.replace(accMatch[1], await readJson(request)));
      }
      if (accMatch && request.method === 'DELETE') {
        await services.accounts.delete(accMatch[1]);
        return sendJson(response, 204, null);
      }

      if (path === '/api/v1/categories' && request.method === 'GET') {
        return sendJson(response, 200, await services.categories.list({ limit, offset }));
      }
      if (path === '/api/v1/categories' && request.method === 'POST') {
        return sendJson(response, 201, await services.categories.create(await readJson(request)));
      }
      const catMatch = path.match(/^\/api\/v1\/categories\/(\d+)$/);
      if (catMatch && request.method === 'GET') {
        return sendJson(response, 200, await services.categories.getById(catMatch[1]));
      }
      if (catMatch && request.method === 'PUT') {
        return sendJson(response, 200, await services.categories.replace(catMatch[1], await readJson(request)));
      }
      if (catMatch && request.method === 'DELETE') {
        await services.categories.delete(catMatch[1]);
        return sendJson(response, 204, null);
      }

      if (path === '/api/v1/transactions' && request.method === 'GET') {
        return sendJson(response, 200, await services.transactions.list({ limit, offset }));
      }
      if (path === '/api/v1/transactions' && request.method === 'POST') {
        return sendJson(response, 201, await services.transactions.create(await readJson(request)));
      }
      const txMatch = path.match(/^\/api\/v1\/transactions\/(\d+)$/);
      if (txMatch && request.method === 'GET') {
        return sendJson(response, 200, await services.transactions.getById(txMatch[1]));
      }
      if (txMatch && request.method === 'PUT') {
        return sendJson(response, 200, await services.transactions.replace(txMatch[1], await readJson(request)));
      }
      if (txMatch && request.method === 'DELETE') {
        await services.transactions.delete(txMatch[1]);
        return sendJson(response, 204, null);
      }

      if (path === '/api/v1/budgets' && request.method === 'GET') {
        return sendJson(response, 200, await services.budgets.list({ limit, offset }));
      }
      if (path === '/api/v1/budgets' && request.method === 'POST') {
        return sendJson(response, 201, await services.budgets.create(await readJson(request)));
      }
      const budgetMatch = path.match(/^\/api\/v1\/budgets\/(\d+)$/);
      if (budgetMatch && request.method === 'GET') {
        return sendJson(response, 200, await services.budgets.getById(budgetMatch[1]));
      }
      if (budgetMatch && request.method === 'PUT') {
        return sendJson(response, 200, await services.budgets.replace(budgetMatch[1], await readJson(request)));
      }
      if (budgetMatch && request.method === 'DELETE') {
        await services.budgets.delete(budgetMatch[1]);
        return sendJson(response, 204, null);
      }

      return sendJson(response, 404, { error: 'not found' });
    } catch (error) {
      return handleDomainError(response, error);
    }
  });
}
