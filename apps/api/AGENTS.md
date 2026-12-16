# API and Worker (`apps/api`)

## Overview

NestJS v11 backend deployed to Railway (EU West) as two separate processes from one codebase: `ApiModule` (`src/main.ts`, HTTP REST API on `:3001`) and `WorkerModule` (`src/worker.ts`, BullMQ job consumers).

## Key files

| File | Owns |
|---|---|
| `src/main.ts` | HTTP server boot (`initBackendSentry("api")`, `trust proxy`, CORS, `configureApp(app, { onServerError })`, shutdown hooks) |
| `src/worker.ts` | Standalone BullMQ worker boot (`initBackendSentry("worker")`, `WorkerModule`, shutdown hooks) |
| `src/openapi.ts` | Mock booted OpenAPI spec generator writing `apps/api/openapi.json` (never imports Sentry or PostHog) |
| `src/app.config.ts` | Shared `configureApp()` (`/v1` prefix, strict `ValidationPipe`, global error filter with optional `onServerError` hook) |
| `src/infrastructure/database/database.module.ts` | Drizzle `DB_CONNECTION` provider with graceful close |
| `src/infrastructure/redis/redis.module.ts` | Dual `ioredis` clients (`REDIS_CACHE_CLIENT` fail fast, `REDIS_BULLMQ_CLIENT` durable) |
| `src/health/health.controller.ts` | `@Public() @SkipThrottle() GET /v1/health` checking Postgres and Redis |
| `src/auth/` | Global guard pipeline: `SupabaseJwtGuard` (`ES256` JWKS via `jose` v4), `UserThrottlerGuard`, and `ActiveUserGuard` (`purged_user:` tombstone + lazy `public.users` upsert) |
| `src/account/` | `/v1/me` REST endpoints (`GET`, `PATCH`, `DELETE`, `POST /restore`) and `WorkerModule` daily `account-purge` BullMQ processor |
| `src/catalog/` | `CatalogCoreModule` (native `fetch` TMDB client, shared Redis rate limiter, single flight lock, `CatalogRepository`, `CatalogService`), `CatalogHttpModule` (`/v1/genres`, `/v1/movies/sitemap`, `/v1/movies/*`), `CatalogSyncModule` (`catalog-sync` BullMQ worker), and `seed-catalog.cli.ts` |
| `src/recommendations/` | `RecommendationsCoreModule` (`FOR UPDATE` trigger serialization, 5/day UTC quota, swipe/feed/job services), `RecommendationsHttpModule` (`/v1/onboarding/*`, `/v1/recommendations/*`, `/v1/jobs/:jobId`), and `RecommendationsWorkerModule` (`@google/genai` `interactions.create` + `recommendation-refresh` BullMQ processor) |
| `src/imports/` | `ImportsCoreModule` (RFC 4180 Letterboxd CSV parser, `FOR UPDATE` 5/day UTC quota, `ImportsService`), `ImportsHttpModule` (`/v1/imports/letterboxd`, `/v1/imports/letterboxd/latest`, `MulterExceptionFilter`), and `ImportsWorkerModule` (`letterboxd-import` BullMQ processor) |
| `src/library/` | `LibraryModule` (`/v1/library/movies`, `GET`/`PUT`/`DELETE /v1/library/movies/:movieId`) backed by `user_movies` with deterministic sorting, live tab counts, pagination, and per movie status + active AI pick reason |
| `src/vibes/` | `VibesModule` (`POST /v1/vibes/search`, `GET /v1/vibes/history`, public `GET /v1/vibes/curated` and `GET /v1/vibes/curated/:slug`, `GET /v1/vibes/:id`) using synchronous `@google/genai` Flash + parallel catalog resolution, 24h Redis candidate cache, 10/day UTC quota, 8 collection `curated-vibes.manifest.ts`, and `seed-vibes.cli.ts` |
| `src/shares/` | `SharesModule` (`POST`/`GET /v1/shares`, `DELETE /v1/shares/:id`, public `GET /v1/shares/public/:slug`) backed by `share_links` with active link reuse, 50 link cap, and zero PII public hydration |
| `src/common/audit/audit-logger.service.ts` | Structured redacted `nestjs-pino` security audit logs (`audit: true`, including `account.analytics_consent_updated`) |
| `src/common/analytics/` | `AnalyticsModule` and `AnalyticsService` wrapping `posthog-node` EU with fresh Postgres `analytics_consent` gate, error listener, and 3s shutdown timeout |
| `src/common/sentry/sentry.bootstrap.ts` | `@sentry/nestjs` v11 bootstrap (`initBackendSentry`, `captureApiServerError`, `reportTerminalWorkerFailure`, `beforeSend` and `beforeSendSpan` PII scrubbers) |
| `src/infrastructure/supabase/supabase-admin.service.ts` | Isolated `SUPABASE_SERVICE_ROLE_KEY` client for `auth.admin.deleteUser()` |

## Commands

```bash
pnpm --filter @movie-app/api dev
pnpm --filter @movie-app/api dev:worker
pnpm --filter @movie-app/api build
pnpm --filter @movie-app/api typecheck
pnpm --filter @movie-app/api openapi
pnpm --filter @movie-app/api seed:catalog
pnpm --filter @movie-app/api seed:vibes
```

## Conventions

- Inherits root `AGENTS.md` rules (Clean Architecture boundaries, folder by feature, strict TypeScript, documented OpenAPI DTOs).
- Keep `ApiModule` (HTTP controllers + BullMQ producers) strictly separated from `WorkerModule` (`@Processor` consumers) so the HTTP server never executes background jobs.
- Every route uses DTOs validated by `class-validator` and exposed through `@nestjs/swagger`; run `pnpm openapi:generate` whenever endpoints or DTOs change.
- Verify Supabase `ES256` JWTs against JWKS globally (`SupabaseJwtGuard` -> `UserThrottlerGuard` -> `ActiveUserGuard`); mark public routes with `@Public()`, optional Bearer public routes with `@Public() @OptionalAuth()` (stays IP throttled), and soft delete aware routes with `@AllowSoftDeleted()`.
- Throw `HttpException` payloads with a machine readable `code` field (preserved by `GlobalHttpExceptionFilter` in `ErrorResponseDto`).

## Gotchas

- `src/openapi.ts` must never require live Postgres, Redis, or runtime env vars so OpenAPI drift checks work cleanly in CI.
- Railway sits ~8 to 15ms from Frankfurt Supabase; avoid sequential N+1 database queries.
- Never run database migrations on app boot; Railway runs them via `preDeployCommand`.
- Keep `jose` on v4 (`^4.15.9`, CJS+ESM) while `apps/api` compiles to CommonJS (`nest build`); `ConfigModule` loads `[".env.local", ".env", "apps/api/.env"]`.
- Never run NestJS entrypoints (`worker.ts`, `seed-catalog.cli.ts`) with `tsx` (`esbuild` omits `emitDecoratorMetadata`); always run via `nest start --watch --entryFile ...` or `nest build && node dist/...`.
- Pass `maxRetries: 0` on `@google/genai` `interactions.create(...)` so SDK retries never stack on top of BullMQ retries; primary `gemini-3.8-flash` falls back to `gemini-3.5-flash-lite` on `503`/`429`/timeout.
- Pass `onServerError` into `configureApp()` only from `src/main.ts` so `src/app.config.ts` and `src/openapi.ts` never import `@sentry/nestjs`; `GlobalHttpExceptionFilter` ignores 4xx errors and reports unexpected 5xx errors only.

## Agent skills

- [nestjs-best-practices](../../.agents/skills/nestjs-best-practices/): `Kadajett/agent-nestjs-skills`, NestJS modules, dependency injection, guards, and testing patterns

## Related specs

- [0001. Stack and architecture](../../docs/specs/0001-stack-architecture/index.md)
- [0004. Implement user authentication and account management](../../docs/specs/0004-user-auth-account-management/index.md)
- [0005. Sync and cache the TMDB movie catalog locally](../../docs/specs/0005-movie-catalog-sync/index.md)
- [0006. Build swipe onboarding and personalized AI recommendation feed](../../docs/specs/0006-swipe-onboarding-personalized-feed/index.md)
- [0007. Import Letterboxd ratings CSV into taste profiles and feed](../../docs/specs/0007-letterboxd-csv-import/index.md)
- [0008. Watchlist, watched, and dismiss actions](../../docs/specs/0008-watchlist-watched-dismiss-actions/index.md)
- [0009. Movie detail page](../../docs/specs/0009-movie-detail-page/index.md)
- [0010. Natural language vibe search](../../docs/specs/0010-vibe-search/index.md)
- [0011. Shareable vibe and watchlist links](../../docs/specs/0011-shareable-vibe-watchlist-links/index.md)
- [0012. Public SEO movie and curated vibe pages](../../docs/specs/0012-public-seo-curated-vibes/index.md)
- [0013. Product analytics, error monitoring, and legal pages](../../docs/specs/0013-analytics-error-monitoring-legal/index.md)

_Drafted by /audit from the repo, worth a quick human pass. Edit freely: once a line stops matching this draft, later runs treat it as curated and will flag rather than overwrite it._
