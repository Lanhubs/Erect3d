export class ApiError extends Error {
  constructor(
    public status: 400 | 401 | 402 | 403 | 404 | 409 | 413 | 422 | 429 | 503,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message)
  }
}
export function requireValue<T>(value: T | null | undefined, message = 'Resource not found'): T {
  if (value === undefined || value === null) throw new ApiError(404, 'NOT_FOUND', message)
  return value
}

/**
 * An unexpected failure is classified, never echoed. The client keeps its generic code, while the
 * log carries a stable class an operator can act on. The driver's own state is a code rather than a
 * message, so it can be logged beside it without exposing SQL or a connection string.
 */
export function classifyUnexpectedError(error: unknown): string {
  if (error instanceof ApiError) return error.code
  const code =
    error && typeof error === 'object' && 'code' in error ? String((error as { code: unknown }).code) : ''
  if (code === '23505') return 'CONFLICT'
  // Undefined table, column, function, object or catalog: the database is behind the code.
  if (['42703', '42P01', '42P07', '42883', '42704', '3F000'].includes(code)) return 'SCHEMA_MISMATCH'
  if (code.startsWith('08')) return 'DATABASE_UNAVAILABLE'
  if (code === '57014') return 'DATABASE_TIMEOUT'
  if (code.startsWith('23')) return 'CONSTRAINT_VIOLATION'
  if (code.startsWith('22')) return 'DATA_ERROR'
  return 'INTERNAL_ERROR'
}
