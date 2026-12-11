# 0001. Adopt a TypeScript monorepo with Next.js, NestJS, and Supabase Postgres

**Date**: 2026-12-08
**Status**: Accepted

## Summary

This decides the tools the movie app is built with and how its parts fit together. It is one TypeScript code base (a monorepo, meaning several apps in one repository). It holds a Next.js web app on Vercel and a NestJS API plus a background worker on Railway. Both use Supabase for the database (Postgres with vector search) and for sign in. Recommendations and vibe search use Google Gemini, and movie data comes from TMDB. Every later feature builds on this layout, so the scaffold comes first.

## Decision

**Chosen option**: Option 2: TypeScript monorepo, Next.js web plus NestJS API, Supabase Postgres and Auth

Build a pnpm and Turborepo monorepo with a Next.js App Router web app (Vercel) and a NestJS API with a separate BullMQ worker process (Railway). Both sit on Supabase Postgres (pgvector) and Supabase Auth in the EU region (Frankfurt). Gemini handles the AI work and TMDB is the catalog source.

**Implementation skills**: `supabase` (`supabase/agent-skills`, `.agents/skills/supabase/`) · `supabase-postgres-best-practices` (`supabase/agent-skills`, `.agents/skills/supabase-postgres-best-practices/`) · `vercel-react-best-practices` (`vercel-labs/agent-skills`, `.agents/skills/vercel-react-best-practices/`) · `nestjs-best-practices` (`Kadajett/agent-nestjs-skills`, `.agents/skills/nestjs-best-practices/`) · `turborepo` (`vercel/turborepo`, `.agents/skills/turborepo/`) · `use-railway` (`railwayapp/railway-skills`, `.agents/skills/use-railway/`) · `sentry-nextjs-sdk` (`getsentry/sentry-agent-skills`, `.agents/skills/sentry-nextjs-sdk/`) · `resend` (`resend/resend-skills`, `.agents/skills/resend/`) · `tanstack-query` (`tanstack-skills/tanstack-skills`, `.agents/skills/tanstack-query/`) · `gemini-api-dev` (Gemini API plugin). Run Drizzle Kit's built in skills command once `drizzle-kit` is installed.

## Proposed stack

| Layer | Choice | Reason |
|---|---|---|
| Language | TypeScript (strict) on Node.js 24 LTS | One language for UI, API, jobs, and AI calls; a solo builder keeps one toolchain. |
| Repo shape | pnpm workspaces + Turborepo | Fast installs, cached and ordered tasks (generate the API client before the web build). |
| Web framework | Next.js (current stable, App Router) | Server rendering for the public SEO pages, React for the swipe and feed UI. |
| API framework | NestJS (v11 or later) on Express | Structured modules, guards, and DI give the API a clear boundary as it grows. |
| API contract | REST + OpenAPI from `@nestjs/swagger` (CLI plugin), `class-validator` / `class-transformer` DTOs | Nest's default validation; OpenAPI is generated from the controllers, so it never drifts by hand. |
| API client | `openapi-typescript` (types) + `openapi-fetch` (client) in `packages/api-client` | A light typed client with no runtime codegen bloat; also works for a future mobile app. |
| Client data | TanStack Query via `openapi-react-query`; server components call `openapi-fetch` directly | Caching and mutations for the feed and watchlist; plain server fetches for the SEO pages. |
| Styling and components | Tailwind CSS v4 + shadcn/ui (Radix primitives) | Accessible base components you own; the visual language itself is decided in feature 4. |
| Primary DB | Supabase Postgres with `pgvector` | Relational data and vibe search embeddings in one database. |
| DB access | Drizzle ORM (`postgres.js` driver) + Drizzle Kit migrations, schema in `packages/db` | SQL first, typed, native pgvector support; connects via Supavisor Session Pooler (`:5432`, IPv4 safe) with TLS and `max: 5` per process. |
| DB environments | Supabase CLI local stack (Docker) + local Redis (`docker-compose.yml`) for dev; hosted Supabase (Frankfurt) for prod; separate dev project or branching for previews | Migrations and Redis jobs are tested locally, and preview deploys never touch production data. |
| Auth | Supabase Auth (`ES256` asymmetric keys): email + password and Google OAuth | Same vendor as the DB; web signs in via `@supabase/ssr`, API verifies the JWT against JWKS. |
| Auth email | Resend (pinned to EU region) as custom SMTP for Supabase Auth | The built in Supabase mailer is rate limited and not for production. |
| Background jobs | BullMQ via `@nestjs/bullmq`, run in a separate `worker` process (`WorkerModule`) | Catalog refresh, embeddings, CSV import, and LLM batches with retries, never blocking HTTP requests. |
| Cache and rate limits | Redis (Railway Redis, `noeviction`) with two `ioredis` clients: BullMQ (`maxRetriesPerRequest: null`) and fail fast API cache + `@nest-lab/throttler-storage-redis` | Separates queue durability from HTTP cache timeouts; user facing job status lives in Postgres. |
| Movie catalog | TMDB API (metadata, images, cast, regional watch providers) | Free with attribution, and streaming availability comes from the same source. |
| AI text | Google Gemini Flash tier via the official `@google/genai` SDK | Low cost per call, structured JSON output for picks and reasons. |
| Embeddings | Gemini embedding model, stored in `pgvector` | Same vendor as the LLM, used for vibe search similarity. |
| Recommendation approach | LLM generated picks from the user's taste profile, each resolved against TMDB before it is shown | Simple to build first; guardrails below stop invented titles. |
| Web hosting | Vercel, functions pinned to `fra1` | First party Next.js hosting, next to the database. |
| API and worker hosting | Railway (EU region): services `api`, `worker`, `redis` | Always on containers suit a long running Nest server and queue workers. |
| Error monitoring | Sentry (web and API) | Free tier, source maps, performance traces; set up in feature 14. |
| Product analytics | PostHog (EU cloud) | Free tier, EU data residency; events and cookie consent designed in feature 14. |
| Logging | `nestjs-pino` structured JSON logs (API and worker) | Searchable logs in Railway from day one. |
| CI | GitHub Actions: install, build, typecheck, OpenAPI drift check | Catches a broken build or a stale API client before deploy. |

### Architecture

```mermaid
flowchart LR
  B["Browser (mobile and desktop)"] --> W["apps/web: Next.js on Vercel fra1"]
  B -- "sign in" --> SA["Supabase Auth"]
  W -- "REST + Bearer JWT" --> A["apps/api: NestJS on Railway"]
  A --> PG[("Supabase Postgres + pgvector")]
  A --> R[("Redis")]
  A -- "enqueue" --> R
  R --> K["worker: NestJS BullMQ processors"]
  K --> PG
  A --> T["TMDB API"]
  K --> T
  A --> G["Gemini API"]
  K --> G
  A -- "verify JWT via JWKS" --> SA
  SA -- "SMTP" --> RS["Resend"]
```

### Repository layout

```
apps/
  web/            Next.js App Router (UI, SEO pages, /auth/callback, /auth/confirm, middleware.ts; local :3000)
  api/            NestJS: src/main.ts (ApiModule HTTP; local :3001), src/worker.ts (WorkerModule BullMQ), src/openapi.ts (spec dump), src/app.config.ts (shared configureApp)
packages/
  db/             Drizzle schema, postgres.js client factory, migrations (drizzle/)
  api-client/     generated openapi types + openapi-fetch client (createPublicClient, createAuthedClient) + react query helpers
  tsconfig/       shared tsconfig bases
supabase/         Supabase CLI config (local stack, ES256 auth keys, OAuth providers, SMTP settings)
docker-compose.yml (local Redis :6379), .nvmrc (Node 24), turbo.json, pnpm-workspace.yaml, .github/workflows/ci.yml
```

### Cross cutting rules the build must honor

- **Data access, pooling, and migrations.** The web app uses Supabase only for auth (session cookies via `@supabase/ssr`). It never queries app tables directly. Every app table in `public` calls Drizzle `.enableRLS()` with no policies (deny by default on PostgREST), and CI asserts `relrowsecurity = true` on all `public` tables. The API and worker connect with `postgres.js` via Supavisor Session Pooler (`:5432`, IPv4 safe, TLS) capped at `max: 5` connections per process. Drizzle Kit owns migrations with `schemaFilter: ["public"]` and `extensions` on the search path for `pgvector`. Migrations run via Railway `preDeployCommand` on `api`, never on app boot.
- **Auth handoff, callbacks, and user lifecycle.** Configure `ES256` asymmetric JWT signing in `supabase/config.toml` and production, with a short access token TTL (5 to 15 minutes). `apps/web` owns `/auth/callback` (`exchangeCodeForSession`) and `/auth/confirm` (`verifyOtp`) as Next.js Route Handlers (validating `next` redirects), and refreshes SSR cookies in `middleware.ts` via `getUser()`. `packages/api-client` exposes `createPublicClient()` (no cookies, safe for cached SEO pages) and `createAuthedClient({ getAccessToken })` (injecting the token via `openapi-fetch` middleware, usable on mobile too). A global Nest guard verifies `Authorization: Bearer` against `${SUPABASE_URL}/auth/v1/.well-known/jwks.json` using `jose`, checking `issuer: ${SUPABASE_URL}/auth/v1` and `audience: "authenticated"`. Routes opt out with `@Public()`. App `users` rows upsert lazily on first authenticated call; write and AI routes verify the `users` row still exists (closing the stateless JWT window after deletion). Account deletion removes app rows before calling `auth.admin.deleteUser()` with `SUPABASE_SERVICE_ROLE_KEY`.
- **API contract, versioning, and module format.** `src/main.ts` and `src/openapi.ts` share `configureApp()` (`/v1` prefix, `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })`, global error DTO). `main.ts` sets `app.set('trust proxy', 1)` for Railway's proxy and allows comma separated or regex preview origins in `WEB_ORIGIN` for CORS. Add `@Public()` `GET /v1/health` checking DB and Redis. `src/openapi.ts` boots with a metadata or mock module (no live DB, Redis, or runtime env checks) so OpenAPI generation runs cleanly in CI. Vercel builds `apps/web` from the committed `packages/api-client` without running `api#openapi`, while CI runs `api#openapi` → `api-client#generate` and fails on diff. Compile `apps/api` with `nest build` (`tsc`, CJS) and ship `packages/*` with explicit `exports` (dual or ESM via `tsup` or Next `transpilePackages`). Declare env passthrough in `turbo.json`.
- **Two processes, one codebase, safe Redis.** Split `ApiModule` (HTTP controllers plus `BullModule.registerQueue` producers) from `WorkerModule` (`@Processor` consumers plus `enableShutdownHooks()`), so the HTTP server never consumes jobs. Configure Redis with `noeviction`, cap BullMQ `removeOnComplete` and `removeOnFail`, put strict TTLs on every cache key, and use two `ioredis` clients (`maxRetriesPerRequest: null` for BullMQ; fail fast for API cache and `@nest-lab/throttler-storage-redis`). Persist user facing job status (CSV imports, recommendation batches) in Postgres so Redis restarts never lose user visible state.
- **LLM guardrails.** Every Gemini call uses structured JSON output with a schema and a timeout. Every recommended title is resolved to a TMDB id (cache first, then TMDB search), and unresolved picks are dropped, never shown. Reasons are cached per user and movie in Postgres. Generation runs in the worker, and the feed reads cached results. Per user rate limits sit on every AI triggering route. Feature specs 7 and 11 set the exact prompts and budgets.
- **TMDB and images.** All TMDB calls go through one API module with Redis response caching (respecting Watch Provider refresh TTLs) and a Redis backed request limiter shared by `api` and `worker`. Images load from the TMDB image CDN by path (`images: { unoptimized: true }` or a TMDB size prefix loader in Next.js so Vercel Hobby image quotas are not exhausted). TMDB attribution must appear in the app (feature 14 legal pages and footer).
- **Region and data residency.** Supabase (`eu-central-1`, AWS Frankfurt), Vercel functions (`fra1`, AWS Frankfurt), Railway (`europe-west4`, GCP Amsterdam), Resend (EU), PostHog (EU cloud). Because Railway sits across a cloud hop (~8 to 15ms RTT to Frankfurt), avoid sequential N+1 DB queries in NestJS. Default Gemini API and TMDB process requests in the US; disclose those transfers in feature 14 (or move Gemini to Vertex AI EU later).
- **Secrets.** Kept in Vercel and Railway env settings and in local `.env` files (gitignored). `.env.example` files list every key. Sentry and PostHog env vars are optional until feature 14. `SUPABASE_SERVICE_ROLE_KEY` lives only in `apps/api`, never in `apps/web`.

### Configuration required

- `apps/web`: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (or publishable key), `NEXT_PUBLIC_API_URL`, and optional until feature 14: `NEXT_PUBLIC_SENTRY_DSN`, `NEXT_PUBLIC_POSTHOG_KEY`, `NEXT_PUBLIC_POSTHOG_HOST`
- `apps/api` (api and worker): `DATABASE_URL` (Supavisor Session Pooler `:5432` with TLS), `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (api only, for admin user deletion), `REDIS_URL`, `TMDB_API_TOKEN` (v4 read access token), `GEMINI_API_KEY`, `WEB_ORIGIN` (comma separated origins or preview regex), `PORT` (default `3001`), and optional until feature 14: `SENTRY_DSN`
- Supabase project settings: `ES256` JWT signing keys, 5 to 15m access token TTL, Google OAuth client id and secret, Resend EU SMTP credentials, site URL and `/auth/callback` plus `/auth/confirm` redirect URLs for local, preview, and production

## Consequences

**Positive**:
- One language and one repo; types flow from DB schema to API DTOs to the generated web client.
- A clean API boundary works for a future mobile app and for public share links without rework.
- Slow work (catalog sync, CSV import, LLM batches) never blocks user requests.
- Core user data stays in the EU, keeping latency low and GDPR handling straightforward.
- Local dev and preview cost stays near zero, with Railway starter usage about \$5 to \$20 a month before public launch.

**Negative / tradeoffs**:
- Two deployables plus a worker and Redis on two hosts means more moving parts, env sets, and deploy steps than a single Next.js app.
- NestJS plus OpenAPI codegen adds ceremony (DTO classes, decorators, a regenerate step) for each endpoint.
- RLS is bypassed by the API's direct pooler connection, so authorization correctness rests entirely on API code and its tests.
- LLM generated picks cost more per feed refresh than retrieval based ranking and can invent titles. The TMDB resolve step removes those but may return fewer picks than asked for.
- A real public launch exceeds the \$0 to \$25 a month target: Supabase Free pauses after 7 idle days and lacks backups, so production needs Supabase Pro (\$25/mo) plus Railway (\$5 to \$20/mo), landing around \$30 to \$45 a month.
- Railway EU West (GCP Amsterdam) sits a ~8 to 15ms network hop from Supabase (AWS Frankfurt), so sequential N+1 queries hurt more than inside one cloud.
- TMDB free terms and Vercel Hobby forbid commercial use; monetization (deferred) requires upgrading Vercel and obtaining a commercial TMDB agreement.
- Default Gemini API and TMDB send requests to the US, which must be disclosed in feature 14's privacy policy (or replaced with Vertex AI EU later).

**Neutral**:
- Feature 2 (coding standards and tooling) adds lint, format, and pre commit hooks on top of this scaffold; testing framework choice is set by `/test` preferences.
- Feature 3 (data model) defines the tables; this spec only fixes Drizzle, pgvector, and the RLS deny by default rule.
- Sentry and PostHog are chosen here, wired in feature 14.

## Follow-up

- [ ] Initialize a git repository (none exists yet) and push to GitHub so CI and Vercel and Railway deploys can hook in.
- [ ] Scaffold the monorepo as feature 1's build step (`/develop stack and architecture`): it must boot locally (`supabase start`, `docker compose up -d`, `pnpm dev`) and pass `pnpm build`.
- [ ] Register a TMDB API account and a Gemini API key; create the Supabase prod project in Frankfurt (plus a dev project or branching for previews) and a Railway project in EU West.
- [ ] Connect the MCP servers you chose in your agent's MCP settings: Supabase, shadcn, Vercel, Railway (Sentry, PostHog, Resend later with feature 14 and auth emails).
- [ ] Root `AGENTS.md` should capture the stack, the cross cutting rules above, and an `## Agent skills` section listing the installed skills (via `/audit`, feature 2). Area conventions (auth guard, worker jobs) belong in nested `apps/api/src/<area>/AGENTS.md` files.
- [ ] Note on two skill installs that did not land: `sickn33/bullmq-specialist` failed to clone and `shadcn-labs/skills` had no `shadcn` skill; install alternatives later if needed.
- [ ] Revisit the recommendation approach (move toward pgvector candidates plus LLM rerank) if Gemini cost per active user or unresolved pick rates climb; decide in feature 7's spec.

## Rationale

Reasoning and options: see [rationale.md](rationale.md).
