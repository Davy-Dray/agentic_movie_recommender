# 0001. Stack and architecture: decision record

## Context

> ⚠️ Premise note: Two of your picks head toward known failure patterns, so they are raised here even though you chose them knowingly. (1) A separate API service for a solo builder is the early stage of *premature service splitting*. It doubles deploys, env config, and auth plumbing before any bottleneck or team boundary asks for it. It is kept here because it is only two services and the API boundary has real value later (a mobile client, public share links). Revisit it if the plumbing slows you down. (2) *Pure LLM recommendations* invent titles and cost money on every refresh. The spec keeps your choice but makes TMDB resolution, structured output, caching, and worker side generation mandatory guardrails.

The product is a public consumer web app for movie fans on mobile and desktop browsers. It needs personalized recommendations with reasons, natural language vibe search, a watchlist, Letterboxd CSV import, shareable public links, and search indexable public pages. The repo is empty, with no code, no git, and no `AGENTS.md`. Every later feature builds on the structure chosen here.

Forces:
- **Team and operations**: a solo builder or tiny team, so managed services and few moving parts matter more than raw control.
- **Budget**: about \$0 to \$25 a month at launch, scaling with usage, so free tiers and pay as you go pricing matter.
- **Workload shape**: mostly relational data (users, signals, watchlists) plus vector similarity for vibe search. Slow external work (TMDB sync, LLM calls, CSV parsing) must not block requests.
- **Discovery**: public pages need server rendering and SEO metadata.
- **AI cost**: per query AI cost must stay bounded (scope feature 11).
- **Compliance**: a public consumer app with accounts, built from the EU, falls under GDPR. Users must be able to delete their data (scope feature 5), and data should stay in one EU region.
- **Language**: TypeScript end to end, chosen by you.

## Options considered

### Option 1: Single Next.js full stack app on Supabase

UI, API (route handlers and server actions), and jobs in one Next.js app on Vercel, with a hosted queue or cron for background work.

**Pros**:
- Fewest moving parts: one deploy, one env set, one host.
- Fastest path to the first end to end slice.

**Cons**:
- Serverless limits (timeouts, cold starts, no persistent workers) fit badly with CSV import and LLM batch jobs, so you need an extra hosted job vendor.
- No standalone API for a future mobile client or third party use.

### Option 2: TypeScript monorepo, Next.js web plus NestJS API, Supabase Postgres and Auth (chosen)

A pnpm and Turborepo monorepo. Next.js on Vercel handles UI and SEO. A NestJS REST API with OpenAPI and a separate BullMQ worker run on Railway. Supabase Postgres (pgvector) and Supabase Auth sit underneath.

**Pros**:
- Clear API boundary with a generated typed client, reusable by mobile later.
- Real long running workers with retries for slow jobs.
- One database for relational and vector data; auth from the same vendor.

**Cons**:
- Two hosts, Redis, and a worker are more operations work for one person.
- NestJS and OpenAPI codegen add boilerplate per endpoint.

### Option 3: Python API (FastAPI) plus Next.js web

A FastAPI backend for the recommendation and AI logic, with a separate Next.js frontend.

**Pros**:
- The strongest ML and data science ecosystem if recommendations move toward trained models.

**Cons**:
- Two languages, two toolchains, and no shared types, which works against your TypeScript end to end preference.

### Option 4: Next.js frontend with Supabase as the whole backend (BaaS only)

Next.js talks straight to Supabase (PostgREST with RLS, Edge Functions, pg_cron) with no custom API server.

**Pros**:
- Very little backend code; RLS gives authorization at the DB layer.

**Cons**:
- Business logic is spread across RLS policies, SQL, and Deno edge functions, which are hard to test and debug.
- Edge function limits fit badly with long LLM and import jobs.

## Rationale

Option 2 fits the workload. Long running jobs (CSV import, catalog sync, LLM batches) need real workers, and Options 1 and 4 can only get those by adding a job vendor or fighting function time limits. Postgres with pgvector covers both relational data and vibe search in one store. That keeps the store count at one, which matters most for a solo operator. Supabase supplies that database plus auth with EU hosting; free tiers cover dev and early testing, though a real public launch will need Supabase Pro (\$25/mo) plus Railway (\$5 to \$20/mo) so the database never pauses and has backups.

You chose a separate NestJS API over a monolith. Option 1 is simpler on day 1, and the architecture default for a team this size is a monolith. Option 2 still works, but you consciously accept the tradeoff: more deploy and auth plumbing, plus an ~8 to 15ms cross cloud hop between Railway (Amsterdam) and Supabase (Frankfurt), in exchange for a clean, documented boundary that a mobile app or public links can reuse without a rewrite (day 730). Hosting `apps/web` on Railway alongside `api` and `worker` is a simpler alternative if Vercel Hobby's commercial restriction or preview CORS ever become friction. The monorepo, shared Drizzle schema, and generated OpenAPI client keep the day to day cost low: one language, types end to end, and one `pnpm build`.

You also chose pure LLM recommendations over the hybrid approach (pgvector candidates plus LLM rerank), which would have been the safer default for cost and accuracy. It is accepted for speed of the first slice. The guardrails in `index.md` keep it honest: every title resolved against TMDB, structured output, cached reasons, worker generation, and rate limits. The pgvector setup already in place makes moving to the hybrid approach a small change if cost or accuracy demands it.

### Decisions settled without a question (recommended picks)

- **Node.js 24 LTS** over Node 22: the current active LTS line with the longest support window.
- **JWT verification via `ES256` JWKS with `jose`** over `HS256` or a shared JWT secret: asymmetric keys mean the API holds no signing secret, key rotation needs no API redeploy, and a 5 to 15m TTL plus a `users` existence check on write and AI routes limits stale tokens after deletion.
- **Supavisor Session Pooler (`:5432`) with `postgres.js` (`max: 5`)** over direct IPv6 connections: works reliably from IPv4 containers and keeps `api` plus `worker` inside Supabase's connection cap.
- **API only data access with RLS deny by default** over web side Supabase queries: one authorization path in testable Nest code, with the public PostgREST surface closed off and verified in CI.
- **Drizzle Kit owns migrations via Railway `preDeployCommand`** over Supabase CLI SQL migrations or boot time migrations: one source of truth beside the TypeScript schema, applied once per deploy rather than racing across instances. Supabase CLI is used only for the local stack and auth config.
- **REST under `/v1`** with shared `configureApp()`, mock booted `src/openapi.ts`, and a CI drift check: Vercel builds `apps/web` from committed `packages/api-client` without needing live DB or Redis.
- **Split `ApiModule` and `WorkerModule`** in the same Nest app over one shared module: shared business code without the HTTP server accidentally consuming queue jobs.
- **Two `ioredis` clients and Postgres job status** over one shared client: BullMQ keeps `noeviction` and `maxRetriesPerRequest: null`, while API cache and throttling fail fast; user visible job state survives Redis restarts.
- **GitHub Actions** for CI: free for this size and native to the GitHub hosted repo that Vercel and Railway deploy from.
- **`nestjs-pino`** for structured logs over Nest's default logger: JSON logs that Railway's log search can filter.
- **TMDB images served from TMDB's CDN (`unoptimized: true` or size loader)** rather than Vercel image optimization or object storage: avoids Vercel Hobby image limits and needs no file storage layer yet.
