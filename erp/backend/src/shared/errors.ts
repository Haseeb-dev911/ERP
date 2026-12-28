export interface ErrorDetail {
  field?: string;
  message: string;
}

export class AppError extends Error {
  constructor(
    message: string,
    public readonly statusCode = 500,
    public readonly code = "INTERNAL_ERROR",
    public readonly errors?: ErrorDetail[]
  ) {
    super(message);
  }
  static badRequest(m: string, errors?: ErrorDetail[]) { return new AppError(m, 400, "BAD_REQUEST", errors); }
  static unauthorized(m = "Authentication required.", code = "UNAUTHORIZED") { return new AppError(m, 401, code); }
  static forbidden(m = "You do not have permission to perform this action.", code = "FORBIDDEN") { return new AppError(m, 403, code); }
  static notFound(m = "Resource not found.") { return new AppError(m, 404, "NOT_FOUND"); }
  /** `field` puts the message under that input. */
  static conflict(m: string, field?: string) { return new AppError(m, 409, "CONFLICT", field ? [{ field, message: m }] : undefined); }
}
