# Verification plan: 0005. Sync and cache the TMDB movie catalog locally

Run these live checks against local Postgres (`:54322`), local Redis (`:6379`), `apps/api` (`:3001`), and `apps/api` worker (`dev:worker`) with a valid `TMDB_API_TOKEN` in `apps/api/.env`:

1. **CLI catalog seed and idempotency (`AC-1`, `AC-6`)**:
   - Run `pnpm --filter @movie-app/api seed:catalog`.
   - Confirm `genres` has official TMDB movie genres, `movies` has 50 rows with `starter_deck_rank` `1..50` and at least 300 total rows, zero rows have `runtime_minutes <= 0`, and zero bulk seeded rows have `poster_path IS NULL`.
   - Re run `pnpm --filter @movie-app/api seed:catalog` and confirm it exits `0`, skips already fresh rows, and causes no duplicate rows or `movies_starter_deck_rank_uidx` collisions.

2. **Public genres and movie detail with region resolution (`AC-2`)**:
   - `GET /v1/genres` without an `Authorization` header returns `200` with sorted genres.
   - `GET /v1/movies/<known-slug>` without `Authorization` or `?region=` returns `200` with `region: "US"`, `credits` (`cast.length <= 10`), `genres`, `availability`, `imageBaseUrl`, and `attribution` (`tmdb` + `justWatch`).
   - `GET /v1/movies/<known-slug>?region=de` normalizes to `DE`, returns `200` with `region: "DE"`, and persists a `movie_availability` row for `DE` (even if all provider arrays are empty).
   - `GET /v1/movies/<known-slug>?region=ZZ` returns `400` (rejected by ISO 3166 alpha 2 allowlist).
   - Authenticated `GET /v1/movies/<known-slug>` (without `?region=`, using a test user whose `users.region` is `"GB"`) returns `200` with `region: "GB"`.

3. **Authenticated search and TMDB lookup (`AC-3`, `AC-5`)**:
   - Unauthenticated `GET /v1/movies/search?q=Inception` and `GET /v1/movies/tmdb/27205` return `401`.
   - Authenticated `GET /v1/movies/search?q=Inception&year=2010` returns `200` with `totalPages <= 10`, `imageBaseUrl`, and matching results cached in Redis (`catalog:search:*`) without inserting unclicked search results into `movies`.
   - Two concurrent authenticated `GET /v1/movies/tmdb/<uncached-tmdb-id>` requests return `200`, persist one `movies` row, and trigger only one outbound TMDB detail call via the single flight lock.

4. **Stale while revalidate, region miss, and TMDB failure circuit (`AC-4`, `AC-7`)**:
   - Update one cached movie's `tmdb_synced_at` to 8 days ago in Postgres and call `GET /v1/movies/<slug>` (for an already cached region) with worker running: returns `200` immediately and `tmdb_synced_at` updates to `now()` in the background (`removeOnComplete: true`).
   - Set `tmdb:circuit_open` in Redis (or test with an invalid `TMDB_API_TOKEN`): a fresh cached movie still returns `200`, while a stale movie or uncached `GET /v1/movies/tmdb/<uncached-id>` returns `503` with `code: "TMDB_UNAVAILABLE"`.
   - Verify a TMDB `404` (`GET /v1/movies/tmdb/999999999`) returns `404` (`MOVIE_NOT_FOUND`) and does NOT set `tmdb:circuit_open`.

5. **OpenAPI offline generation and client drift (`AC-8`)**:
   - Run `pnpm openapi:generate` without `TMDB_API_TOKEN`, `DATABASE_URL`, or `REDIS_URL` exported, and confirm `packages/api-client` builds and typechecks cleanly with zero git diff drift.
