# Rationale: 0007. Import Letterboxd ratings CSV into taste profiles and feed

## Context

Many movie fans already track hundreds of rated films on Letterboxd. Asking them to start from scratch by swiping 50 starter deck cards leaves rich taste history unused. Feature 8 lets users export their Letterboxd zip, upload `ratings.csv` (or `diary.csv`) during onboarding or later from Account settings, match those films against our catalog, and immediately sharpen their personalized feed.

Key constraints shaping this design:
- Spec 0002 already created `user_taste_signals` (`source = 'letterboxd'`, half star `rating`, `watched_on`), `user_movies` (`status = 'watched'`), and `background_jobs` (`type = 'letterboxd_import'`, `progress: { processedRows, totalRows }`, `result_summary: { matchedCount, unmatchedCount, skippedCount }`).
- Resolving up to 500 films against TMDB takes several seconds to tens of seconds when titles are not yet in local Postgres, so processing must run in `WorkerModule` with live progress polling rather than blocking an HTTP request.
- Letterboxd exports include quirks: UTF 8 BOM headers, commas inside quoted movie titles, `diary.csv` rows with blank ratings or rewatches, and occasional festival vs theatrical year offsets.

## Options considered

### Option 1: Synchronous CSV parsing and TMDB resolution inside HTTP request

Parse the CSV and resolve all rows inside `POST /v1/imports/letterboxd` before returning HTTP `200`.

**Pros**:
- No BullMQ `letterboxd-import` queue or worker processor needed.

**Cons**:
- Resolving 200 to 500 uncached titles easily exceeds Railway and Vercel HTTP timeouts and gives users zero progress feedback.

### Option 2: Multipart CSV upload (`POST /v1/imports/letterboxd`) with a zero dependency RFC 4180 parser and async BullMQ `letterboxd-import` worker updating Postgres `background_jobs`

Buffer up to 2 MB via Multer `FileInterceptor`, serialize active imports and the 5/day UTC quota via `FOR UPDATE` on `users`, enqueue on `letterboxd-import`, parse and validate headers/rows in `WorkerModule` using a dedicated RFC 4180 parser, resolve in parallel batches of 5 (local Postgres first, then TMDB), upsert `user_taste_signals` + `user_movies` (preserving `dismissed`), and auto trigger a recommendation refresh once `matchedCount >= 5`.

**Pros**:
- Zero new database migrations and zero new runtime npm packages.
- Reuses `CatalogService.resolveMovieByTitleAndYear`, `GET /v1/jobs/:jobId`, and `RecommendationsService.triggerRefresh` cleanly.
- Keeps the HTTP upload endpoint thin and responsive while giving live row by row progress in Postgres.

**Cons**:
- Invalid CSV headers surface via the polled `background_jobs` error (~1 to 2 seconds) instead of an instant HTTP `400`.
- Storing raw `csvText` transiently in Redis BullMQ job data requires `removeOnComplete: true, removeOnFail: true` so memory stays bounded under `noeviction`.

### Option 3: Upload CSV to Supabase Storage, then stream from worker

Upload the file to a private Supabase Storage bucket and pass the storage object path to the worker.

**Pros**:
- Keeps Redis payloads tiny even for multi megabyte CSVs.

**Cons**:
- Adds Supabase Storage bucket provisioning, signed URL / cleanup lifecycle, and extra failure modes for files capped at 2 MB.

## Rationale

Option 2 fits the existing two process NestJS and BullMQ architecture with zero extra infrastructure, zero migrations, and zero new npm packages. With a 2 MB file size limit and `removeOnComplete: true, removeOnFail: true`, passing the validated UTF 8 CSV string in the BullMQ job payload is far simpler than introducing Supabase Storage for Slice 2. Resolving in parallel batches of 5 against our local Postgres catalog first (added in Feature 7's optimization) makes popular films match in milliseconds while staying well within our 25 req/s TMDB rate limiter.
