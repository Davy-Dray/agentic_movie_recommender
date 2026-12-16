# Database Package (`packages/db`)

## Overview

Shared Drizzle ORM schema, `postgres.js` database client factory, and Drizzle Kit migration setup consumed by `apps/api` and the BullMQ worker. Built as dual ESM and CJS via `tsup`.

## Key files

| File | Owns |
|---|---|
| `drizzle.config.ts` | Drizzle Kit config (`schemaFilter: ["public"]`, migrations in `drizzle/`) |
| `src/client.ts` | `postgres.js` connection factory (`max: 5` per process, TLS for non local URLs) |
| `src/schema/` | Modular Drizzle schema (`enums`, `types`, `inferred-types`, `users`, `movies`, `interactions`, `recommendations`, `vibes`, `jobs`, `relations`, `index`) for all 15 tables and 6 enums |
| `src/check-rls.ts` | Verifies RLS enabled, zero PostgREST policies, and zero unindexed FK columns across `public` tables |
| `src/index.ts` | Single root `"."` export for `createDb`, `schema`, Drizzle query helpers (`and`, `asc`, `desc`, `eq`, `gte`, `inArray`, `isNotNull`, `isNull`, `sql`), JSONB interfaces, and `Entity` / `NewEntity` types |

## Commands

```bash
pnpm --filter @movie-app/db build
pnpm --filter @movie-app/db typecheck
pnpm --filter @movie-app/db generate
pnpm --filter @movie-app/db migrate
pnpm --filter @movie-app/db check:rls
```

## Conventions

- Inherits root `AGENTS.md` rules (strict TypeScript, named exports only).
- Every application table in `public` calls `.enableRLS()` with no PostgREST policies (deny by default; API connects via Supavisor Session Pooler `:5432`).
- Keep `schemaFilter: ["public"]` so Drizzle Kit never touches Supabase's `auth` or `storage` schemas.
- Every foreign key column must have a leading column non partial index (enforced by `check:rls` in CI).
- `users` uses a 30 day soft delete window (`deleted_at`, `purge_after`); active endpoints and public `share_links` queries must filter `users.deleted_at IS NULL`.

## Gotchas

- Ship both `"main"` / `"types"` and `"exports"` in `package.json` so NestJS CommonJS builds and Next.js ESM builds both resolve `@movie-app/db`.
- Migrations run via Railway `preDeployCommand` on `apps/api`, never inside app boot code.
- Drizzle Kit `0.31` requires explicit names on expression indexes, inline SQL literals in `check()` (no JS template parameters or semicolons), and `.op("vector_cosine_ops")` on HNSW indexes; `drizzle/` is excluded from Biome formatting.
- Pass JS `Date` values through typed Drizzle operators (`gte`, `eq`, etc.) rather than raw `sql` template interpolation so `postgres.js` receives serialized timestamps.

## Related specs

- [0001. Stack and architecture](../../docs/specs/0001-stack-architecture/index.md)
- [0002. Define core relational and vector data model](../../docs/specs/0002-data-model/index.md)
- [0013. Product analytics, error monitoring, and legal pages](../../docs/specs/0013-analytics-error-monitoring-legal/index.md)

_Drafted by /audit from the repo, worth a quick human pass. Edit freely: once a line stops matching this draft, later runs treat it as curated and will flag rather than overwrite it._
