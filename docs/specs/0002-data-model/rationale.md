# 0002. Rationale: core relational and vector data model

## Context

> ⚠️ Premise note: Soft deleting users with a 30 day grace period adds query overhead across every active endpoint and public share link read (each must filter `users.deleted_at IS NULL`), and requires coordinating account recovery with Supabase Auth during those 30 days. Hard deleting immediately is simpler and avoids ghost rows. Because you chose the 30 day recovery window, this schema mitigates the risk with a strict CHECK constraint pairing `deleted_at` and `purge_after`, a partial index for the daily purge worker, and a hard rule that public share reads hide links whenever `users.deleted_at IS NOT NULL`.

The Movie Recommendation App delivers seven vertical slices on top of one shared Supabase Postgres database (with `pgvector`) managed through Drizzle ORM in `packages/db`. Those slices cover user accounts and region settings, TMDB catalog caching with regional streaming availability, swipe onboarding, Letterboxd CSV rating imports, watchlist/watched/dismissed tracking, personalized recommendations with cached AI reasons, natural language vibe search, shareable public links, public SEO movie and curated vibe pages, and Postgres backed background job status.

Several technical forces from Spec 0001 shape the schema directly. First, the NestJS API and worker run on Railway (EU West) while Postgres sits in Supabase Frankfurt (`eu-central-1`), adding roughly 8 to 15ms per round trip, so tables and indexes must minimize sequential N+1 queries. Second, every `public` table must enable Row Level Security with zero PostgREST policies, and Drizzle Kit runs with `schemaFilter: ["public"]` so it never touches Supabase's internal `auth` schema. Third, EU hosting and consumer accounts place user emails and profiles under GDPR, requiring predictable, complete removal on account purge.

Without settling entities, primary keys, foreign key indexes, constraints, and vector storage now, early slices would invent ad hoc tables that collide when Letterboxd imports, vibe search, and public sharing land.

## Options considered

### Option 1: Slice 1 minimal schema with incremental migrations

Create only `users`, `movies`, `user_taste_signals`, and `user_recommendations` in Feature 3, deferring genres, streaming availability, `user_movies`, `movie_embeddings`, vibe searches, curated vibes, share links, and background jobs to later slice migrations.

**Pros**:
- Smallest initial migration and fastest Feature 3 build.
- Avoids unused tables in Postgres during Slice 1.

**Cons**:
- High risk of breaking migrations when Slice 2 (Letterboxd import), Slice 3 (watchlist/watched/dismissed), and Slice 6 (share links) require splitting or altering early tables.
- Does not meet Feature 3's scope goal of supporting onboarding, feed generation, vibe search, watchlist tracking, and public sharing without a breaking migration.

### Option 2: Full foundation relational plus `pgvector` schema with normalized genres and separated library and taste tables

Define all 15 core tables in one clean foundation migration in `packages/db`: UUID primary keys everywhere, normalized `genres` and `movie_genres`, typed JSONB for top cast/directors (`movies.credits`) and regional watch providers (`movie_availability`), a dedicated `movie_embeddings` table with `vector(768)` and an HNSW cosine index, separated `user_movies` (exclusive library state) and `user_taste_signals` (swipes plus ratings), active `user_recommendations`, normalized `vibe_searches`/`curated_vibes` with a unified `share_links` table, and one `background_jobs` table.

**Pros**:
- Every planned slice from onboarding through public SEO and sharing has a stable, foreign key enforced home from day one.
- Clean query patterns: one indexed lookup on `user_movies` excludes watched and dismissed picks; one row read on `movie_availability` serves movie details; `movie_embeddings` supports model upgrades without touching `movies`.
- All foreign keys are indexed up front, keeping joins and 30 day cascade purges fast.

**Cons**:
- Larger initial schema and migration to review and test before Slice 1 ships.
- Regional streaming availability stored as JSONB per `(movie_id, region)` is optimized for movie detail display rather than SQL filtering across streaming providers.

### Option 3: Document heavy JSONB schema with combined `user_movies` table

Collapse genres, credits, watch providers, embeddings, and vibe search results into JSONB columns on fewer tables (`users`, `movies`, `user_movies`, `vibe_searches`, `share_links`), storing swipe, rating, and watchlist state on one combined `user_movies` row.

**Pros**:
- Fewest tables and joins to write in Drizzle.
- Simple single table queries for basic profile and movie detail reads.

**Cons**:
- Loses foreign key integrity on vibe search results and makes genre filtering and taste profile summaries awkward.
- Overwriting a combined `user_movies` row loses earlier swipe history when a user later imports a Letterboxd rating or changes watchlist status.
- Placing `vector(768)` directly on `movies` bloats routine TMDB metadata updates and complicates embedding model upgrades.

## Rationale

Option 2 directly matches the project's constraints and your design choices. Because the app spans seven slices that all read from the same core movie and user graph, locking in the 15 relational tables now eliminates breaking migrations later while keeping each table focused on one responsibility.

Several specific sub decisions follow the same balance of operational simplicity and relational integrity:

- **UUID primary keys across all tables (with unique integer `tmdb_id` on `movies` and `genres`)**: keeps API DTOs and Drizzle types uniform, avoids leaking sequential counts in public URLs, and decouples internal foreign keys from TMDB.
- **Normalized `genres`/`movie_genres` plus JSONB `credits` on `movies`**: supports fast indexed genre filtering and taste summaries without syncing and maintaining a massive `people` and `movie_credits` graph that no planned slice queries independently.
- **One `movie_availability` row per `(movie_id, region)` with typed JSONB providers**: aligns with how TMDB returns regional watch providers in one payload, giving fast single row reads on movie detail pages and simple upserts on TTL refresh.
- **Dedicated `movie_embeddings` table with `vector(768)` and an HNSW cosine index**: `gemini-embedding-001` supports 768 dimension Matryoshka vectors, halving index RAM and storage compared to 1536 dimensions while fitting cleanly inside Supabase Postgres HNSW limits, and `content_hash` prevents redundant Gemini embedding calls on unchanged metadata.
- **Plain `uuid` PK on `public.users` with no cross schema FK to `auth.users`**: honors Drizzle Kit's `schemaFilter: ["public"]` boundary from Spec 0001 so local and CI migrations stay self contained, while the 30 day purge worker cleanly deletes `public.users` (triggering indexed `ON DELETE CASCADE`) before calling `auth.admin.deleteUser()`.
- **Unified `share_links` and `background_jobs` tables**: avoids duplicating slug lookup and job polling logic across watchlist vs vibe shares and CSV import vs recommendation refresh jobs, while Postgres CHECK constraints enforce valid target references.
