# 0002. Define core relational and vector data model

**Date**: 2026-12-08
**Status**: In Progress

## Summary

This spec defines the Postgres database tables, relationships, constraints, and vector search index in `packages/db` that every feature slice builds on. It covers users with a 30 day soft delete window, cached movies with genres, regional streaming availability, and `pgvector` embeddings (numerical vectors used for semantic similarity search), separated library status and taste signals, active personalized recommendations with cached reasons, vibe searches, public curated vibes, shareable links, and Postgres backed background job status. Shipping one coherent foundation schema now lets Slices 1 through 6 land without breaking migrations while keeping every table locked down with Row Level Security (RLS, a Postgres access filter) enabled by default.

## Requirements

**User stories**:
- As a movie fan, I want my region preference, onboarding progress, swipes, imported Letterboxd ratings, and library status (watchlist, watched, dismissed) stored reliably so recommendations stay accurate and never show films I already watched or dismissed.
- As a movie fan, I want personalized feed picks, cached reasons, and vibe search results to load fast and support public sharing via revocable links without exposing my private account data.
- As a movie fan, I want account deletion to hide my data and share links immediately while giving me a 30 day recovery window before permanent removal.
- As a developer, I want a strictly typed Drizzle schema and verified SQL migration in `packages/db` so every API endpoint and BullMQ worker builds against one source of truth.

**Acceptance criteria**:
- **AC-1**: All 15 foundation tables, Postgres enums, foreign keys, CHECK constraints, unique constraints, and indexes are defined in `packages/db/src/schema/` and applied cleanly by a custom `0000_enable_pgvector.sql` migration plus Drizzle Kit generated `0001` migration (`drizzle-kit migrate`) on a fresh Postgres database with `pgvector` in `extensions`.
- **AC-2**: Every table in the `public` schema enables Row Level Security (`relrowsecurity = true`) with zero PostgREST policies, verified by `pnpm --filter @movie-app/db check:rls` running against a `pgvector/pgvector:pg15` service container in `.github/workflows/ci.yml`.
- **AC-3**: Every foreign key column across all 15 tables is backed by a leading column index so joins and `ON DELETE CASCADE` purges avoid full table scans.
- **AC-4**: Database constraints enforce domain invariants at write time: valid two letter uppercase country codes (`region`), exclusive `user_movies.status` (`watchlist`, `watched`, `dismissed`), half star ratings (`0.5` to `5.0` in `0.5` steps), matching `user_taste_signals` fields per `source`, valid `share_links` target linkage, and consistent `users.deleted_at` and `users.purge_after` timestamps.
- **AC-5**: `movie_embeddings` stores `vector(768)` embeddings with an HNSW (Hierarchical Navigable Small World, a fast approximate nearest neighbor index) cosine distance index, keyed by `(movie_id, model)` with a `content_hash` to skip unchanged re embedding.
- **AC-6**: Soft deleting a user sets `deleted_at` and `purge_after` (30 days later), immediately hides their `share_links` from public reads (returning 404 when joined against active users), allows recovery by clearing both timestamps, and permanently removes all user owned rows via `ON DELETE CASCADE` when the purge worker deletes the `users` row.
- **AC-7**: `@movie-app/db` exposes one root entrypoint (`"."` in `packages/db/package.json`) exporting `schema`, Drizzle relations, all typed `camelCase` JSONB interfaces, and `Entity` / `NewEntity` inferred types (with `date` as `YYYY-MM-DD` strings and `numeric` as `{ mode: "number" }`), passing both `pnpm --filter @movie-app/db build` (ESM and CJS) and `typecheck` with zero errors.

## Decision

**Chosen option**: Option 2: Full foundation relational plus `pgvector` schema with normalized genres and separated library and taste tables

Define all 15 core tables, 6 Postgres enums, foreign key indexes, CHECK constraints, and the `vector(768)` HNSW index in `packages/db` as one initial foundation migration, using UUID primary keys everywhere and `.enableRLS()` with zero PostgREST policies on every `public` table.

**Implementation skills**: `supabase-postgres-best-practices` (`supabase/agent-skills`, `.agents/skills/supabase-postgres-best-practices/`) · `supabase` (`supabase/agent-skills`, `.agents/skills/supabase/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

### Data model sketch

Every table below lives in the `public` schema, uses `timestamptz` for all timestamps, uses `text` rather than `varchar`, keeps `date` columns as `YYYY-MM-DD` strings, uses `{ mode: "number" }` on `numeric` columns (`vote_average`, `rating`), and calls `.enableRLS()` with no PostgREST policies. A custom `0000_enable_pgvector.sql` migration (`drizzle-kit generate --custom`) runs `CREATE SCHEMA IF NOT EXISTS extensions;`, `CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions;`, and ensures `extensions` is on the migration `search_path` before the `0001` schema migration. Every Drizzle expression index must carry an explicit name, and `check()` SQL expressions must use inline SQL literals (never JS template parameters or semicolons).

**Typed JSONB interfaces (`packages/db/src/schema/types.ts`, all `camelCase`)**:
- `MovieCredits`: `{ directors: { tmdbId: number; name: string }[]; cast: { tmdbId: number; name: string; character: string; profilePath: string | null }[] }`
- `MovieWatchProvider`: `{ providerId: number; providerName: string; logoPath: string | null; displayPriority: number }`
- `MovieWatchProviders`: `{ flatrate: MovieWatchProvider[]; rent: MovieWatchProvider[]; buy: MovieWatchProvider[]; free: MovieWatchProvider[] }`
- `BackgroundJobProgress`: `{ type: 'letterboxd_import'; processedRows: number; totalRows: number } | { type: 'recommendation_refresh'; stage: 'profiling' | 'generating' | 'resolving' | 'saving' }`
- `BackgroundJobResultSummary`: `{ type: 'letterboxd_import'; matchedCount: number; unmatchedCount: number; skippedCount: number } | { type: 'recommendation_refresh'; generatedCount: number; resolvedCount: number; droppedCount: number }`

**Postgres enums**:
- `user_movie_status`: `'watchlist' | 'watched' | 'dismissed'`
- `taste_signal_source`: `'swipe' | 'letterboxd' | 'manual'`
- `swipe_sentiment`: `'like' | 'dislike' | 'skip'`
- `share_target_type`: `'watchlist' | 'vibe_search'`
- `background_job_type`: `'letterboxd_import' | 'recommendation_refresh'`
- `background_job_status`: `'queued' | 'running' | 'completed' | 'failed'`

**Tables**:

1. **`users`** (app profile mirroring Supabase `auth.users.id`; no cross schema FK so Drizzle Kit stays scoped to `public`)
   - `id`: `uuid` PK (matches `auth.users.id`)
   - `email`: `text` not null
   - `display_name`: `text` nullable
   - `region`: `text` not null default `'US'` (CHECK `region ~ '^[A-Z]{2}$'`)
   - `onboarding_completed_at`: `timestamptz` nullable
   - `deleted_at`: `timestamptz` nullable
   - `purge_after`: `timestamptz` nullable (CHECK `(deleted_at IS NULL AND purge_after IS NULL) OR (deleted_at IS NOT NULL AND purge_after IS NOT NULL AND purge_after > deleted_at)`)
   - `created_at`: `timestamptz` not null default `now()`
   - `updated_at`: `timestamptz` not null default `now()`
   - Indexes: named non unique B tree index `users_lower_email_idx` on `lower(email)` (Supabase `auth.users` enforces email uniqueness including during the 30 day grace period; lazy upsert targets `users.id` and never silently clears `deleted_at`); partial B tree index on `(purge_after)` where `deleted_at IS NOT NULL`.

2. **`movies`** (local TMDB catalog cache)
   - `id`: `uuid` PK default `gen_random_uuid()`
   - `tmdb_id`: `integer` not null unique
   - `slug`: `text` not null unique (`<kebab-title>-<tmdb_id>`, for example `dune-part-two-693134`)
   - `title`: `text` not null
   - `original_title`: `text` nullable
   - `overview`: `text` nullable
   - `release_date`: `date` nullable
   - `release_year`: `smallint` nullable
   - `runtime_minutes`: `smallint` nullable (CHECK `runtime_minutes IS NULL OR runtime_minutes > 0`)
   - `poster_path`: `text` nullable
   - `backdrop_path`: `text` nullable
   - `original_language`: `text` nullable
   - `vote_average`: `numeric(3,1)` nullable
   - `vote_count`: `integer` nullable
   - `popularity`: `double precision` nullable
   - `credits`: `jsonb` not null default `'{"directors":[],"cast":[]}'` (typed `MovieCredits`)
   - `starter_deck_rank`: `smallint` nullable (CHECK `starter_deck_rank IS NULL OR starter_deck_rank > 0`)
   - `tmdb_synced_at`: `timestamptz` not null default `now()`
   - `created_at`: `timestamptz` not null default `now()`
   - `updated_at`: `timestamptz` not null default `now()`
   - Indexes: unique `(tmdb_id)`, unique `(slug)`, B tree `(release_year)`, B tree `(tmdb_synced_at)`, partial unique index `(starter_deck_rank)` where `starter_deck_rank IS NOT NULL`.

3. **`genres`**
   - `id`: `uuid` PK default `gen_random_uuid()`
   - `tmdb_id`: `integer` not null unique
   - `name`: `text` not null
   - `slug`: `text` not null unique

4. **`movie_genres`** (N:M join)
   - `movie_id`: `uuid` not null FK to `movies.id` (`ON DELETE CASCADE`)
   - `genre_id`: `uuid` not null FK to `genres.id` (`ON DELETE CASCADE`)
   - Composite PK `(movie_id, genre_id)`, reverse B tree index `(genre_id, movie_id)`.

5. **`movie_availability`** (cached regional TMDB watch providers)
   - `id`: `uuid` PK default `gen_random_uuid()`
   - `movie_id`: `uuid` not null FK to `movies.id` (`ON DELETE CASCADE`)
   - `region`: `text` not null (CHECK `region ~ '^[A-Z]{2}$'`)
   - `tmdb_link`: `text` nullable
   - `providers`: `jsonb` not null default `'{"flatrate":[],"rent":[],"buy":[],"free":[]}'` (typed `MovieWatchProviders`)
   - `fetched_at`: `timestamptz` not null default `now()`
   - `updated_at`: `timestamptz` not null default `now()`
   - Indexes: unique `(movie_id, region)`, B tree `(fetched_at)`.

6. **`movie_embeddings`** (semantic vectors for vibe search)
   - `id`: `uuid` PK default `gen_random_uuid()`
   - `movie_id`: `uuid` not null FK to `movies.id` (`ON DELETE CASCADE`)
   - `model`: `text` not null
   - `content_hash`: `text` not null
   - `embedding`: `vector(768)` not null
   - `created_at`: `timestamptz` not null default `now()`
   - `updated_at`: `timestamptz` not null default `now()`
   - Indexes: unique `(movie_id, model)`, HNSW cosine index `USING hnsw (embedding vector_cosine_ops)` (configured in Drizzle with `.op("vector_cosine_ops")`; after backfilling a new embedding model, the backfill job deletes superseded model rows so the HNSW index stays single model per active search in `pgvector` under 0.8).

7. **`user_movies`** (exclusive current library state per user and movie)
   - `id`: `uuid` PK default `gen_random_uuid()`
   - `user_id`: `uuid` not null FK to `users.id` (`ON DELETE CASCADE`)
   - `movie_id`: `uuid` not null FK to `movies.id` (`ON DELETE CASCADE`)
   - `status`: `user_movie_status` not null
   - `created_at`: `timestamptz` not null default `now()`
   - `updated_at`: `timestamptz` not null default `now()`
   - Indexes: unique `(user_id, movie_id)`, B tree `(user_id, status, updated_at DESC)`, B tree `(movie_id)`.

8. **`user_taste_signals`** (swipes and imported or manual ratings)
   - `id`: `uuid` PK default `gen_random_uuid()`
   - `user_id`: `uuid` not null FK to `users.id` (`ON DELETE CASCADE`)
   - `movie_id`: `uuid` not null FK to `movies.id` (`ON DELETE CASCADE`)
   - `source`: `taste_signal_source` not null
   - `sentiment`: `swipe_sentiment` nullable
   - `rating`: `numeric(2,1)` nullable (CHECK `rating IS NULL OR (rating >= 0.5 AND rating <= 5.0 AND mod(rating * 10, 5) = 0)`)
   - `watched_on`: `date` nullable
   - `created_at`: `timestamptz` not null default `now()`
   - `updated_at`: `timestamptz` not null default `now()`
   - CHECK: `(source = 'swipe' AND sentiment IS NOT NULL AND rating IS NULL) OR (source IN ('letterboxd', 'manual') AND rating IS NOT NULL AND sentiment IS NULL)`
   - Indexes: unique `(user_id, movie_id, source)`, B tree `(user_id, updated_at DESC)`, B tree `(movie_id)`.

9. **`user_recommendations`** (active personalized feed picks and cached reasons; `recommendation_refresh` replaces a user's active feed inside one transaction by deleting prior rows for `user_id` and inserting the new ranked batch)
   - `id`: `uuid` PK default `gen_random_uuid()`
   - `user_id`: `uuid` not null FK to `users.id` (`ON DELETE CASCADE`)
   - `movie_id`: `uuid` not null FK to `movies.id` (`ON DELETE CASCADE`)
   - `rank`: `smallint` not null (CHECK `rank > 0`)
   - `reason`: `text` not null
   - `model`: `text` not null
   - `generated_at`: `timestamptz` not null default `now()`
   - `updated_at`: `timestamptz` not null default `now()`
   - Indexes: unique `(user_id, movie_id)`, unique `(user_id, rank)`, B tree `(movie_id)`.

10. **`vibe_searches`**
    - `id`: `uuid` PK default `gen_random_uuid()`
    - `user_id`: `uuid` not null FK to `users.id` (`ON DELETE CASCADE`)
    - `prompt`: `text` not null
    - `normalized_prompt`: `text` not null
    - `model`: `text` not null
    - `created_at`: `timestamptz` not null default `now()`
    - Indexes: unique `(id, user_id)` (supports composite ownership FK from `share_links`), B tree `(user_id, created_at DESC)`.

11. **`vibe_search_results`**
    - `id`: `uuid` PK default `gen_random_uuid()`
    - `vibe_search_id`: `uuid` not null FK to `vibe_searches.id` (`ON DELETE CASCADE`)
    - `movie_id`: `uuid` not null FK to `movies.id` (`ON DELETE CASCADE`)
    - `rank`: `smallint` not null (CHECK `rank > 0`)
    - `reason`: `text` not null
    - `similarity_score`: `double precision` nullable
    - Indexes: unique `(vibe_search_id, movie_id)`, unique `(vibe_search_id, rank)`, B tree `(movie_id)`.

12. **`curated_vibes`** (public SEO vibe collection pages)
    - `id`: `uuid` PK default `gen_random_uuid()`
    - `slug`: `text` not null unique
    - `title`: `text` not null
    - `description`: `text` not null
    - `prompt`: `text` not null
    - `is_published`: `boolean` not null default `false`
    - `created_at`: `timestamptz` not null default `now()`
    - `updated_at`: `timestamptz` not null default `now()`
    - Indexes: unique `(slug)`, partial B tree `(slug)` where `is_published = true`.

13. **`curated_vibe_movies`**
    - `id`: `uuid` PK default `gen_random_uuid()`
    - `curated_vibe_id`: `uuid` not null FK to `curated_vibes.id` (`ON DELETE CASCADE`)
    - `movie_id`: `uuid` not null FK to `movies.id` (`ON DELETE CASCADE`)
    - `rank`: `smallint` not null (CHECK `rank > 0`)
    - `reason`: `text` not null
    - Indexes: unique `(curated_vibe_id, movie_id)`, unique `(curated_vibe_id, rank)`, B tree `(movie_id)`.

14. **`share_links`** (public read only links for watchlists or vibe searches)
    - `id`: `uuid` PK default `gen_random_uuid()`
    - `slug`: `text` not null unique (12 character base62 token)
    - `owner_user_id`: `uuid` not null FK to `users.id` (`ON DELETE CASCADE`)
    - `target_type`: `share_target_type` not null
    - `vibe_search_id`: `uuid` nullable (composite `MATCH SIMPLE` FK `(vibe_search_id, owner_user_id)` referencing `vibe_searches(id, user_id)` with `ON DELETE CASCADE`, blocking cross user vibe share links)
    - `title`: `text` nullable
    - `revoked_at`: `timestamptz` nullable
    - `created_at`: `timestamptz` not null default `now()`
    - CHECK: `(target_type = 'watchlist' AND vibe_search_id IS NULL) OR (target_type = 'vibe_search' AND vibe_search_id IS NOT NULL)`
    - Indexes: unique `(slug)`, B tree `(owner_user_id, created_at DESC)`, standard B tree `(vibe_search_id)`.

15. **`background_jobs`** (user facing job status persisted in Postgres)
    - `id`: `uuid` PK default `gen_random_uuid()`
    - `user_id`: `uuid` not null FK to `users.id` (`ON DELETE CASCADE`)
    - `type`: `background_job_type` not null
    - `status`: `background_job_status` not null default `'queued'`
    - `bullmq_job_id`: `text` nullable
    - `progress`: `jsonb` nullable (typed `BackgroundJobProgress`)
    - `result_summary`: `jsonb` nullable (typed `BackgroundJobResultSummary`)
    - `error_message`: `text` nullable
    - `started_at`: `timestamptz` nullable
    - `completed_at`: `timestamptz` nullable
    - `created_at`: `timestamptz` not null default `now()`
    - `updated_at`: `timestamptz` not null default `now()`
    - Indexes: B tree `(user_id, type, created_at DESC)`.

### State transitions

- **`users` lifecycle**: `active` (`deleted_at IS NULL`) -> `soft_deleted` (`deleted_at = now()`, `purge_after = now() + interval '30 days'`) -> `active` (user recovers within 30 days by clearing both timestamps) OR `purged` (worker deletes `users` row after `purge_after`, cascading all user owned rows, then calls `auth.admin.deleteUser()`).
- **`user_movies.status`**: free upsert transition between `watchlist`, `watched`, and `dismissed`, or row deletion when the user removes a film from their library.
- **`share_links` visibility**: `active` (`revoked_at IS NULL` and `owner.deleted_at IS NULL`) -> `hidden_during_grace` (`owner.deleted_at IS NOT NULL`, public read returns 404, restored if owner recovers) -> `revoked` (`revoked_at IS NOT NULL`, permanent) or `purged` (cascaded when owner is purged).
- **`background_jobs.status`**: `queued` -> `running` -> `completed` | `failed`.

### API surface (package interface for `@movie-app/db`)

Feature 3 defines the shared database package interface consumed by `apps/api` and the worker rather than HTTP endpoints.

| Export / Script | Kind | Key inputs | Key outputs | Auth / Scope | Key errors |
|---|---|---|---|---|---|
| `schema` (`@movie-app/db` root `"."`) | Module export | none | All 15 Drizzle `pgTable` definitions, 6 `pgEnum` definitions, and Drizzle `relations` | Internal (`apps/api`, worker) | TypeScript compile error on schema mismatch |
| `types` (`@movie-app/db` root `"."`) | Type export | none | Typed JSONB interfaces (`MovieCredits`, `MovieWatchProvider`, `MovieWatchProviders`, `BackgroundJobProgress`, `BackgroundJobResultSummary`) and `Entity` / `NewEntity` inferred types (such as `User`, `NewUser`, `Movie`, `NewMovie`) | Internal | Compile time only |
| `pnpm --filter @movie-app/db generate` | CLI script | Drizzle schema files | SQL migration file + Drizzle journal in `packages/db/drizzle/` | Dev / CI | Non zero exit on invalid schema |
| `pnpm --filter @movie-app/db migrate` | CLI script | `DATABASE_URL` | Applies pending SQL migrations to target Postgres DB | Dev / Railway `preDeployCommand` | Non zero exit on connection or SQL failure |
| `pnpm --filter @movie-app/db check:rls` | CLI script | `DATABASE_URL` | Verifies `relrowsecurity = true` and zero PostgREST policies on every `public` table | Dev / CI | Non zero exit listing offending tables |

### Value sourcing

| Action | Value produced / displayed | Source |
|---|---|---|
| Lazy user upsert on first auth call | `users.id`, `users.email` | Verified Supabase JWT `sub` and `email` claims (decided in Spec 0001) |
| Default streaming region for new user | `users.region` | Default `'US'` column value, updated later from user profile setting input |
| Movie SEO URL slug | `movies.slug` | Derived deterministically from `movies.title` (kebab cased) plus `movies.tmdb_id` |
| Starter onboarding swipe deck order | Ordered starter movies | `movies.starter_deck_rank` (ascending, where not null) |
| Taste profile aggregation priority | Effective preference per `(user, movie)` | Derived at read time from `user_taste_signals`: `manual` or `letterboxd` `rating` overrides `swipe` `sentiment` |
| Feed exclusion filter | Movies hidden from personalized feed | `user_movies` where `status IN ('watched', 'dismissed')` for the signed in `user_id` |
| Public share link lookup | Watchlist or vibe search items | `share_links.slug` joined to `users` where `share_links.revoked_at IS NULL` and `users.deleted_at IS NULL` |
| Account purge eligibility | Users ready for hard delete | `users.purge_after <= now()` where `users.deleted_at IS NOT NULL` (30 days after `deleted_at`) |
| Embedding skip check | Whether to re embed a movie | Compare SHA 256 hash of current embedded text against `movie_embeddings.content_hash` for `(movie_id, model)` |

### Key invariants

- Every table in `public` has `relrowsecurity = true` and zero PostgREST policies (deny by default; only the NestJS API and worker query Postgres via Supavisor Session Pooler).
- `users.deleted_at` and `users.purge_after` are either both null or both non null with `purge_after > deleted_at`.
- `movies.tmdb_id` and `movies.slug` are globally unique; upserts on TMDB sync target `tmdb_id` idempotently.
- `user_movies` holds at most one active status per `(user_id, movie_id)`.
- `user_taste_signals` holds at most one row per `(user_id, movie_id, source)` so Letterboxd re imports and repeated swipes are idempotent upserts; `rating` is strictly in `[0.5, 5.0]` in `0.5` increments (application DTO validation rejects non half star decimals before Postgres `numeric(2,1)` rounding).
- `user_recommendations` enforces unique `(user_id, movie_id)` and unique `(user_id, rank)`; feed refresh replaces a user's rows inside one transaction so stale picks and duplicate ranks never appear.
- `share_links` enforces `vibe_search_id IS NULL` for `watchlist` links and `vibe_search_id IS NOT NULL` for `vibe_search` links, and a composite `MATCH SIMPLE` foreign key `(vibe_search_id, owner_user_id)` prevents linking another user's vibe search.
- All active user writes, AI triggers, and public share link reads filter `users.deleted_at IS NULL`.

### Security model

- **Compliance scope**: GDPR applies (EU hosted Supabase Postgres in Frankfurt `eu-central-1`). `users.email` and `users.display_name` are personal data (PII).
- **Database access**: `apps/web` never queries Postgres directly. `apps/api` and the BullMQ worker connect via Supavisor Session Pooler (`:5432`, TLS, `max: 5` per process) and enforce ownership (`WHERE user_id = currentUserId AND deleted_at IS NULL`) in every repository query.
- **RLS posture**: Every `public` table calls `.enableRLS()` with no policies, blocking all `anon` and `authenticated` Supabase PostgREST access.
- **Public read surface**: Only `movies`, `genres`, `movie_genres`, `movie_availability`, `curated_vibes` (`is_published = true`), `curated_vibe_movies`, and active `share_links` (`revoked_at IS NULL` and owner `deleted_at IS NULL`) are exposed through `@Public()` API endpoints in later slices.

### Configuration required

No new environment variables or third party credentials are required beyond Spec 0001 (`DATABASE_URL` in `packages/db` and `apps/api`).

### Critical test scenarios

- Happy path: Running `drizzle-kit migrate` on a clean local Supabase Postgres instance creates all 15 tables, 6 enums, `pgvector` extension, and HNSW index without error, verifies **AC-1** and **AC-5**.
- Security check: Running `pnpm --filter @movie-app/db check:rls` passes when all `public` tables have `relrowsecurity = true` and zero policies, and fails if a table omits `.enableRLS()`, verifies **AC-2**.
- Index verification: Querying `pg_constraint` against `pg_index` confirms zero unindexed foreign key columns across all 15 tables, verifies **AC-3**.
- Constraint enforcement: Inserting an invalid country code (`'usa'`), out of range rating (`5.5` or `1.3`), swipe row without `sentiment`, `share_links` with `target_type = 'vibe_search'` and null `vibe_search_id`, or `deleted_at` without `purge_after` is rejected by Postgres CHECK constraints, verifies **AC-4**.
- Soft delete and cascade purge: Soft deleting a user hides their `share_links` from the active owner query, clearing `deleted_at` and `purge_after` restores visibility, and hard deleting the `users` row cascades cleanly to `user_movies`, `user_taste_signals`, `user_recommendations`, `vibe_searches`, `vibe_search_results`, `share_links`, and `background_jobs`, verifies **AC-6**.
- Package build: `pnpm --filter @movie-app/db build` and `pnpm --filter @movie-app/db typecheck` succeed cleanly for both ESM and CJS consumers (`apps/api` and `apps/web`), verifies **AC-7**.

## Build plan

Ordered for the project's **Tracer Bullet** approach: stand up the modular Drizzle schema and types first, generate and apply the single coherent foundation migration (including `pgvector` and all FK indexes), add the automated RLS verification check, and verify the full package build and constraints against local Supabase Postgres.

1. Organize `packages/db/src/schema/` into domain modules (`enums.ts`, `types.ts`, `users.ts`, `movies.ts`, `interactions.ts`, `recommendations.ts`, `vibes.ts`, `jobs.ts`, `relations.ts`, `index.ts`) defining all 15 tables with `.enableRLS()`, CHECK constraints, unique constraints, and FK indexes, satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**, **AC-5**.
2. Create custom `0000_enable_pgvector.sql` (`drizzle-kit generate --custom`) to create `extensions` and enable `vector`, generate the `0001` schema migration in `packages/db/drizzle/`, and verify `pnpm --filter @movie-app/db migrate` applies cleanly to local Supabase Postgres, satisfies **AC-1**, **AC-5**.
3. Add `packages/db/src/check-rls.ts`, the `check:rls` script, and a `pgvector/pgvector:pg15` service container job in `.github/workflows/ci.yml` that runs `migrate` and `check:rls` (asserting `relrowsecurity = true`, zero PostgREST policies on `public` tables, and zero unindexed foreign keys), satisfies **AC-2**, **AC-3**.
4. Re export `schema`, Drizzle relations, typed JSONB interfaces, and `Entity` / `NewEntity` inferred types from the single `"."` root entrypoint (`packages/db/src/index.ts`), then run `pnpm --filter @movie-app/db build`, `pnpm typecheck`, and constraint plus cascade verification queries (including soft delete hiding, cross user share link rejection, and hard delete cascade) against local Postgres, satisfies **AC-4**, **AC-6**, **AC-7**.

## Consequences

**Positive**:
- Slices 1 through 6 can ship features without destructive schema rewrites or table renames.
- Every foreign key is indexed up front, keeping joins and 30 day GDPR cascade purges fast across the Railway to Frankfurt network hop.
- Storing `vector(768)` embeddings in a dedicated `movie_embeddings` table allows switching Gemini embedding models without rewriting `movies` rows.
- Separating `user_movies` from `user_taste_signals` keeps feed exclusion to one indexed lookup while preserving full swipe and Letterboxd rating history.

**Negative / tradeoffs**:
- Soft delete on `users` means every active user query, write guard, and public share link lookup must filter `users.deleted_at IS NULL`; forgetting that filter leaks soft deleted accounts.
- Storing regional watch providers as JSONB in `movie_availability` makes single movie detail reads fast and simple, but filtering an entire recommendation feed by a specific streaming provider in SQL would require a normalized table or GIN index later.
- Shipping all 15 tables in Feature 3 means Slice 5 and 6 tables (`vibe_searches`, `curated_vibes`, `share_links`) exist in Postgres before their API endpoints are built.

**Neutral**:
- `public.users` has no cross schema foreign key to `auth.users`, keeping Drizzle Kit isolated to `public` while relying on Feature 5's purge worker to delete `public.users` and then call `auth.admin.deleteUser()`.
- All `updated_at` timestamps are maintained explicitly by repository writes (or a shared Drizzle helper) rather than hidden Postgres triggers.

## Follow-up

- [ ] In Feature 5 (User authentication and account management), implement the soft delete endpoint (`deleted_at`, `purge_after`), the 30 day recovery flow on sign in, the daily BullMQ purge job (`public.users` delete then `auth.admin.deleteUser()`), and the active user guard (`deleted_at IS NULL`).
- [ ] In Feature 6 (Movie catalog sync and local cache), add a seed script populating `genres`, initial starter deck movies (`starter_deck_rank`), and TMDB sync upserts.
- [ ] In Feature 12 (Shareable vibe and watchlist links), generate 12 character base62 slugs and ensure public share queries join `users` with `users.deleted_at IS NULL` and `share_links.revoked_at IS NULL`.
