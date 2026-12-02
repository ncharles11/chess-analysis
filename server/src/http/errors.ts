import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';
import { ZodError } from 'zod';
import { AppError, type AppErrorCode } from '../domain/errors.ts';

/** Error codes of the JSON error envelope `{ error: { code, message } }` (docs/backend-api.md). */
export type ApiErrorCode =
  | AppErrorCode
  | 'validation'
  | 'csrf'
  | 'rate-limited'
  | 'payload-too-large'
  | 'unsupported-media-type'
  | 'bad-request'
  | 'internal';

export interface ApiErrorBody {
  readonly error: {
    readonly code: ApiErrorCode;
    readonly message: string;
    readonly issues?: readonly { readonly path: string; readonly message: string }[];
  };
}

const APP_ERROR_STATUS: Readonly<Record<AppErrorCode, number>> = {
  'email-taken': 409,
  'invalid-credentials': 401,
  unauthorized: 401,
  'not-found': 404,
  'quota-exceeded': 409,
  'invalid-cursor': 400,
};

const HTTP_BAD_REQUEST = 400;
const HTTP_PAYLOAD_TOO_LARGE = 413;
const HTTP_UNSUPPORTED_MEDIA_TYPE = 415;
const HTTP_TOO_MANY_REQUESTS = 429;
const HTTP_INTERNAL = 500;

export const errorBody = (
  code: ApiErrorCode,
  message: string,
  issues?: ApiErrorBody['error']['issues'],
): ApiErrorBody => ({ error: { code, message, ...(issues ? { issues } : {}) } });

const statusOf = (error: unknown): number | null =>
  typeof error === 'object' &&
  error !== null &&
  'statusCode' in error &&
  typeof error.statusCode === 'number'
    ? error.statusCode
    : null;

/**
 * Single error handler: business and validation errors become 4xx with a stable code;
 * anything unexpected is logged and answered with a generic 500 (no stack, no SQL).
 */
export function handleError(
  error: FastifyError | Error,
  request: FastifyRequest,
  reply: FastifyReply,
): FastifyReply {
  if (error instanceof ZodError) {
    const issues = error.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    }));
    return reply.status(HTTP_BAD_REQUEST).send(errorBody('validation', 'Invalid request', issues));
  }
  if (error instanceof AppError) {
    return reply.status(APP_ERROR_STATUS[error.code]).send(errorBody(error.code, error.message));
  }
  const status = statusOf(error);
  if (status === HTTP_TOO_MANY_REQUESTS) {
    return reply
      .status(status)
      .send(errorBody('rate-limited', 'Too many requests. Please wait a moment and try again.'));
  }
  if (status === HTTP_PAYLOAD_TOO_LARGE) {
    return reply.status(status).send(errorBody('payload-too-large', 'Request body is too large'));
  }
  if (status === HTTP_UNSUPPORTED_MEDIA_TYPE) {
    return reply
      .status(status)
      .send(errorBody('unsupported-media-type', 'Send the request body as application/json'));
  }
  if (status !== null && status >= HTTP_BAD_REQUEST && status < HTTP_INTERNAL) {
    // Fastify's own 4xx messages (malformed JSON, …) carry no internal detail.
    return reply.status(status).send(errorBody('bad-request', error.message));
  }
  request.log.error({ err: error }, 'unhandled error');
  return reply.status(HTTP_INTERNAL).send(errorBody('internal', 'Internal server error'));
}
