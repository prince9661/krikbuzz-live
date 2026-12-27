# Progress Log

## Phase 1 — Setup, Docker, CI
- Status: Complete
- Verified: `npm run lint`, `npm run typecheck`, `npm test` (7/7 tests passing), `npm run build`

## Phase 2 — Auth and Roles
- Status: Complete
- Verified: `User` model (`argon2`, unique lowercased `email`), `seedAdmin` from env, `POST /api/auth/signup` (always `fan`, 409 duplicate), `POST /api/auth/login` (401 identical message), JWT `requireAuth` & `requireRole` middleware. `npm test` (11/11 tests passing across workspaces).

## Phase 3 — Data Model, Simulator, Scorecard, Balls API
- Status: Complete
- Verified: `Match` & `Ball` models (`{ matchId, seq }` unique index), pure `applyBall(state, ball)` T20 engine, seedable RNG, startup rebuild from stored balls, `GET /api/matches`, `GET /api/matches/:id/balls?since=<seq>`, `POST /api/matches/:id/simulate` (admin only, step/start/pause/reset). `npm test` (18/18 tests passing across workspaces).
