/**
 * Business errors with a stable machine-readable code. The HTTP layer maps each code to a
 * status (http/errors.ts); services never know about HTTP.
 */
export type AppErrorCode =
  | 'email-taken'
  | 'invalid-credentials'
  | 'unauthorized'
  | 'not-found'
  | 'quota-exceeded'
  | 'invalid-cursor';

export class AppError extends Error {
  readonly code: AppErrorCode;
  constructor(code: AppErrorCode, message: string) {
    super(message);
    this.name = 'AppError';
    this.code = code;
  }
}
