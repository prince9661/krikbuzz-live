# Architectural & Implementation Decisions

## Phase 1
- **Monorepo:** npm workspaces (`shared`, `server`, `client`) with `tsconfig.base.json` in strict mode (`strict: true`, `noUncheckedIndexedAccess: true`, `exactOptionalPropertyTypes: false` for Mongoose compatibility).
- **ESLint:** Flat config (`eslint.config.mjs`) with `typescript-eslint` across all workspaces.
- **Error Envelope:** All API errors return `{ error: { code: string, message: string } }` without stack traces in production.
- **Readiness vs Health:** `GET /api/health` returns `{ status: "ok" }` with 200 (process liveness). `GET /api/ready` pings both MongoDB (`mongoose.connection.db.admin().ping()`) and Redis (`redis.ping()`), returning 200 when both are up and 503 otherwise.
- **Docker Compose:** Uses `mongo:7`, `redis:7-alpine`, two `server` replicas (`server1`, `server2`) built from the multi-stage `Dockerfile`, and `nginx:1.27-alpine` with `ip_hash` / WebSocket upgrade headers.
