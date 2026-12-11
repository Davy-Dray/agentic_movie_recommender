# Database Package (`packages/db`)

## Overview

Shared Drizzle ORM schema, `postgres.js` database client factory, and Drizzle Kit migration setup consumed by `apps/api` and the BullMQ worker. Built as dual ESM and CJS via `tsup`.

## Key files

| File | Owns |
|---|---|
| `drizzle.config.ts` | Drizzle Kit config (`schemaFilter: ["public"]`, migrations in `drizzle/`) |
| `src/client.ts` | `postgres.js` connection factory (`max: 5` per process, TLS for non local URLs) |
| `src/schema/index.ts` | Drizzle table definitions (populated in feature 3) |
| `src/index.ts` | Public package exports |

## Commands

```bash
pnpm --filter @movie-app/db build
pnpm --filter @movie-app/db typecheck
pnpm --filter @movie-app/db generate
pnpm --filter @movie-app/db migrate
```

## Conventions

- Inherits root `AGENTS.md` rules (strict TypeScript, named exports only).
- Every application table in `public` calls `.enableRLS()` with no PostgREST policies (deny by default; API connects via Supavisor Session Pooler `:5432`).
- Keep `schemaFilter: ["public"]` so Drizzle Kit never touches Supabase's `auth` or `storage` schemas.

## Gotchas

- Ship both `"main"` / `"types"` and `"exports"` in `package.json` so NestJS CommonJS builds and Next.js ESM builds both resolve `@movie-app/db`.
- Migrations run via Railway `preDeployCommand` on `apps/api`, never inside app boot code.

## Related specs

- [0001. Stack and architecture](../../docs/specs/0001-stack-architecture/index.md)

_Drafted by /audit from the repo, worth a quick human pass. Edit freely: once a line stops matching this draft, later runs treat it as curated and will flag rather than overwrite it._
