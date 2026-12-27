import { z } from 'zod';
import { HttpError, MalformedJsonError, ValidationError } from './errors.js';

const MAX_BODY_BYTES = 1024 * 1024;
const MAX_MONEY = 999999999999.99;

function hasAtMostTwoDecimals(value) {
  return Math.abs(value * 100 - Math.round(value * 100)) < 1e-8;
}

function isValidIsoCalendarDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

const positiveIdField = z
  .number()
  .int('must be an integer')
  .min(1, 'must be greater than or equal to 1')
  .max(Number.MAX_SAFE_INTEGER, 'id is too large')
  .transform(String);

const nonNegativeMoneyField = z
  .number()
  .finite('must be a finite number')
  .min(0, 'must be greater than or equal to 0.00')
  .max(MAX_MONEY, 'exceeds maximum allowed amount')
  .refine(hasAtMostTwoDecimals, 'must have at most 2 decimal places');

const positiveMoneyField = z
  .number()
  .finite('must be a finite number')
  .gt(0, 'must be greater than 0.00')
  .max(MAX_MONEY, 'exceeds maximum allowed amount')
  .refine(hasAtMostTwoDecimals, 'must have at most 2 decimal places');

const isoDateField = z
  .string()
  .refine(isValidIsoCalendarDate, 'must be a valid date in YYYY-MM-DD format');

const isoDateTimeField = z
  .string()
  .datetime({ offset: true, message: 'must be a valid ISO-8601 date-time with timezone' });

const trimmedNameField = z
  .string()
  .trim()
  .min(2, 'length must be between 2 and 100')
  .max(100, 'length must be between 2 and 100');

const currencyField = z
  .string()
  .regex(/^[A-Z]{3}$/, 'must be 3 uppercase Latin letters (e.g. RUB, USD)');

const txTypeField = z.enum(['INCOME', 'EXPENSE'], {
  errorMap: () => ({ message: 'must be INCOME or EXPENSE' }),
});

// === Декларативные DTO-схемы (.strict() запрещает неизвестные поля — защита от mass assignment) ===

export const RegisterDto = z
  .object({
    email: z.string().trim().email('must be a valid email').max(255, 'must be at most 255 characters'),
    password: z.string().min(8, 'must be at least 8 characters').max(72, 'must be at most 72 characters'),
    displayName: trimmedNameField.optional(),
  })
  .strict();

export const LoginDto = z
  .object({
    email: z.string().trim().email('must be a valid email').max(255, 'must be at most 255 characters'),
    password: z.string().min(1, 'is required').max(72, 'must be at most 72 characters'),
  })
  .strict();

export const CreateUserDto = z
  .object({
    email: z.string().trim().email('must be a valid email').max(255, 'must be at most 255 characters'),
    password: z.string().min(8, 'must be at least 8 characters').max(72, 'must be at most 72 characters'),
    displayName: trimmedNameField,
  })
  .strict();

export const CreateAccountDto = z
  .object({
    userId: positiveIdField.optional(),
    name: trimmedNameField,
    currency: currencyField,
    initialBalance: nonNegativeMoneyField.optional().default(0),
  })
  .strict();

export const ReplaceAccountDto = z
  .object({
    name: trimmedNameField,
    currency: currencyField,
    initialBalance: nonNegativeMoneyField,
  })
  .strict();

export const CreateCategoryDto = z
  .object({
    userId: positiveIdField.nullable().optional(),
    name: trimmedNameField,
    type: txTypeField,
  })
  .strict();

export const CreateSystemCategoryDto = z
  .object({
    name: trimmedNameField,
    type: txTypeField,
  })
  .strict();

export const ReplaceCategoryDto = z
  .object({
    name: trimmedNameField,
    type: txTypeField,
    isArchived: z.boolean(),
  })
  .strict();

export const CreateTransactionDto = z
  .object({
    accountId: positiveIdField,
    categoryId: positiveIdField,
    amount: positiveMoneyField,
    type: txTypeField,
    occurredAt: isoDateTimeField,
    description: z.string().trim().max(500, 'must be at most 500 characters').nullable().optional().default(null),
  })
  .strict();

export const ReplaceTransactionDto = z
  .object({
    categoryId: positiveIdField,
    amount: positiveMoneyField,
    type: txTypeField,
    occurredAt: isoDateTimeField,
    description: z.string().trim().max(500, 'must be at most 500 characters').nullable().optional().default(null),
  })
  .strict();

function addBudgetPeriodCheck(data, ctx) {
  if (data.periodEnd < data.periodStart) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['periodEnd'],
      message: 'must be on or after periodStart',
    });
  }
}

export const CreateBudgetDto = z
  .object({
    userId: positiveIdField.optional(),
    categoryId: positiveIdField.nullable().optional().default(null),
    limitAmount: positiveMoneyField,
    periodStart: isoDateField,
    periodEnd: isoDateField,
  })
  .strict()
  .superRefine(addBudgetPeriodCheck);

export const ReplaceBudgetDto = z
  .object({
    categoryId: positiveIdField.nullable().optional().default(null),
    limitAmount: positiveMoneyField,
    periodStart: isoDateField,
    periodEnd: isoDateField,
  })
  .strict()
  .superRefine(addBudgetPeriodCheck);

/**
 * Читает и строго разбирает JSON-тело запроса.
 *
 * @param {import('node:http').IncomingMessage} request
 * @returns {Promise<Record<string, unknown>>}
 */
export async function parseJsonBody(request) {
  const contentType = String(request.headers['content-type'] ?? '').toLowerCase();
  if (!contentType.includes('application/json')) {
    throw new HttpError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Content-Type must be application/json');
  }

  const chunks = [];
  let totalBytes = 0;
  for await (const chunk of request) {
    totalBytes += chunk.length;
    if (totalBytes > MAX_BODY_BYTES) {
      throw new HttpError(413, 'PAYLOAD_TOO_LARGE', 'request body exceeds 1 MB limit');
    }
    chunks.push(chunk);
  }

  const raw = Buffer.concat(chunks).toString('utf-8').trim();
  if (!raw) {
    throw new MalformedJsonError();
  }

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new MalformedJsonError();
  }

  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new MalformedJsonError();
  }
  return parsed;
}

/**
 * Проверяет объект по Zod-схеме:
 * - неизвестные поля и ошибки JSON-типа -> MalformedJsonError (MALFORMED_JSON)
 * - нарушения правил полей и связей полей -> ValidationError (VALIDATION_ERROR со всеми полями в details)
 *
 * @template T
 * @param {z.ZodType<T>} schema
 * @param {unknown} payload
 * @returns {T}
 */
export function validateDto(schema, payload) {
  const result = schema.safeParse(payload);
  if (result.success) {
    return result.data;
  }

  const unrecognizedIssues = result.error.issues.filter(
    (issue) => issue.code === z.ZodIssueCode.unrecognized_keys,
  );
  if (unrecognizedIssues.length > 0) {
    const details = unrecognizedIssues.flatMap((issue) =>
      issue.keys.map((key) => ({ field: key, issue: 'unknown field' })),
    );
    throw new MalformedJsonError(details);
  }

  const isPureTypeMismatch = result.error.issues.every(
    (issue) =>
      issue.code === z.ZodIssueCode.invalid_type &&
      issue.received !== 'undefined' &&
      issue.received !== 'null',
  );
  if (isPureTypeMismatch) {
    const details = result.error.issues.map((issue) => ({
      field: issue.path.join('.') || 'body',
      issue: 'invalid value',
    }));
    throw new MalformedJsonError(details);
  }

  const details = result.error.issues.map((issue) => {
    const field = issue.path.join('.') || 'body';
    if (issue.code === z.ZodIssueCode.invalid_type && issue.received === 'undefined') {
      return { field, issue: 'is required' };
    }
    return { field, issue: issue.message };
  });
  throw new ValidationError(details);
}

/**
 * Проверяет параметр пути id (положительное целое число).
 *
 * @param {string} rawValue
 * @param {string} [paramName]
 * @returns {string}
 */
export function validateIdParam(rawValue, paramName = 'id') {
  if (!/^[1-9]\d{0,18}$/.test(rawValue)) {
    throw new ValidationError([{ field: paramName, issue: 'must be a positive integer' }]);
  }
  return rawValue;
}

/**
 * Проверяет параметры запроса limit (1..100), offset (>= 0) и опциональный sortBy.
 *
 * @param {URLSearchParams} searchParams
 * @param {{ allowedSortBy?: string[] | null }} [options]
 * @returns {{ limit: number, offset: number, sortBy?: string }}
 */
export function validatePaginationQuery(searchParams, { allowedSortBy = null } = {}) {
  const details = [];
  let limit = 20;
  let offset = 0;
  let sortBy;

  const rawLimit = searchParams.get('limit');
  if (rawLimit !== null) {
    if (!/^-?\d+$/.test(rawLimit)) {
      details.push({ field: 'limit', issue: 'must be an integer between 1 and 100' });
    } else {
      const parsed = Number(rawLimit);
      if (parsed < 1 || parsed > 100) {
        details.push({ field: 'limit', issue: 'must be between 1 and 100' });
      } else {
        limit = parsed;
      }
    }
  }

  const rawOffset = searchParams.get('offset');
  if (rawOffset !== null) {
    if (!/^-?\d+$/.test(rawOffset)) {
      details.push({ field: 'offset', issue: 'must be an integer greater than or equal to 0' });
    } else {
      const parsed = Number(rawOffset);
      if (parsed < 0 || !Number.isSafeInteger(parsed)) {
        details.push({ field: 'offset', issue: 'must be greater than or equal to 0' });
      } else {
        offset = parsed;
      }
    }
  }

  const rawSortBy = searchParams.get('sortBy');
  if (rawSortBy !== null && allowedSortBy) {
    if (!allowedSortBy.includes(rawSortBy)) {
      details.push({
        field: 'sortBy',
        issue: `must be one of: ${allowedSortBy.join(', ')}`,
      });
    } else {
      sortBy = rawSortBy;
    }
  }

  if (details.length > 0) {
    throw new ValidationError(details);
  }

  return sortBy !== undefined ? { limit, offset, sortBy } : { limit, offset };
}
