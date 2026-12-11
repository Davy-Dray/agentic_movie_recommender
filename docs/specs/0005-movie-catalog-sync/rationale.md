# Rationale: 0005. Sync and cache the TMDB movie catalog locally

## Context

The movie recommendation app relies on TMDB for film metadata, posters, credits, genres, and regional watch providers. Every core Slice 1 through Slice 6 feature depends on this catalog: swipe onboarding needs a curated starter deck of diverse films, personalized recommendations and Letterboxd CSV imports need to resolve movie titles to real TMDB IDs, movie detail pages need cast and regional streaming links, and public SEO pages need fast unauthenticated movie reads.

Several constraints from the existing architecture shape this design:
- `apps/api` runs as two separate Railway processes (`ApiModule` for HTTP and `WorkerModule` for BullMQ background jobs) sharing one Supabase Postgres database and one Redis instance (`noeviction`).
- Railway sits roughly 8 to 15ms from Frankfurt Supabase, so reads should avoid sequential N+1 queries and never wait on external TMDB round trips when cached data is fresh.
- TMDB enforces request rate limits (roughly 40 to 50 requests per second per IP) and requires attribution for metadata and JustWatch streaming data.
- The Postgres schema (`movies`, `genres`, `movie_genres`, `movie_availability`) is already defined and migrated from Spec 0002 with strict CHECK constraints (`runtime_minutes > 0`, `region ~ '^[A-Z]{2}$'`, unique `tmdb_id`, unique `slug`, partial unique `starter_deck_rank`).
- You also prefer not to show outdated movie or streaming data during a TMDB outage (returning `503` when TMDB cannot be reached for a stale or uncached item) while keeping fresh cached reads fast and resilient.

Without a single coordinated catalog layer, each downstream feature would duplicate TMDB fetch logic, risk bursting past TMDB rate limits across `api` and `worker`, or store inconsistent slugs, runtimes, and regional availability.

## Options considered

### Option 1: On demand synchronous TMDB proxy with Postgres read through cache

Fetch movies from TMDB synchronously on HTTP requests whenever a row is missing or older than its TTL, with no background worker refresh and only a minimal starter deck seed.

**Pros**:
- Smallest initial footprint with no BullMQ catalog queue or worker processor.
- Always serves fresh data on stale reads without needing a circuit breaker for stale rows.

**Cons**:
- Users pay TMDB network latency (often 200 to 600ms) on every stale page load and whenever a popular film's 24 hour watch provider TTL expires.
- No coordinated background refresh for genres or popular titles, leaving early browsing with frequent cold misses.

### Option 2: Dedicated `CatalogModule` with native `fetch` TMDB client, shared Redis rate limiter, and BullMQ stale while revalidate worker

Create one `CatalogModule` in `apps/api` using native Node 24 `fetch`, a shared Redis sliding window rate limiter (25 requests per second) and 30 second single flight lock, Postgres read caching with stale while revalidate refreshes in `WorkerModule` (7 days metadata, 24 hours regional availability), a 60 second Redis circuit breaker so stale reads fail with `503` when TMDB is unreachable, and a CLI seed script for genres, a curated 50 film starter deck, and 300 to 500 popular films.

**Pros**:
- Zero new npm dependencies and zero database migrations (reuses Node 24 `fetch`, `ioredis`, BullMQ, and Spec 0002 tables).
- Fresh reads never touch TMDB, and stale reads during normal operation never block user page loads.
- Shared Redis pacing and single flight locking prevent TMDB `429` bursts across `api`, `worker`, and CLI seeding.
- Curated static starter deck manifest guarantees high taste diversity for Feature 7 swipe onboarding.

**Cons**:
- More moving parts than a pure synchronous proxy (adds `catalog-sync` BullMQ queue, Redis limiter, and circuit breaker state).
- Failing stale reads with `503` while the TMDB circuit is open sacrifices browse availability for expired rows during an upstream TMDB outage.

### Option 3: Bulk daily TMDB export ingestion with a third party TMDB SDK wrapper

Download TMDB's full daily movie ID export (~900,000+ entries), ingest thousands of films upfront using a third party npm wrapper (such as `tmdb-ts`), and serve all search and detail views purely from Postgres.

**Pros**:
- Local Postgres search works completely offline with zero live TMDB calls after ingestion.

**Cons**:
- Massive upfront sync time and TMDB API volume (hundreds of thousands of detail and watch provider calls) that risks IP throttling and bloats Supabase storage well before launch.
- Adds a third party SDK dependency that can lag behind TMDB API changes and hides timeout and retry control.

## Rationale

Option 2 fits the existing two process NestJS and BullMQ architecture without adding new infrastructure or npm packages. Reusing native Node 24 `fetch` inside `TmdbClientService` gives exact control over `AbortSignal` timeouts, `append_to_response=credits,watch/providers` batching (cutting per movie TMDB calls from three down to one), and strict DTO normalization that matches Spec 0002 CHECK constraints.

Seeding a curated 50 film starter deck plus 300 to 500 popular and top rated films via a standalone CLI script strikes the right balance between Option 1 (too sparse for early browsing and onboarding) and Option 3 (premature bulk ingestion that overwhelms Supabase Free or Pro storage and TMDB quotas). Keeping the starter deck as a versioned static manifest in git makes Feature 7 onboarding deterministic and easy to tune.

Combining stale while revalidate (7 days for movie metadata, 24 hours for regional watch providers) with a 60 second Redis circuit breaker (`tmdb:circuit_open`) satisfies both your latency goal and your freshness constraint: normal traffic never waits on TMDB, fresh Postgres rows keep serving even if Redis or TMDB has a blip, and stale or cold reads fail fast with `503 TMDB_UNAVAILABLE` whenever TMDB is actually unreachable so users do not see outdated streaming availability. Deferring Gemini `movie_embeddings` keeps Feature 6 decoupled from AI model choices until Feature 11 designs vibe search.
