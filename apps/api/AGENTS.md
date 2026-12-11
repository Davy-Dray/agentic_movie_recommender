# API and Worker (`apps/api`)

## Overview

NestJS v11 backend deployed to Railway (EU West) as two separate processes from one codebase: `ApiModule` (`src/main.ts`, HTTP REST API on `:3001`) and `WorkerModule` (`src/worker.ts`, BullMQ job consumers).

## Key files

| File | Owns |
|---|---|
| `src/main.ts` | HTTP server boot (`trust proxy`, CORS, `configureApp()`, shutdown hooks) |
| `src/worker.ts` | Standalone BullMQ worker boot (`WorkerModule`, shutdown hooks) |
| `src/openapi.ts` | Mock booted OpenAPI spec generator writing `apps/api/openapi.json` |
| `src/app.config.ts` | Shared `configureApp()` (`/v1` prefix, strict `ValidationPipe`, global error filter) |
| `src/infrastructure/database/database.module.ts` | Drizzle `DB_CONNECTION` provider with graceful close |
| `src/infrastructure/redis/redis.module.ts` | Dual `ioredis` clients (`REDIS_CACHE_CLIENT` fail fast, `REDIS_BULLMQ_CLIENT` durable) |
| `src/health/health.controller.ts` | `@Public() GET /v1/health` checking Postgres and Redis |

## Commands

```bash
pnpm --filter @movie-app/api dev
pnpm --filter @movie-app/api dev:worker
pnpm --filter @movie-app/api build
pnpm --filter @movie-app/api typecheck
pnpm --filter @movie-app/api openapi
```

## Conventions

- Inherits root `AGENTS.md` rules (Clean Architecture boundaries, folder by feature, strict TypeScript, documented OpenAPI DTOs).
- Keep `ApiModule` (HTTP controllers + BullMQ producers) strictly separated from `WorkerModule` (`@Processor` consumers) so the HTTP server never executes background jobs.
- Every route uses DTOs validated by `class-validator` and exposed through `@nestjs/swagger`; run `pnpm openapi:generate` whenever endpoints or DTOs change.
- Verify Supabase `ES256` JWTs against JWKS globally; mark public routes explicitly with `@Public()`.

## Gotchas

- `src/openapi.ts` must never require live Postgres, Redis, or runtime env vars so OpenAPI drift checks work cleanly in CI.
- Railway sits ~8 to 15ms from Frankfurt Supabase; avoid sequential N+1 database queries.
- Never run database migrations on app boot; Railway runs them via `preDeployCommand`.

## Agent skills

- [nestjs-best-practices](../../.agents/skills/nestjs-best-practices/): `Kadajett/agent-nestjs-skills`, NestJS modules, dependency injection, guards, and testing patterns

## Related specs

- [0001. Stack and architecture](../../docs/specs/0001-stack-architecture/index.md)

_Drafted by /audit from the repo, worth a quick human pass. Edit freely: once a line stops matching this draft, later runs treat it as curated and will flag rather than overwrite it._
