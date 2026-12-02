import { createHash, randomBytes } from 'node:crypto';

/** 256 bits of entropy: the token is unguessable, so it needs no signature. */
const TOKEN_BYTES = 32;
/** base64url of 32 bytes, without padding. */
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/** A new opaque session token, sent to the browser in the httpOnly cookie. */
export const generateSessionToken = (): string => randomBytes(TOKEN_BYTES).toString('base64url');

/**
 * What the database stores: SHA-256 of the token. A leaked `sessions` table therefore
 * cannot be replayed as cookies. A fast hash is right here (unlike passwords): the input
 * already has 256 bits of entropy.
 */
export const hashSessionToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex');

/** Cheap shape check before touching the database. */
export const isWellFormedToken = (token: string): boolean => TOKEN_PATTERN.test(token);
