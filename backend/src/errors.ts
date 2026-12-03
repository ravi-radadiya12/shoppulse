/** Thrown when input fails business validation. Routes map it to HTTP 400 `{ error: { code, message } }`. */
export class ValidationError extends Error {
  readonly code = 'VALIDATION_ERROR';
  readonly status = 400;

  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}
