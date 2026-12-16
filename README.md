# Reel

A personalized movie recommendation web app for film fans on mobile and desktop. Seed your taste by swiping through a starter deck or importing your Letterboxd CSV, then explore a personalized recommendation feed with clear AI explanations, natural language vibe search, regional streaming availability, and shareable watchlists.

## Features

- **Swipe onboarding & Letterboxd CSV import**: Rate films on a tactile mobile and desktop swipe deck or upload your Letterboxd `ratings.csv` / `diary.csv` to seed your taste profile.
- **Personalized AI feed**: Background-generated movie picks with concise, tailored reasons grounded in TMDB catalog resolution.
- **Natural language vibe search**: Describe a mood, setting, or feeling to get ranked picks with custom reasons, starter vibe chips, seen-film filtering, and recent search history.
- **Watchlist & feedback actions**: Optimistic Watchlist, Watched, and Dismiss controls with Undo toasts and a filterable `/watchlist` library.
- **Movie detail pages**: Synopsis, cast, runtime, release year, AI pick reason, and regional streaming availability switcher (`/movies/[slug]`).
- **Shareable links & public SEO discovery**: Create and revoke read-only public links (`/s/[slug]`) for watchlists and vibe results, plus search-indexable movie pages and curated vibe collections (`/vibes`, `/vibes/[slug]`).
- **Privacy-first launch readiness**: Strict opt-in PostHog EU product analytics (web + consent-gated BullMQ workers), Sentry error monitoring with PII scrubbing across web/API/workers, 30-day soft-delete account recovery, and public `/privacy`, `/terms`, and `/cookies` pages.

## Architecture & Tech Stack

- **Monorepo**: pnpm 11 workspaces + Turborepo (`TypeScript` strict, Node.js 24 LTS)
- **Web (`apps/web`)**: Next.js 15 App Router, Tailwind CSS v4 (Warm Cinema Editorial design system), shadcn/ui (Radix), TanStack Query, Supabase SSR auth cookies — hosted on Vercel (`fra1`)
- **API & Worker (`apps/api`)**: NestJS v11 split into two processes (`ApiModule` HTTP server + `WorkerModule` BullMQ consumers), `@nestjs/swagger` OpenAPI generation, `nestjs-pino` structured logs — hosted on Railway (EU West)
- **Database (`packages/db`)**: Supabase Postgres (`pgvector`) + Drizzle ORM (`postgres.js`) with RLS enabled and zero PostgREST policies on all `public` tables — hosted in Frankfurt (`eu-central-1`)
- **API Client (`packages/api-client`)**: Generated OpenAPI types (`openapi-typescript`) + typed `openapi-fetch` clients
- **AI & Catalog**: Google Gemini (`@google/genai`) for recommendations and vibe search; TMDB API for movie metadata, posters, cast, and regional watch providers
- **Cache & Queues**: Redis (`noeviction`) for BullMQ queues, TMDB caching, and rate limiting
- **Observability**: Sentry v11 (`@sentry/nextjs`, `@sentry/nestjs`) and PostHog EU (`posthog-js`, `posthog-node`)

## Repository Structure

```text
apps/
  web/            Next.js 15 App Router frontend (:3000)
  api/            NestJS v11 REST API (:3001) + BullMQ worker + OpenAPI generator
packages/
  db/             Drizzle ORM schema, migrations, postgres.js client, and RLS checker
  api-client/     Generated OpenAPI schema types and typed fetch clients
  tsconfig/       Shared strict TypeScript configs
supabase/         Local Supabase CLI configuration (ES256 JWT keys, auth config)
docs/
  scope/          Feature scope and milestone tracker
  specs/          Architecture and feature specs (0001–0013)
```

## Local Development

### Prerequisites

- Node.js 22+ (24 LTS recommended)
- pnpm `11.20.0` (`corepack enable`)
- Docker (for local Redis and Supabase CLI stack)
- TMDB v4 Read Access Token and Google Gemini API key

### 1. Install dependencies

```bash
pnpm install
```

### 2. Configure environment variables

Copy the example files and fill in your local credentials:

```bash
cp apps/web/.env.example apps/web/.env.local
cp apps/api/.env.example apps/api/.env
```

Observability (`NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_DSN`, `NEXT_PUBLIC_POSTHOG_KEY`, `POSTHOG_API_KEY`) and legal metadata overrides (`NEXT_PUBLIC_LEGAL_*`) are optional in local dev and degrade cleanly to no-ops when unset.

### 3. Start local services & apply migrations

```bash
docker compose up -d
npx supabase start
pnpm db:migrate
pnpm --filter @movie-app/db check:rls
```

### 4. Seed the movie catalog & curated vibes

```bash
pnpm --filter @movie-app/api seed:catalog
pnpm --filter @movie-app/api seed:vibes
```

### 5. Run the dev servers

```bash
pnpm dev
```

- Web app: `http://localhost:3000`
- REST API: `http://localhost:3001/v1` (health check at `/v1/health`)
- BullMQ worker runs alongside the API via `dev:worker`

## Useful Commands

```bash
# Lint and format (Biome)
pnpm check
pnpm check:fix

# Typecheck and build all workspaces
pnpm typecheck
pnpm build

# Regenerate OpenAPI spec and typed web client (and verify zero drift)
pnpm openapi:generate
pnpm openapi:check

# Database migrations and RLS / FK index check
pnpm db:generate
pnpm db:migrate
pnpm --filter @movie-app/db check:rls
```

## CI & Quality Gates

`.github/workflows/ci.yml` runs on pushes and pull requests:

- Biome lint and format check (`pnpm check`)
- Monorepo TypeScript check (`pnpm typecheck`)
- Full workspace build (`pnpm build`)
- OpenAPI drift verification (`pnpm openapi:check`)
- Postgres (`pgvector`) migration and `check:rls` verification

## Attribution

This product uses the TMDB API but is not endorsed or certified by TMDB. Regional streaming availability data is provided by JustWatch via TMDB.
