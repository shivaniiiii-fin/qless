export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(
    statusCode: number,
    code: string,
    message: string,
    details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}

export function notFoundError(resource: string): AppError {
  return new AppError(404, 'NOT_FOUND', `${resource} not found`);
}

export function unauthorizedError(message = 'Authentication required'): AppError {
  return new AppError(401, 'UNAUTHORIZED', message);
}

export function forbiddenError(
  message = 'You do not have permission to perform this action',
): AppError {
  return new AppError(403, 'FORBIDDEN', message);
}

export function conflictError(message: string): AppError {
  return new AppError(409, 'CONFLICT', message);
}

export function validationError(message: string, details?: unknown): AppError {
  return new AppError(400, 'VALIDATION_ERROR', message, details);
}

export function databaseUnavailableError(
  message = 'Database is not configured or temporarily unavailable',
): AppError {
  return new AppError(503, 'DATABASE_UNAVAILABLE', message);
}
