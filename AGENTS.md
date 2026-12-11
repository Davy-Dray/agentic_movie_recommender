# Movie Recommendation App

## Stack

- **Language / Runtime**: TypeScript (strict, `noUncheckedIndexedAccess: true`) on Node.js 24 LTS
- **Monorepo / Task runner**: pnpm 11 workspaces + Turborepo (`turbo.json`)
- **Platform**: Supabase Postgres (`pgvector`) + Supabase Auth (`ES256`) in Frankfurt (`eu-central-1`), Redis (`noeviction`), Google Gemini (`@google/genai`), TMDB API
- **Hosting**: Vercel (`fra1`) for web, Railway (EU West) for API, BullMQ worker, and Redis
- **Package manager**: pnpm (`pnpm@11.20.0`)

## Build approach

**Tracer Bullet**: vertical slices, where each feature is built end to end through every layer and works for real.

## Commands

```bash
# Install
pnpm install

# Local services + dev servers
docker compose up -d && npx supabase start && pnpm dev

# Lint, format, build, and typecheck
pnpm check
pnpm build
pnpm typecheck

# Regenerate OpenAPI spec and typed web client
pnpm openapi:generate
```

## Tooling

- **Linting and formatting**: Biome across all workspaces (`biome.json`, `pnpm check`).
- **Pre commit checks**: Husky + `lint-staged` running lint, format, and typecheck on every commit.
- **Testing gate**: typecheck + `/check verify` for now (add a unit and integration test runner later when Slice 1 logic lands).
- **CI**: `.github/workflows/ci.yml` runs install, Biome check, typecheck, build, OpenAPI drift check, and a `pgvector` Postgres job running Drizzle migrations plus `check:rls`.

## Git

- integration: on
- branch prefix: feat/
- commit: per-milestone

## Specs

Stored in `docs/specs/`. Format: `docs/specs/NNNN-<feature>/index.md`.

## Rules

- Follow Clean Architecture boundaries: keep domain logic free of framework, ORM, and HTTP imports; outer layers depend on inner layers via interfaces and plain DTOs.
- Organize code by feature (colocate routes, services, DTOs, and UI per feature).
- Use named exports only, except where Next.js requires default exports (pages, layouts, configs).
- Document public APIs with OpenAPI DTOs (`@nestjs/swagger`) and clear types on exported package functions.
- Meet WCAG AA accessibility on UI (color contrast, keyboard navigation, and ARIA labels).
- Design system: build all UI to `design.md` (Warm Cinema Editorial art direction and WCAG AA baseline); token values live in `apps/web/src/app/globals.css`.
- Keep data access strict: `apps/web` uses Supabase only for auth cookies; every `public` table enables RLS with no PostgREST policies; `SUPABASE_SERVICE_ROLE_KEY` lives only in `apps/api`.

## Agent skills

- [turborepo](.agents/skills/turborepo/): `vercel/turborepo`, monorepo task pipelines, caching, and filtering
- [supabase](.agents/skills/supabase/): `supabase/agent-skills`, Supabase Auth, SSR cookies, CLI, and local stack
- [supabase-postgres-best-practices](.agents/skills/supabase-postgres-best-practices/): `supabase/agent-skills`, Postgres schema, migrations, RLS, indexes, and pgvector
- [use-railway](.agents/skills/use-railway/): `railwayapp/railway-skills`, Railway services, env config, and deployments
- [resend](.agents/skills/resend/): `resend/resend-skills`, Resend EU transactional and auth SMTP email
- [gemini-api-dev](~/.gemini/config/plugins/gemini-api/skills/gemini-api-dev/): Gemini API plugin, structured JSON outputs and embeddings via `@google/genai`

MCP servers: Supabase (recommended), shadcn (recommended), Vercel (recommended), Railway (recommended)

## Context files

- [apps/web/AGENTS.md](apps/web/AGENTS.md): Next.js 15 App Router web app, Tailwind CSS v4, Supabase SSR auth callbacks, and TanStack Query
- [apps/api/AGENTS.md](apps/api/AGENTS.md): NestJS v11 HTTP API (`ApiModule`), BullMQ worker (`WorkerModule`), Redis, and OpenAPI generation
- [packages/db/AGENTS.md](packages/db/AGENTS.md): Drizzle ORM schema, `postgres.js` pooler client, and migrations
- [packages/api-client/AGENTS.md](packages/api-client/AGENTS.md): Generated OpenAPI types and typed `openapi-fetch` plus React Query clients
- [packages/tsconfig/AGENTS.md](packages/tsconfig/AGENTS.md): Shared strict TypeScript compiler configs

_Drafted by /audit from the repo, worth a quick human pass. Edit freely: once a line stops matching this draft, later runs treat it as curated and will flag rather than overwrite it._
