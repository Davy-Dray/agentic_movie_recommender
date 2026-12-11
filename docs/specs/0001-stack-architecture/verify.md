# Verify: Stack and architecture · spec 0001 · updated 2026-12-08
_Steps derived from spec 0001 and the Feature 1 Done when criteria. `/check verify` runs these; `/test` locks the durable ones._

## UI / manual
- [x] Start local services (`docker compose up -d`, `supabase start`, and `pnpm dev`), then visit `http://localhost:3000` -> expect the Movie Recommendation App scaffold page to render with HTTP 200 and no console errors -> Done when (web boots locally)
- [x] Request `http://localhost:3001/v1/health` with local Supabase and Redis running -> expect HTTP 200 with `status: "ok"` and both `checks.database` and `checks.redis` equal to `"ok"` -> Done when (API boots locally and checks DB plus Redis)
- [x] Request `http://localhost:3001/v1/health` with Redis stopped -> expect HTTP 200 with `status: "degraded"` and `checks.redis: "error"` without hanging -> Cross cutting rule (fail fast Redis cache client)
- [x] Visit `http://localhost:3000/auth/callback?next=//evil.example` -> expect redirect to `/` (not an external host) -> Cross cutting rule (validated `next` redirects)

## Commands
- [x] `pnpm build` -> exits 0 across `packages/db`, `packages/api-client`, `apps/api`, and `apps/web` -> Done when (passes build)
- [x] `pnpm typecheck` -> exits 0 across all workspaces with strict TypeScript -> Proposed stack (strict TypeScript)
- [x] `pnpm openapi:generate` -> regenerates `apps/api/openapi.json` and `packages/api-client/src/schema.d.ts` without live DB, Redis, or runtime env vars -> Cross cutting rule (mock booted OpenAPI generation)
- [x] `node apps/api/dist/worker.js` -> boots `WorkerModule` cleanly and logs startup with zero warnings -> Cross cutting rule (separate `WorkerModule` process)

## Acceptance-criteria coverage
- Done when (scaffold boots locally and passes build) covered by UI steps 1 to 2 and Commands 1 to 4
- Cross cutting rules (health check, fail fast Redis, safe redirects, mock booted OpenAPI, separate worker) covered by UI steps 2 to 4 and Commands 3 to 4
