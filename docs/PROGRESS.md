# Progress Log

## Phase 1 — Setup, Docker, CI
- Status: Complete
- Verified: `npm run lint`, `npm run typecheck`, `npm test` (7/7 tests passing), `npm run build`

## Phase 2 — Auth and Roles
- Status: Complete
- Verified: `User` model (`argon2`, unique lowercased `email`), `seedAdmin` from env, `POST /api/auth/signup` (always `fan`, 409 duplicate), `POST /api/auth/login` (401 identical message), JWT `requireAuth` & `requireRole` middleware. `npm test` (11/11 tests passing across workspaces).
