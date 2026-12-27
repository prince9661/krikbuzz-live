# Krikbuzz Live

A production-ready, real-time T20 cricket match centre with WebSocket ball-by-ball streaming, over predictions, moderated live chat, and stat-grounded AI commentary & Q&A.

## Architecture

```mermaid
flowchart LR
    C[React + Vite Client<br/>WS + REST Backfill] -->|HTTPS / WSS| N[nginx Reverse Proxy]
    N --> S1[Server Instance 1<br/>Express + ws]
    N --> S2[Server Instance 2<br/>Express + ws]
    S1 <-->|Pub/Sub, Leader Lock, Rate Limit| R[(Redis)]
    S2 <-->|Pub/Sub, Leader Lock, Rate Limit| R
    S1 <-->|Persist Balls, State, Users, Chat| M[(MongoDB)]
    S2 <-->|Backfill & Queries| M
    S1 -.->|Async Commentary / Intent| L[LLM Provider<br/>Gemini / Groq / Fake]
```

## Quick Start (Local)

1. Copy `.env.example` to `.env` and set `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` (and optionally `LLM_PROVIDER` + `LLM_API_KEY`).
2. Install dependencies and build shared types:
   ```bash
   npm ci
   npm run build -w shared
   ```
3. Start MongoDB & Redis locally (or run `docker compose up --build` for the full 2-instance stack behind `nginx` on port `8080`).
4. Run locally:
   ```bash
   npm run dev
   ```
   Client: `http://localhost:5173` | Server: `http://localhost:4000`

## Scripts

- `npm run lint` — ESLint across all workspaces
- `npm run typecheck` — Strict TypeScript checks
- `npm test` — Vitest unit & Supertest contract suites
- `npm run build` — Build `shared`, `server`, and `client`
- `npm run loadtest` — 50-client WebSocket load test (`scripts/loadtest.ts`)

## API Contract

- `GET /api/health` → `{ "status": "ok" }`
- `GET /api/ready` → MongoDB + Redis readiness check
- `POST /api/auth/signup` `{ email, password, name }` → `{ token, user }` (always `fan`)
- `POST /api/auth/login` `{ email, password }` → `{ token, user }`
- `GET /api/matches` → Match list (includes `demo`)
- `GET /api/matches/:id/balls?since=<seq>` → `{ balls: [...] }` ascending
- `WS /ws?matchId=<id>&since=<seq>` → Gap-free replay + live stream
- `POST /api/matches/:id/predictions` `{ innings, over, bucket }` (`0-5` | `6-10` | `11+`)
- `GET /api/matches/:id/leaderboard` → Ranked leaderboard
- `POST /api/matches/:id/chat` `{ text }` / `GET /api/matches/:id/chat`
- `POST /api/matches/:id/ask` `{ question }` → `{ answer }`
- `POST /api/matches/:id/simulate` `{ action?: "step" | "start" | "pause" | "reset" }` (admin only)

## Deployment & Rollback Steps

1. Provision managed MongoDB and Redis, and a non-sleeping container/Node host supporting WebSockets (HTTPS/WSS).
2. Set production env vars (`NODE_ENV=production`, `MONGODB_URI`, `REDIS_URL`, `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `CORS_ORIGIN`, `LLM_PROVIDER`, `LLM_API_KEY`).
3. Build and start with `Dockerfile` (`npm run build && node server/dist/index.js`).
4. Verify `/api/health`, `/api/ready`, and run contract + load tests against the live URL.
5. **Rollback steps:**
   - Re-deploy the previous known-good container image tag or git commit SHA (`git checkout <prev-sha>` / host release rollback).
   - Because `seq` is monotonically increasing and never reset, and `applyBall` rebuilds scorecard state from stored balls on startup, rolling back server code does not corrupt match state or client `since=<seq>` cursors.
   - If a schema index changed, keep additive indexes backward-compatible before rolling back.
