/**
 * Базовая транспортная ошибка HTTP-слоя.
 */
export class HttpError extends Error {
  /**
   * @param {number} status
   * @param {string} code
   * @param {string} message
   * @param {Array<{ field: string, issue: string }>} [details]
   */
  constructor(status, code, message, details = []) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/**
 * Ошибка декларативной валидации DTO, параметров пути или query-параметров.
 */
export class ValidationError extends HttpError {
  /**
   * @param {Array<{ field: string, issue: string }>} details
   * @param {string} [message]
   */
  constructor(details = [], message = 'request validation failed') {
    super(400, 'VALIDATION_ERROR', message, details);
    this.name = 'ValidationError';
  }
}

/**
 * Синтаксически неверный JSON, неверный тип значения или неизвестное поле.
 */
export class MalformedJsonError extends HttpError {
  /**
   * @param {Array<{ field: string, issue: string }>} [details]
   */
  constructor(details = []) {
    super(400, 'MALFORMED_JSON', 'request body is not valid JSON for this operation', details);
    this.name = 'MalformedJsonError';
  }
}
