/**
 * Errors of the accounts / history backend (docs/backend-api.md). The HTTP adapter maps the
 * server's `{ error: { code } }` envelope and transport failures to these codes.
 *  - unavailable: no backend at all (static deployment, API container down, offline);
 *  - network:     the request did not complete (connection dropped).
 */
export type BackendErrorCode =
  | 'unauthorized'
  | 'invalid-credentials'
  | 'email-taken'
  | 'validation'
  | 'rate-limited'
  | 'not-found'
  | 'quota-exceeded'
  | 'payload-too-large'
  | 'csrf'
  | 'unavailable'
  | 'network'
  | 'server'
  | 'bad-response';

export class BackendError extends Error {
  readonly code: BackendErrorCode;
  /** HTTP status when the server answered, else null. */
  readonly status: number | null;

  constructor(code: BackendErrorCode, message: string, status: number | null = null) {
    super(message);
    this.name = 'BackendError';
    this.code = code;
    this.status = status;
  }
}
