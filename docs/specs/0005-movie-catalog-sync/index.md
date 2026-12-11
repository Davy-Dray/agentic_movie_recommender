# 0005. Sync and cache the TMDB movie catalog locally

**Date**: 2026-12-11
**Status**: Accepted

## Summary

This spec defines how the backend fetches, normalizes, and caches movie metadata, genres, credits, and regional streaming availability from TMDB into the Postgres tables created in Spec 0002. A shared Redis rate limiter and single flight lock keep the HTTP API and BullMQ worker safely within TMDB limits, while stale while revalidate background refreshes keep movie pages fast without waiting on external requests. A standalone seed command populates genres, a curated 50 film starter deck for onboarding, and 300 to 500 popular films so the catalog is ready on day one.

## Requirements

**User stories**:
- As a movie fan, I want movie details, posters, cast, runtime, and regional streaming options to load fast from our local cache without waiting on external APIs.
- As a movie fan, I want to search for films by title and year and look up films reliably even when a film is missing a poster, has no streaming offers in my country, or has a non Latin title.
- As a developer, I want one reusable catalog module and CLI seed command in `apps/api` so swipe onboarding, Letterboxd import, movie detail pages, and vibe search all resolve TMDB titles through the same cache and rate limiter.

**Acceptance criteria**:
- **AC-1**: A standalone CLI command (`pnpm --filter @movie-app/api seed:catalog`) syncs official TMDB movie genres into `genres`, upserts a versioned static manifest of about 50 diverse starter deck films with deterministic `starter_deck_rank` values (`1..N`) reassigned atomically in one short transaction, and seeds up to 400 unique popular and top rated TMDB films (up to 15 pages each, skipping adult titles, posterless entries, and already fresh rows during bulk seed) idempotently so re running it never creates duplicates or breaks unique constraints.
- **AC-2**: `GET /v1/genres` (public, IP rate limited) returns all cached genres ordered by name from Postgres (with a short Redis read cache failing open to Postgres) and triggers an initial sync if empty; `GET /v1/movies/:idOrSlug` (public, IP rate limited, optional Bearer auth) returns cached movie metadata, genres, credits (all directors plus top 10 billed cast), and regional watch providers resolved from `?region=` first (validated against real ISO 3166 alpha 2 codes), then the signed in user's `users.region` when a valid Bearer token is present, else `'US'`.
- **AC-3**: `GET /v1/movies/search` (authenticated, per user rate limited) queries TMDB with `include_adult=false`, `primary_release_year`, bounded pagination (`page` 1 to 10, `totalPages` capped at 10), and a 15 minute Redis response cache without writing unclicked search noise into Postgres; `GET /v1/movies/tmdb/:tmdbId` (authenticated, per user rate limited) resolves a movie by TMDB ID, serving from Postgres when fresh or fetching from TMDB (`append_to_response=credits,watch/providers`) and upserting `genres`, `movies`, `movie_genres`, and `movie_availability` on a cache miss.
- **AC-4**: Freshness uses stale while revalidate via the BullMQ `catalog-sync` queue in `WorkerModule`: movie metadata stays fresh for 7 days (`movies.tmdb_synced_at`) and regional watch providers stay fresh for 24 hours (`movie_availability.fetched_at`). Reading a fresh row with existing regional availability makes zero TMDB calls; reading a stale row (when regional availability exists) enqueues a deduplicated background refresh job (`removeOnComplete: true, removeOnFail: true`, `attempts: 3`, exponential backoff) and returns the row immediately when TMDB is healthy. A weekly BullMQ scheduler fans out per movie refresh jobs for genres, starter deck, and popular films automatically.
- **AC-5**: Every TMDB request from `api`, `worker`, and CLI passes through one `TmdbClientService` using native Node 24 `fetch`, a shared Redis sliding window rate limiter (25 requests per second ceiling, short wait cap on HTTP returning `503` if saturated, longer pacing in worker and CLI), and a 30 second token safe Redis single flight lock (`SET NX PX 30000` with Lua unlock and bounded 5 second jittered wait loop for HTTP waiters) around cache miss upserts so concurrent requests for the same uncached `tmdbId` trigger at most one upstream TMDB call.
- **AC-6**: Data normalization enforces all Spec 0002 invariants: adult titles are always excluded (`include_adult=false`, and direct lookup rejects `adult === true` with `404`), `runtime <= 0` normalizes to `null`, empty or invalid `release_date` normalizes to `null`, slugs fold Unicode NFD diacritics to `<ascii-kebab-title>-<tmdb_id>` with `movie-<tmdb_id>` fallback and stay immutable after insert, empty regional watch provider lists are still persisted in `movie_availability`, non seed upserts preserve `starter_deck_rank`, and missing posters or overviews are allowed on direct lookup.
- **AC-7**: Live HTTP TMDB calls enforce a 5 second `AbortSignal` timeout, and each worker outbound TMDB `fetch` enforces a 15 second timeout with up to 3 exponential backoff retries on `429` and `5xx` (treating `400`/`401`/`403`/`404` as BullMQ `UnrecoverableError`). Fresh Postgres rows always return `200` without touching Redis circuit state or BullMQ (even if Redis is down). When TMDB fails (`401`/`403`/`5xx`/timeout/network, never `404`), a cold miss or region miss returns `503` (`TMDB_UNAVAILABLE`) and sets a 60 second `tmdb:circuit_open` flag in Redis (workers also trip it on final retry failure); while `tmdb:circuit_open` is set or enqueueing exceeds a 2 second timeout, reading a stale row returns `503` (`TMDB_UNAVAILABLE`).
- **AC-8**: All new catalog endpoints are documented with explicit `@nestjs/swagger` DTOs (including nullable annotations and `ErrorResponseDto` error responses), `src/openapi.ts` runs offline without live Postgres, Redis, or `TMDB_API_TOKEN`, and `packages/api-client` is regenerated with zero OpenAPI drift.

## Decision

**Chosen option**: Option 2: Dedicated `CatalogCoreModule` with native `fetch` TMDB client, shared Redis rate limiter, and BullMQ stale while revalidate worker

Build a clean module split in `apps/api/src/catalog/` (`CatalogCoreModule`, `CatalogHttpModule`, `CatalogSyncModule`, `CatalogSeedModule`) that reuses the Spec 0002 Postgres tables with zero schema migrations, wraps TMDB v3 endpoints with native Node 24 `fetch` and a shared Redis sliding window limiter, serves fresh reads directly from Postgres, refreshes stale rows asynchronously in `WorkerModule` on the `catalog-sync` queue, and seeds genres plus the curated starter deck and popular films via a CLI script and weekly fan out scheduler.

**Implementation skills**: `nestjs-best-practices` (`Kadajett/agent-nestjs-skills`, `.agents/skills/nestjs-best-practices/`) · `supabase-postgres-best-practices` (`supabase/agent-skills`, `.agents/skills/supabase-postgres-best-practices/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

### Module boundaries (`apps/api/src/catalog/`)

- `CatalogCoreModule`: exports `TmdbClientService`, `TmdbRateLimiterService`, `CatalogRepository`, and `CatalogService` (zero HTTP controllers, zero BullMQ `@Processor` consumers).
- `CatalogHttpModule` (imported by `ApiModule`): mounts `GenresController` and `MoviesController`, registers the BullMQ `catalog-sync` queue producer.
- `CatalogSyncModule` (imported by `WorkerModule`): mounts `CatalogSyncProcessor` (`@Processor("catalog-sync")`) and registers the weekly `seed-popular-catalog` scheduler on boot.
- `CatalogSeedModule` (booted by `seed-catalog.cli.ts`): imports `ConfigModule`, `DatabaseModule`, `RedisModule`, and `CatalogCoreModule` only (no HTTP listener, no BullMQ processors).

### Data model sketch

Reuses the existing Spec 0002 tables in `packages/db` with **zero new migrations**:

| Entity | Primary key | Foreign keys | Mapping rules for Feature 6 |
|---|---|---|---|
| `movies` | `id` (`uuid`) | None | Unique `tmdb_id` and immutable `slug` (NFD diacritic folded `<ascii-kebab-title>-<tmdb_id>`, fallback `movie-<tmdb_id>`, preserved on `ON CONFLICT DO UPDATE`). `release_date` normalizes non `YYYY-MM-DD` strings (including `""`) to `null`; `release_year` derived from first 4 digits of `release_date`. `runtime_minutes` sets `<= 0` to `null`. `credits` stores `{ directors, cast }` with all credited directors (`job === "Director"`) and top 10 billed cast ordered by `order`. `starter_deck_rank` (`1..50`) set only by `seed:catalog` (omitted from non seed `ON CONFLICT DO UPDATE`). `tmdb_synced_at` updated on every detail upsert. |
| `genres` | `id` (`uuid`) | None | Unique `tmdb_id` and `slug` (kebab cased English name). Synced from `/3/genre/movie/list`, and inline genres from movie detail payloads are upserted (`ON CONFLICT DO NOTHING`) before replacing `movie_genres` so cold DB lookups never fail FK checks. |
| `movie_genres` | `(movie_id, genre_id)` | `movie_id -> movies.id`, `genre_id -> genres.id` (both cascade) | Replaced inside the movie upsert transaction to match the current TMDB genre list. |
| `movie_availability` | `id` (`uuid`) | `movie_id -> movies.id` (cascade) | Unique `(movie_id, region)` where `region` is a real ISO 3166 alpha 2 country code. Stores `tmdb_link` and `providers` (`{ flatrate, rent, buy, free }`, each sorted by `displayPriority`). Always upserts a row for the requested region even when all four arrays are empty so missing regions are cached for 24 hours. |

### State transitions

Per movie and regional availability freshness lifecycle (Postgres freshness is always checked first):
- **Fresh** (`movies` exists, `tmdb_synced_at` within 7 days, AND `movie_availability` exists for target region with `fetched_at` within 24 hours): return `200` directly from Postgres with zero TMDB, Redis circuit, or BullMQ calls.
- **Cold miss** (no `movies` row for `tmdbId`): check `tmdb:circuit_open` (if open → `503 TMDB_UNAVAILABLE`); acquire 30 second Redis single flight lock (`catalog:lock:movie:<tmdbId>`) or wait up to 5 seconds in a 50 to 100ms jittered loop for the lock holder; fetch `/3/movie/{id}?append_to_response=credits,watch/providers&language=en-US` (5 second timeout); upsert `genres`, `movies`, `movie_genres`, and `movie_availability` → **Fresh**. On TMDB `404` or `adult === true` → `404 MOVIE_NOT_FOUND` (do not trip circuit). On `401`/`403`/`5xx`/timeout/network → set 60 second `tmdb:circuit_open` and return `503 TMDB_UNAVAILABLE`.
- **Region miss (movie fresh or stale, no `movie_availability` row for target region)**: always treated as a synchronous miss so `availability` is never missing. Check `tmdb:circuit_open` → acquire single flight lock → fetch full detail (`append_to_response=credits,watch/providers`) if `movies` is stale, else `/3/movie/{id}/watch/providers` (5 second timeout) → upsert `movie_availability` (and `movies` if stale) → **Fresh**. On failure → `503 TMDB_UNAVAILABLE` + trip circuit.
- **Stale (both `movies` and `movie_availability` exist, and `tmdb_synced_at` > 7 days OR `fetched_at` > 24 hours)**: check `tmdb:circuit_open` (if open or Redis read errors → `503 TMDB_UNAVAILABLE`); enqueue `refresh-movie` (`jobId: refresh-movie-<tmdbId>-<region>`, `removeOnComplete: true`, `removeOnFail: true`, `attempts: 3`, exponential backoff `2000ms`) raced against a 2 second timeout (so `REDIS_BULLMQ_CLIENT` never hangs on Redis outage; timeout/error → `503 TMDB_UNAVAILABLE`); return the cached row immediately. Worker refreshes in background (15 second per fetch timeout; trips `tmdb:circuit_open` on final retry failure).

### API surface

| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `/v1/genres` | `GET` | None | `{ genres: GenreDto[] }` (`id`, `tmdbId`, `name`, `slug`) | `@Public()` (IP throttled: 60 req/min) | `429`, `503 TMDB_UNAVAILABLE` (empty DB + TMDB down) |
| `/v1/movies/search` | `GET` | `q: string` (req, trimmed 1 to 100 chars), `year?: number` (`@Type(() => Number)`, 1888 to 2100), `page?: number` (`@Type(() => Number)`, 1 to 10, default 1) | `MovieSearchResponseDto` (`page`, `totalPages` capped at 10, `totalResults`, `imageBaseUrl`, `results: MovieSearchItemDto[]`) | Bearer JWT (`SupabaseJwtGuard` + `ActiveUserGuard`, per user throttled: 30 req/min) | `400`, `401`, `403 ACCOUNT_SCHEDULED_FOR_DELETION`, `429`, `503 TMDB_UNAVAILABLE` |
| `/v1/movies/tmdb/:tmdbId` | `GET` | `tmdbId: number` (`@Type(() => Number)`, int 1 to `2_147_483_647`), `region?: string` (trimmed uppercase ISO 3166 alpha 2) | `MovieDetailDto` | Bearer JWT (`SupabaseJwtGuard` + `ActiveUserGuard`, per user throttled: 30 req/min) | `400`, `401`, `403 ACCOUNT_SCHEDULED_FOR_DELETION`, `404 MOVIE_NOT_FOUND`, `429`, `503 TMDB_UNAVAILABLE` |
| `/v1/movies/:idOrSlug` | `GET` | `idOrSlug: string` (UUID checked via `UUID_REGEX`, else slug), `region?: string` (trimmed uppercase ISO 3166 alpha 2) | `MovieDetailDto` | `@Public()` + `@OptionalAuth()` (IP throttled: 60 req/min) | `400`, `404 MOVIE_NOT_FOUND`, `429`, `503 TMDB_UNAVAILABLE` |

**Explicit DTO contracts (`@nestjs/swagger`, nullable fields annotated explicitly)**:
- `GenreDto`: `{ id: string, tmdbId: number, name: string, slug: string }`
- `MovieDetailDto`:
  - `id: string`, `tmdbId: number`, `slug: string`, `title: string`, `originalTitle: string | null`, `overview: string | null`, `releaseDate: string | null`, `releaseYear: number | null`, `runtimeMinutes: number | null`, `posterPath: string | null`, `backdropPath: string | null`, `originalLanguage: string | null`, `voteAverage: number | null`, `voteCount: number | null`, `popularity: number | null`, `tmdbSyncedAt: string` (ISO 8601)
  - `genres: GenreDto[]`
  - `credits: { directors: { tmdbId: number, name: string }[], cast: { tmdbId: number, name: string, character: string, profilePath: string | null }[] }`
  - `region: string` (resolved ISO 3166 alpha 2 code)
  - `availability: { region: string, tmdbLink: string | null, providers: MovieWatchProviders, fetchedAt: string }`
  - `imageBaseUrl: string` (`"https://image.tmdb.org/t/p/"`)
  - `attribution: { tmdb: string, justWatch: string }` (`tmdb`: `"This product uses the TMDB API but is not endorsed or certified by TMDB."`, `justWatch`: `"Streaming availability data provided by JustWatch via TMDB."`)
- `MovieSearchItemDto`: `{ tmdbId: number, title: string, originalTitle: string | null, overview: string | null, releaseYear: number | null, posterPath: string | null, voteAverage: number | null, genreTmdbIds: number[] }` (empty strings from TMDB normalized to `null`).

**Internal service surface (`CatalogService`, exported from `CatalogCoreModule` for Features 7, 8, 10, 11)**:
- `syncGenres()`: fetches and upserts TMDB movie genres (`en-US`).
- `getOrFetchMovieByTmdbId(tmdbId: number, region = "US")`: cache first lookup with single flight upsert and stale while revalidate.
- `getMovieByIdOrSlug(idOrSlug: string, region = "US")`: checks `UUID_REGEX` to query `movies.id` vs `movies.slug` cleanly, with regional availability resolution and stale while revalidate.
- `resolveMovieByTitleAndYear(title: string, year?: number, region = "US")`: searches TMDB (Redis cached) using normalized title comparison (`title` or `originalTitle`) with plus or minus 1 year tolerance (falling back to a yearless search if the year filtered search finds no confident match), rejects weak/hallucinated matches by returning `null`, and upserts and returns the cached `MovieDetailDto` via `getOrFetchMovieByTmdbId`.
- `getStarterDeck(limit = 50)`: returns cached starter deck films with their genres (`MovieWithGenres[]`) ordered by `starter_deck_rank ASC`, returning `[]` if unseeded.

**BullMQ queue (`catalog-sync`, consumed only in `WorkerModule`)**:
- `sync-genres`: refreshes `genres` table.
- `refresh-movie`: payload `{ tmdbId: number, region: string }`, refreshes movie details, genres, and watch providers for `region` (15 second per fetch timeout; `400`/`401`/`403`/`404` throw `UnrecoverableError`; final retry failure trips 60 second `tmdb:circuit_open`).
- `seed-popular-catalog`: scheduled weekly (Sunday `04:00` UTC via `upsertJobScheduler`), refreshes genres, fetches pages of `/movie/popular` and `/movie/top_rated` (`en-US`, up to 15 pages each, cap 400 unique) plus starter deck IDs, and fans out individual `refresh-movie` jobs via `queue.addBulk` (avoiding BullMQ job lock timeouts).

**CLI seed command**:
- `pnpm --filter @movie-app/api seed:catalog` (dev via `tsx src/catalog/seed-catalog.cli.ts`, plus `seed:catalog:prod` via `node dist/catalog/seed-catalog.cli.js` in `apps/api/package.json`): boots `CatalogSeedModule`, runs `syncGenres()`, fetches and upserts all 50 films from `starter-deck.manifest.ts` (logging and skipping if any entry returns `404` or `adult: true`), reassigns `starter_deck_rank` `1..N` inside one short Postgres transaction (clearing prior ranks then setting new ranks), and fetches up to 15 pages each of `/movie/popular` and `/movie/top_rated` (`language=en-US`, availability region `'US'`, stopping at 400 unique films, skipping adult titles, null `poster_path`, and movies already fresh within 7 days).

### Value sourcing

| Action | Value produced / displayed | Source |
|---|---|---|
| `GET /v1/genres` | `genres[]` (`id`, `tmdbId`, `name`, `slug`) | `genres` table (Redis key `catalog:genres` 1 hour TTL, failing open to Postgres; seeded from TMDB `/3/genre/movie/list` on empty DB) |
| `GET /v1/movies/:idOrSlug` | Target `region` for watch providers | `?region=` query param (trimmed uppercase, validated against ISO 3166 alpha 2 allowlist) first; else `users.region` looked up inside `CatalogService` for `request.jwtIdentity.userId` (only when `@OptionalAuth()` verified a Bearer token and `users.deleted_at IS NULL`); else `'US'` |
| `GET /v1/movies/tmdb/:tmdbId` | Target `region` for watch providers | `?region=` query param first; else authenticated `request.user.region` (`@CurrentUser()`); else `'US'` |
| `MovieDetailDto` | `posterPath`, `backdropPath`, `credits.cast[].profilePath`, `availability.providers.*.logoPath` | Raw TMDB relative paths stored in `movies` and `movie_availability` (nullable); paired with constant `imageBaseUrl: "https://image.tmdb.org/t/p/"` |
| `MovieDetailDto` | `credits` (`directors`, `cast`) | `movies.credits` JSONB derived from TMDB `credits.crew` (`job === "Director"`) and top 10 `credits.cast` sorted by `order` |
| `MovieDetailDto` | `slug` | `movies.slug`, derived on first insert as NFD folded `<ascii-kebab-title>-<tmdb_id>` (fallback `movie-<tmdb_id>`), immutable on update |
| `MovieDetailDto` | `releaseDate`, `releaseYear`, `runtimeMinutes` | `movies.release_date` (`YYYY-MM-DD` else `null`), `movies.release_year` (first 4 digits of `releaseDate` else `null`), `movies.runtime_minutes` (TMDB `runtime > 0` else `null`) |
| `MovieDetailDto` | `availability` (`region`, `tmdbLink`, `providers`, `fetchedAt`) | `movie_availability` row for `(movie.id, resolvedRegion)`; `tmdbLink` from TMDB `watch/providers.results[region].link` (nullable); `providers` arrays default to `[]` |
| `MovieDetailDto` | `attribution` | Static object `{ tmdb: "This product uses the TMDB API but is not endorsed or certified by TMDB.", justWatch: "Streaming availability data provided by JustWatch via TMDB." }` |
| `GET /v1/movies/search` | `page`, `totalPages`, `totalResults`, `imageBaseUrl`, `results[]` | TMDB `/3/search/movie` (`include_adult=false`, `language=en-US`, `primary_release_year`), `totalPages = Math.min(tmdb.total_pages, 10)`, cached 15 minutes in Redis under `catalog:search:<sha256(normalizedQuery|year|page)>` where `normalizedQuery` is trimmed, lowercased, and whitespace collapsed; checks `tmdb:circuit_open` on cache miss |
| Starter deck seed | `starter_deck_rank` (`1..50`) | Static versioned manifest `apps/api/src/catalog/starter-deck.manifest.ts` (curated `tmdbId[]`, rank is 1 based index) |

### Key invariants

- Every TMDB list/search call sets `include_adult=false`; direct movie detail lookup rejects `adult === true` with `404 MOVIE_NOT_FOUND`.
- `movies.runtime_minutes` is always `null` or `> 0`; `movies.release_date` is always `null` or valid `YYYY-MM-DD`.
- `movies.slug` is non empty, lowercase ASCII alphanumeric with hyphens, ending in `-<tmdb_id>`, and immutable on subsequent upserts so public URLs never break.
- `movie_availability` always persists a row for a queried valid ISO 3166 alpha 2 region even when TMDB returns no offers, preventing repeated cache misses.
- Non seed `movies` upserts never touch `starter_deck_rank`; `seed:catalog` reassigns starter deck ranks atomically in one short transaction after all manifest movies are upserted.
- All TMDB outbound calls pass through `TmdbRateLimiterService` (shared Redis sliding window capped at 25 req/s with a 2 second key TTL for `noeviction` hygiene).
- `UUID_REGEX` guards `movies.id` vs `movies.slug` queries in `CatalogRepository` so slugs never trigger Postgres `22P02` errors.
- Route registration order in `MoviesController` places `/v1/movies/search` and `/v1/movies/tmdb/:tmdbId` before `/v1/movies/:idOrSlug`.

### Security model

- **Public reads**: `GET /v1/genres` and `GET /v1/movies/:idOrSlug` are marked `@Public()` for future SEO movie pages (Feature 13) and share links (Feature 12). `UserThrottlerGuard.getTracker()` always keys `@Public()` routes by `req.ip` (60 requests per minute) even when `@OptionalAuth()` populates `request.jwtIdentity`, preventing multi account IP bypass.
- **Optional auth on movie detail**: `GET /v1/movies/:idOrSlug` carries `@Public()` + `@OptionalAuth()`. `SupabaseJwtGuard` evaluates `@OptionalAuth()` before `IS_PUBLIC_KEY`: if a Bearer header is present, it attempts verification and attaches `request.jwtIdentity` on success, catching all token or JWKS errors so public reads never fail during auth outages.
- **Region allowlist**: `?region=` is validated against real ISO 3166 alpha 2 country codes (`trim().toUpperCase()`), blocking unauthenticated callers from enumerating fake codes (`ZZ`, `QQ`) to amplify TMDB calls.
- **Authenticated TMDB facing reads**: `GET /v1/movies/search` and `GET /v1/movies/tmdb/:tmdbId` require a valid active user (`SupabaseJwtGuard` + `ActiveUserGuard`, returning `401` if unauthenticated and `403 ACCOUNT_SCHEDULED_FOR_DELETION` if soft deleted) with per user throttling (30 requests per minute).
- **No public seed or force refresh routes**: Seeding runs only via CLI or weekly BullMQ scheduler; no HTTP param can force a synchronous TMDB refresh on a fresh row.
- **Secrets**: `TMDB_API_TOKEN` lives only in `apps/api` env vars and is never logged or exposed to `apps/web`.

### Configuration required

- `TMDB_API_TOKEN`: TMDB v4 Read Access Token (Bearer token for `https://api.themoviedb.org/3/...`), required in `apps/api` (`api`, `worker`, and CLI) and listed in `apps/api/.env.example`. Already planned in Spec 0001.
- Optional tuning defaults (hardcoded with env override support): `TMDB_RATE_LIMIT_RPS` (default `25`), `TMDB_TIMEOUT_MS` (default `5000`), `TMDB_WORKER_TIMEOUT_MS` (default `15000`).

### Critical test scenarios

- Happy path (seed and read): running `seed:catalog` populates `genres`, 50 starter deck films (`1..50`), and 300+ popular films; calling `GET /v1/movies/:slug` returns full `MovieDetailDto` from Postgres with zero TMDB calls, verifies **AC-1**, **AC-2**, **AC-4**.
- Cold miss and single flight deduplication: two concurrent authenticated calls to `GET /v1/movies/tmdb/:tmdbId` for an uncached movie trigger only one TMDB upstream call via the Redis single flight lock and persist one `movies` row cleanly, verifies **AC-3**, **AC-5**.
- Stale while revalidate, region miss, and circuit breaker: a stale movie with existing availability enqueues a `refresh-movie` job (`removeOnComplete: true`, `removeOnFail: true`, `attempts: 3`) and returns `200`; a stale movie with a missing region fetches synchronously; when `tmdb:circuit_open` is set or Redis enqueue times out, stale and cold reads return `503 TMDB_UNAVAILABLE` while fresh Postgres rows still return `200`, verifies **AC-4**, **AC-7**.
- Metadata normalization and slug immutability: a TMDB movie with `runtime: 0`, `release_date: ""`, accented or non Latin title, and no providers for `DE` persists `runtime_minutes: null`, `release_date: null`, folded ASCII or `movie-<tmdbId>` slug (preserved on update), and an empty `movie_availability` row for `DE`, verifies **AC-6**.
- Auth, optional auth, and region allowlist: unauthenticated `GET /v1/movies/search` and `GET /v1/movies/tmdb/550` return `401`; soft deleted user receives `403`; invalid `?region=ZZ` returns `400`; unauthenticated `GET /v1/movies/:slug` returns `200` with `'US'` and IP throttling; authenticated `GET /v1/movies/:slug` without `?region=` uses `users.region` while staying IP throttled, verifies **AC-2**, **AC-3**.
- Offline OpenAPI contract: `pnpm openapi:generate` succeeds with no live DB, Redis, or `TMDB_API_TOKEN` (mocking `CatalogService` cleanly), and `packages/api-client` builds with zero drift, verifies **AC-8**.

## Build plan

Ordered as **Tracer Bullet** vertical slices: stand up the core TMDB client and single movie upsert first, wire the HTTP endpoints and OpenAPI client second, add the BullMQ worker refresh and circuit breaker third, and finish with the curated starter deck and popular catalog CLI seeder.

1. Build `TmdbClientService` (native Node 24 `fetch`, `AbortSignal` timeouts, `include_adult=false`, `language=en-US`, typed TMDB response mappers, error classification) plus `TmdbRateLimiterService` (shared Redis sliding window at 25 req/s with 2s key TTL, token safe 30s Lua single flight lock with 5s HTTP wait loop, and 60s `tmdb:circuit_open` helper) inside `CatalogCoreModule`, satisfies **AC-5**, **AC-6**, **AC-7**.
2. Build `CatalogRepository` (`UUID_REGEX` guard, inline genre upsert, transactional idempotent movie + `movie_genres` + `movie_availability` upsert preserving `starter_deck_rank` and `slug`, atomic starter deck rank transaction) and `CatalogService` (freshness checks, SWR enqueue with 2s timeout, `resolveMovieByTitleAndYear`, `getStarterDeck`, `users.region` lookup) inside `CatalogCoreModule`, satisfies **AC-2**, **AC-3**, **AC-4**, **AC-6**.
3. Add `@OptionalAuth()` to `SupabaseJwtGuard` (evaluated before `IS_PUBLIC_KEY`, catching errors) and keep `UserThrottlerGuard` IP keyed on `@Public()` routes; implement `CatalogHttpModule` (`GenresController`, `MoviesController`, ISO 3166 alpha 2 region validation, explicit `@nestjs/swagger` DTOs), wire into `ApiModule`, update offline `src/openapi.ts`, and regenerate `packages/api-client`, satisfies **AC-2**, **AC-3**, **AC-8**.
4. Implement `CatalogSyncModule` and `CatalogSyncProcessor` on BullMQ queue `catalog-sync` in `WorkerModule` (`sync-genres`, `refresh-movie` with 15s per fetch timeout and `UnrecoverableError` on `4xx`, weekly `seed-popular-catalog` fan out via `queue.addBulk`, and final failure circuit trip), satisfies **AC-4**, **AC-7**.
5. Author the curated 50 film `starter-deck.manifest.ts`, `CatalogSeedModule`, and standalone CLI script `apps/api/src/catalog/seed-catalog.cli.ts` (`seed:catalog` and `seed:catalog:prod` in `apps/api/package.json`) to sync genres, starter deck ranks `1..50`, and up to 400 popular and top rated TMDB films idempotently, satisfies **AC-1**, **AC-6**.

## Consequences

**Positive**:
- Zero database migrations needed: builds directly on the verified Spec 0002 schema.
- Fresh movie detail and genre reads hit only Postgres (and Redis for genres/search), staying resilient even if Redis or TMDB has a brief blip.
- Shared Redis rate limiting, single flight locks, and ISO 3166 alpha 2 validation protect against TMDB `429` errors and unauthenticated scraping amplification.
- Clean module split (`CatalogCoreModule`, `CatalogHttpModule`, `CatalogSyncModule`, `CatalogSeedModule`) preserves the `ApiModule` vs `WorkerModule` boundary and unblocks Features 7, 8, 10, and 11 immediately.

**Negative / tradeoffs**:
- Returning `503 TMDB_UNAVAILABLE` on stale reads while `tmdb:circuit_open` is set means a prolonged TMDB outage will fail requests for movies whose 7 day metadata or 24 hour availability TTL has expired, rather than showing older cached data.
- A static starter deck manifest requires a small code edit and re seed if you later want to swap starter deck films.
- Adding `@OptionalAuth()` to `SupabaseJwtGuard` and `@Public()` IP tracking to `UserThrottlerGuard` touches the global auth pipeline and requires careful verification in `/check verify`.

**Neutral**:
- `movie_embeddings` remains empty until Feature 11 (Vibe search) adds Gemini embedding generation on top of cached `movies` rows.
- Developers running locally need a free TMDB v4 Read Access Token in `apps/api/.env` to run `seed:catalog` and live TMDB lookups.

## Follow-up

- [ ] Obtain a TMDB v4 Read Access Token (`TMDB_API_TOKEN`) from your TMDB account settings and add it to local `apps/api/.env` and Railway environment variables before running `seed:catalog`.
- [ ] In Feature 14, display the TMDB logo and JustWatch streaming attribution notice in the app footer and legal pages as required by TMDB terms of use.
