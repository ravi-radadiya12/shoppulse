/** Base class for errors that map to an HTTP response `{ error: { code, message } }`. */
// [FLOW 4.13.1] errors that carry a stable code + HTTP status; routes/services throw subclasses (AuthError 401, ForbiddenError 403, ValidationError 400, NotFoundError 404...) and never build responses themselves -> errorHandler (FLOW 4.13.2)
export class AppError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class ValidationError extends AppError {
  constructor(message: string) {
    super('validation_error', 400, message);
  }
}

export class AuthError extends AppError {
  constructor(message = 'Authentication required.') {
    super('unauthorized', 401, message);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'You do not have access to this resource.') {
    super('forbidden', 403, message);
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Not found.') {
    super('not_found', 404, message);
  }
}

export class RateLimitError extends AppError {
  constructor(message = 'Too many requests. Please slow down.') {
    super('rate_limited', 429, message);
  }
}
