# Backend API

Reference for the Phase 3 HTTP API served by `server/` (Fastify). Design, security rationale and data model:
[`architecture.md`](../architecture.md) §15. All paths are under `/api` and are reached **same-origin** through the
nginx reverse proxy (Docker) or the Vite dev proxy (`npm run dev`).

## Contents

1. [Conventions](#1-conventions)
2. [Errors](#2-errors)
3. [Health](#3-health)
4. [Authentication](#4-authentication)
5. [Saved games](#5-saved-games)
6. [Configuration](#6-configuration)
7. [Examples with curl](#7-examples-with-curl)

---

## 1. Conventions

| Topic | Rule |
| --- | --- |
| Bodies | `Content-Type: application/json` only. Any other body type answers `415 unsupported-media-type` (this is part of the CSRF defence). Unknown fields are rejected (`strictObject`). |
| Body size | 64 KiB, except `POST /api/games`: 8 MiB. Larger → `413 payload-too-large`. |
| Session | Cookie `__Host-chess_session` (`HttpOnly; Secure; SameSite=Strict; Path=/`), or `chess_session` without `Secure` when `COOKIE_SECURE=false`. Set by sign-up and login, cleared by logout. Browsers handle it; JavaScript never sees it. |
| CSRF | On `POST` / `DELETE`, a request carrying `Origin` must come from `ALLOWED_ORIGINS`; without `Origin`, `Sec-Fetch-Site` must be `same-origin` or `none`. Otherwise `403 csrf`. Clients sending neither header (curl, scripts) pass. |
| CORS | Only for `ALLOWED_ORIGINS`, with credentials, methods `GET, POST, DELETE`, header `Content-Type`. |
| Rate limits | Every route except health: `API_RATE_LIMIT_MAX` per minute per client IP. Sign-up and login: `AUTH_RATE_LIMIT_MAX` per `AUTH_RATE_LIMIT_WINDOW_MS`. Exceeded → `429 rate-limited` with `retry-after`. |
| Caching | Every response has `Cache-Control: no-store`. |
| Dates | ISO 8601 strings in UTC (`2026-12-02T16:46:05.993Z`). |
| Ids | UUIDs. A malformed id behaves like an unknown one (`404`). |

## 2. Errors

Every error uses one envelope:

```json
{ "error": { "code": "validation", "message": "Invalid request", "issues": [{ "path": "email", "message": "Invalid email address" }] } }
```

`issues` is present only for `validation`. Messages are for humans; clients branch on `code`.

| Status | `code` | When |
| --- | --- | --- |
| 400 | `validation` | Body, query or params fail the schema. |
| 400 | `bad-request` | Malformed JSON and other client errors. |
| 400 | `invalid-cursor` | The pagination cursor was not produced by this API. |
| 401 | `unauthorized` | No valid session on a protected route. |
| 401 | `invalid-credentials` | Wrong e-mail **or** password (deliberately indistinguishable). |
| 403 | `csrf` | Unsafe request from a foreign origin. |
| 404 | `not-found` | Unknown route, or a game that does not exist **or belongs to someone else**. |
| 409 | `email-taken` | Sign-up with an e-mail already registered (case-insensitive). |
| 409 | `quota-exceeded` | The user already has `MAX_GAMES_PER_USER` saved games. |
| 413 | `payload-too-large` | Body over the route limit. |
| 415 | `unsupported-media-type` | Body that is not `application/json`. |
| 429 | `rate-limited` | Rate limit hit. |
| 500 | `internal` | Unexpected failure. The message is generic; details go to the server log only. |

## 3. Health

### `GET /api/health`

No authentication, no rate limit. Pings the database.

- `200 {"status":"ok"}`
- `503 {"status":"degraded"}` when the database does not answer.

## 4. Authentication

`user` objects have this shape:

```json
{ "id": "a6aeccfe-ffb6-483f-95c5-32da3d17bf23", "email": "ada@example.com", "displayName": "Ada", "createdAt": "2026-12-02T16:46:05.993Z" }
```

### `POST /api/auth/signup`

Rate-limited. Body:

| Field | Type | Rules |
| --- | --- | --- |
| `email` | string | Trimmed and lower-cased, then a valid e-mail of at most 254 characters. |
| `password` | string | 10–128 characters. Stored as an argon2id hash. |
| `displayName` | string \| null | Optional; trimmed, 1–50 characters. |

`201 {"user": …}` and a session cookie. `409 email-taken` if the e-mail exists.

### `POST /api/auth/login`

Rate-limited. Body `{ "email", "password" }` (password 1–128 characters). `200 {"user": …}` and a **new** session
cookie (any previous token keeps working until logout or expiry; it is never reused). `401 invalid-credentials`
otherwise.

### `POST /api/auth/logout`

Deletes the session server-side and clears the cookie. `204`, also when no session was present. Send `{}` or no body.

### `GET /api/auth/me`

`200 {"user": …}` for a valid session (and renews its expiry when less than half of `SESSION_TTL_HOURS` remains,
re-sending the cookie). `401 unauthorized` otherwise. The SPA calls it once at startup; a non-JSON or 5xx answer
means "no backend" and hides the account features.

## 5. Saved games

All routes need a session.

**Summary** (list items and the save response):

```json
{
  "id": "0f8fad5b-d9cb-469f-a165-70867728950e",
  "white": "Paul Morphy", "black": "Duke Karl / Count Isouard",
  "whiteRating": null, "blackRating": null,
  "result": "1-0",
  "openingEco": "C41", "openingName": "Philidor Defense",
  "plyCount": 33,
  "accuracyWhite": 84.9, "accuracyBlack": 71.6,
  "source": "pgn",
  "depth": 16,
  "createdAt": "2026-12-02T16:48:10.120Z"
}
```

### `POST /api/games`

Saves an analysed game. Body limit 8 MiB.

| Field | Type | Rules |
| --- | --- | --- |
| `schemaVersion` | number | Must be `1` (layout of `game` / `analysis` below). |
| `pgn` | string | 1–200 000 characters. Generated by the client (`gameToPgn`), with `[%clk]` comments when known. |
| `metadata.white`, `metadata.black` | string | Trimmed, 1–100 characters. |
| `metadata.whiteRating`, `metadata.blackRating` | integer \| null | 0–4000. |
| `metadata.result` | string | `1-0`, `0-1`, `1/2-1/2` or `*`. |
| `metadata.openingEco` | string \| null | `A00`–`E99`. |
| `metadata.openingName` | string \| null | Trimmed, 1–200 characters. |
| `metadata.plyCount` | integer | 0–2000. |
| `metadata.accuracyWhite`, `metadata.accuracyBlack` | number | 0–100. |
| `metadata.source` | string | `pgn`, `lichess`, `chesscom` or `manual`. |
| `metadata.depth` | integer | 1–60. |
| `game` | object | The client's `GameRecord` (opaque to the server, stored as `jsonb`). |
| `analysis` | object | The client's `GameAnalysis` (opaque to the server, stored as `jsonb`). |

`201 {"game": summary}`. `409 quota-exceeded` at the per-user limit. The client validates `game` / `analysis`
again when it opens the game (`restoreSavedGame`), so a corrupted row fails loudly instead of rendering nonsense.

### `GET /api/games?limit=20&cursor=…`

Newest first. `limit` 1–50 (default 20); `cursor` is the `nextCursor` of the previous page (opaque).

```json
{ "items": [summary, …], "nextCursor": "MjAyNi0xMi0wMlQxNjo0ODoxMC4xMjBafDBmOGZhZDVi…", "total": 37 }
```

`nextCursor` is `null` on the last page. Pagination is keyset-based on `(createdAt, id)`: pages stay consistent when
games are added or deleted between requests.

### `GET /api/games/:id`

`200 {"game": summary + {"schemaVersion", "pgn", "game", "analysis"}}`. `404 not-found` for unknown ids and for
other users' games.

### `DELETE /api/games/:id`

`204`. `404 not-found` for unknown ids and for other users' games.

## 6. Configuration

Environment variables of the API (validated at start-up; an invalid value stops the process and names the variable,
never the value). See `server/.env.example`.

| Variable | Default | Meaning |
| --- | --- | --- |
| `DATABASE_URL` | — (required) | `postgres://user:password@host:5432/db` |
| `NODE_ENV` | `development` | `production` in the image. |
| `HOST` / `PORT` | `0.0.0.0` / `3000` | Listen address. |
| `LOG_LEVEL` | `info` | pino level (`fatal` … `trace`, `silent`). |
| `RUN_MIGRATIONS` | `false` | Apply pending migrations at start-up (`true` in compose). |
| `ALLOWED_ORIGINS` | `http://localhost:8080,http://localhost:5173` | Comma-separated origins for CORS and the CSRF check. In compose: `APP_ORIGIN`. |
| `COOKIE_SECURE` | `true` | `__Host-` prefixed `Secure` cookie. Set `false` only for plain HTTP on a host other than `localhost`. |
| `SESSION_TTL_HOURS` | `336` | Session lifetime (sliding). |
| `TRUST_PROXY_HOPS` | `0` | Reverse proxies in front (1 behind the bundled nginx). |
| `AUTH_RATE_LIMIT_MAX` / `AUTH_RATE_LIMIT_WINDOW_MS` | `10` / `60000` | Sign-up and login limit per IP. |
| `API_RATE_LIMIT_MAX` | `300` | Requests per minute per IP on every other route. |
| `MAX_GAMES_PER_USER` | `500` | Saved-game quota. |

## 7. Examples with curl

```bash
# Sign up (the jar keeps the session cookie; curl sends no Origin, so the CSRF check passes)
curl -c jar.txt -H 'Content-Type: application/json' \
  -d '{"email":"ada@example.com","password":"a long passphrase"}' http://localhost:8080/api/auth/signup

curl -b jar.txt http://localhost:8080/api/auth/me
curl -b jar.txt 'http://localhost:8080/api/games?limit=5'

# A browser-style request from another site is refused
curl -b jar.txt -H 'Content-Type: application/json' -H 'Origin: https://evil.example' \
  -d '{}' http://localhost:8080/api/auth/logout        # → 403 {"error":{"code":"csrf",…}}
```

[↑ Back to top](#backend-api)
