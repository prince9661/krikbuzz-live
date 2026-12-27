# Progress Log

## Phase 1 — Setup, Docker, CI
- Status: Complete
- Verified: `npm run lint`, `npm run typecheck`, `npm test` (7/7 tests passing), `npm run build`

## Phase 2 — Auth and Roles
- Status: Complete
- Verified: `User` model (`argon2`, unique lowercased `email`), `seedAdmin` from env, `POST /api/auth/signup` (always `fan`, 409 duplicate), `POST /api/auth/login` (401 identical message), JWT `requireAuth` & `requireRole` middleware.

## Phase 3 — Data Model, Simulator, Scorecard, Balls API
- Status: Complete
- Verified: `Match` & `Ball` models (`{ matchId, seq }` unique index), pure `applyBall(state, ball)` T20 engine, seedable RNG, startup rebuild from stored balls, `GET /api/matches`, `GET /api/matches/:id/balls?since=<seq>`, `POST /api/matches/:id/simulate` (admin only, step/start/pause/reset).

## Phase 4 — WebSocket Hub, Replay, Redis Fan-out, Leader Lock, Load Test
- Status: Complete
- Verified: `WsHub` 5-step gap-free replay, Redis pub/sub fan-out with seq-gap MongoDB backfill, `RedisLeaderLock` with renewal and takeover, heartbeat & slow-client drop, graceful shutdown, `scripts/loadtest.ts` (50 clients, 9 balls, 0 missed, 0 duplicates, p50=2ms, p95=2ms, max=3ms).

## Phase 5 — Core Match UI
- Status: Complete
- Verified: Responsive mobile-first UI (320px+), light/dark themes, sticky scoreboard, capped ball feed, `useMatchStream` with exponential backoff + jitter, `since=<lastSeq>` reconnect, REST gap backfill, visibility/online resync, `Live`/`Reconnecting`/`Offline` badge, Match list, Login/Signup, AdminControls, `aria-live` polite announcements.

## Phase 6 — Predictions and Leaderboard
- Status: Complete
- Verified: `Prediction` model (`{ userId, matchId, cycle, innings, over }` unique index), over-lock on first delivery, cycle-aware rollover, concurrent duplicate rejection (409), idempotent scoring (10/3/0), `GET /api/matches/:id/leaderboard`, `over_scored` & `leaderboard` WS events, Predict & Leaderboard UI tabs.

## Phase 7 — Chat, Rate Limit, Moderation
- Status: Complete
- Verified: `ChatMessage` model, Redis sliding-window rate limit (5/10s -> 429 + `Retry-After`), 2-layer EN/HI/Hinglish + 1.5s LLM moderation (422 on abuse, never stored/broadcast, local fallback), `chat` WS broadcast, plain-text Chat UI tab.

## Phase 8 — AI Features (Commentary, Ask, Innings Summary)
- Status: Complete
- Verified: `LlmProvider` (`gemini`, `groq`, `fake`), `CommentaryWorker` bounded batched queue + strict number/word/player/single-sentence validation, `POST /api/matches/:id/ask` intent classifier + DB templates + keyword fallback (25+ question & prompt-injection suite), `InningsSummary` 3 code-picked highlights, `AskTab` UI.

## Phase 9 — UX, Accessibility, Security Hardening, E2E & Docs
- Status: Complete
- Verified: Mongo operator injection sanitization, auth/ask rate limiters, Helmet CSP + CORS allow-list, Playwright mobile (`375x812`) E2E (`e2e/match.spec.ts`), `README.md` with architecture diagram & rollback steps, `docs/WALKTHROUGH.md`. `npm test` (35/35 tests passing across workspaces) + Playwright E2E passing.
