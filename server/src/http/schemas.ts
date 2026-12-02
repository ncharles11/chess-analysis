import { z } from 'zod';

/** Request validation (zod). Limits are deliberately tight: every field is user input. */

export const PASSWORD_MIN_LENGTH = 10;
/** argon2 accepts any length; the cap stops multi-megabyte "passwords" from burning CPU. */
export const PASSWORD_MAX_LENGTH = 128;
const EMAIL_MAX_LENGTH = 254;
const DISPLAY_NAME_MAX_LENGTH = 50;

/** Trimmed and lower-cased BEFORE the format check, so " Bob@X.org " is accepted as bob@x.org. */
const email = z.string().trim().toLowerCase().pipe(z.email().max(EMAIL_MAX_LENGTH));

export const SignUpBody = z.strictObject({
  email,
  password: z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH),
  displayName: z.string().trim().min(1).max(DISPLAY_NAME_MAX_LENGTH).nullish(),
});

export const LogInBody = z.strictObject({
  email,
  // No minimum here: a wrong short password is "invalid credentials", not a validation hint.
  password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
});

/** Version of the saved payload layout (game + analysis JSON). Bump when the client format changes. */
export const SAVED_GAME_SCHEMA_VERSION = 1;
export const PGN_MAX_LENGTH = 200_000;
const PLAYER_NAME_MAX_LENGTH = 100;
const MAX_RATING = 4_000;
const MAX_PLIES = 2_000;
const MAX_DEPTH = 60;

const playerName = z.string().trim().min(1).max(PLAYER_NAME_MAX_LENGTH);
const rating = z.number().int().min(0).max(MAX_RATING).nullable();
const accuracy = z.number().min(0).max(100);

/** Opaque JSON object; its size is bounded by the route's body limit. */
const jsonObject = z.record(z.string(), z.unknown());

export const SaveGameBody = z.strictObject({
  schemaVersion: z.literal(SAVED_GAME_SCHEMA_VERSION),
  pgn: z.string().min(1).max(PGN_MAX_LENGTH),
  metadata: z.strictObject({
    white: playerName,
    black: playerName,
    whiteRating: rating,
    blackRating: rating,
    result: z.enum(['1-0', '0-1', '1/2-1/2', '*']),
    openingEco: z
      .string()
      .regex(/^[A-E]\d{2}$/)
      .nullable(),
    openingName: z.string().trim().min(1).max(200).nullable(),
    plyCount: z.number().int().min(0).max(MAX_PLIES),
    accuracyWhite: accuracy,
    accuracyBlack: accuracy,
    source: z.enum(['pgn', 'lichess', 'chesscom', 'manual']),
    depth: z.number().int().min(1).max(MAX_DEPTH),
  }),
  game: jsonObject,
  analysis: jsonObject,
});

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 50;

export const ListGamesQuery = z.strictObject({
  limit: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
  cursor: z.string().min(1).max(200).optional(),
});

export const GameIdParams = z.strictObject({ id: z.string().min(1).max(64) });
