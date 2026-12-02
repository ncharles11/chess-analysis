# Deployment — Vercel + Render + Neon (free tiers)

```
Browser ──► Vercel (static SPA + Stockfish WASM)
              │  /api/*  (rewrite, same origin → cookies + CSRF unchanged)
              ▼
            Render (Fastify API, Docker, free plan — sleeps after 15 min idle)
              │
              ▼
            Neon (PostgreSQL, free plan)
Ollama ──► runs on each user's own machine (optional)
```

Files: [`vercel.json`](../vercel.json) (frontend build + rewrites), [`render.yaml`](../render.yaml) (Render Blueprint for `server/`).

## 1. Prerequisites

- The project in a GitHub repository (Vercel and Render both deploy from git).
- Accounts on [Vercel](https://vercel.com), [Render](https://render.com) and [Neon](https://neon.com).

## 2. Database — Neon

1. Create a project (region close to Render's, e.g. Frankfurt / `eu-central-1`).
2. Copy the **direct (non-pooled)** connection string. It must end with `?sslmode=require`.
   This is `DATABASE_URL` for the API. Never commit it.

Migrations run automatically when the API boots (`RUN_MIGRATIONS=true`).

## 3. API — Render

1. Render dashboard → **New → Blueprint** → select the repository. Render reads `render.yaml`
   and creates the `chess-analysis-api` web service (Docker, `rootDir: server`, free plan).
2. Fill in the two secret variables when prompted:
   - `DATABASE_URL` — the Neon connection string.
   - `ALLOWED_ORIGINS` — the Vercel URL, e.g. `https://chess-analysis.vercel.app`
     (comma-separated if you add a custom domain).
3. Wait for the deploy, then check `https://<service>.onrender.com/api/health`.
4. If Render assigned a different hostname than `chess-analysis-api.onrender.com`, update the
   `/api/:path*` rewrite destination in `vercel.json`.

## 4. Frontend — Vercel

1. **Add New → Project** → import the repository. `vercel.json` sets the Vite preset, `npm ci`,
   `npm run build` and the `dist` output.
2. Settings → General → **Node.js version: 24.x** (the project requires Node ≥ 24.15).
3. Environment variables (Production):

   | Name                   | Value                    |
   | ---------------------- | ------------------------ |
   | `VITE_API_BASE_URL`    | `/api`                   |
   | `VITE_ENGINE_FLAVOR`   | `lite-single`            |
   | `VITE_OLLAMA_BASE_URL` | `http://localhost:11434` |

   `VITE_*` values are bundled into the browser build: never put secrets there.
4. Deploy. If the final URL differs from the one in `ALLOWED_ORIGINS`, update it on Render.

## 5. Post-deploy checks

- Analyse a game (works without the API).
- Sign up, reload (session kept), save an analysis, open History.
- The first API call after 15 idle minutes takes ~1 min (Render free instance waking up).
- Rate limiting: `TRUST_PROXY_HOPS=2` assumes Vercel's rewrite proxy and Render's load balancer
  each add one `X-Forwarded-For` entry. Check in the Render logs that the logged client IP is
  the real visitor's, not a Vercel/Render address; adjust the value otherwise.

## 6. LLM explanations (Ollama) in production

The `/ollama` proxy only exists in Docker/Vite dev — Vercel cannot reach a visitor's `localhost`.
Each user who wants explanations must run Ollama locally and allow the site's origin:

```bash
# macOS (Ollama app): then quit and restart Ollama
launchctl setenv OLLAMA_ORIGINS "https://chess-analysis.vercel.app"
ollama pull llama3.2:3b
```

Chrome then asks for "local network access" permission the first time the site calls
`http://localhost:11434`. In the app's AI settings the URL must be `http://localhost:11434`.

## 7. Free-tier limits (checked December 2026 — verify on each provider's pricing page)

- **Vercel Hobby:** free, non-commercial use only.
- **Render free web service:** sleeps after 15 min idle, ~1 min cold start, 750 instance-hours/month, 512 MB RAM.
- **Neon free:** 100 CU-hours/month and 1 GB storage per project; compute suspends when idle.

To avoid cold starts, move the API to Fly.io (free allowance with a card on file) — only the
`vercel.json` rewrite destination changes.
