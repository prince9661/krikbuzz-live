# AGENTS.md

Every session must read `SPEC.md` at the repo root before making changes.

## Non-negotiable rules
- `seq` is an integer, strictly increasing per match, never reused or reset, including across demo loops and server restarts.
- A ball is persisted before it is broadcast.
- The live feed never waits for an LLM.
- The AI never states a number that did not come from stored data.
- Roles and all validation are enforced on the server.
- The demo match produces a ball at least every 3 seconds, forever, including over breaks and innings breaks.
- No stubs, TODOs, fake data in production paths, or disabled tests.
- Never commit secrets.

## Commands
- Install: `npm ci`
- Lint: `npm run lint`
- Type check: `npm run typecheck`
- Test: `npm test`
- Build: `npm run build`
- Dev (local): `npm run dev`
- Docker stack: `docker compose up --build`
