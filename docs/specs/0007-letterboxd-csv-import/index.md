# 0007. Import Letterboxd ratings CSV into taste profiles and feed

**Date**: 2026-12-14
**Status**: Accepted

## Summary

This spec defines how signed in users upload their Letterboxd `ratings.csv` (or `diary.csv`) export file from `/onboarding` or `/account`, parse and validate it asynchronously in a BullMQ worker, match each film against our local Postgres catalog and TMDB, persist star ratings and watched status, and refresh their personalized feed automatically. Reusing Spec 0002 tables (`user_taste_signals`, `user_movies`, `background_jobs`) and Spec 0005/0006 services requires zero database migrations and zero new runtime npm packages.

## Requirements

**User stories**:
- As a Letterboxd user, I want to upload my `ratings.csv` (or `diary.csv`) during onboarding or later from Account settings so Reel learns my full film history in seconds.
- As a user, I want clear progress and a final summary showing how many films matched, how many could not be matched, and how many unrated or malformed rows were skipped, plus clear error messages if I upload the wrong file.
- As a returning user, I want re importing an updated Letterboxd CSV to update my ratings idempotently without duplicating rows or overwriting films I dismissed, and to refresh my personalized feed automatically.

**Acceptance criteria**:
- **AC-1**: `POST /v1/imports/letterboxd` (authenticated, `multipart/form-data`, field `file`) accepts a CSV upload up to `2 * 1024 * 1024` bytes (2 MiB), rejecting oversized uploads with `413 FILE_TOO_LARGE` and missing, 0 byte, whitespace/BOM only, NUL byte, or invalid UTF 8 files with `400 INVALID_CSV_FILE` (via a Multer upload exception filter preserving `ErrorResponseDto.code`). Inside a `SELECT id FROM public.users WHERE id = $1 AND deleted_at IS NULL FOR UPDATE` transaction, it auto fails stale `queued`/`running` import jobs older than 10 minutes, returns `202` with the existing `jobId` and current `importsRemainingToday` if an import is already active, enforces a max of 5 non failed imports per UTC day (`429 IMPORT_QUOTA_EXCEEDED`), inserts `background_jobs` (`type = 'letterboxd_import'`, `status = 'queued'`), commits, and enqueues on BullMQ queue `letterboxd-import` (`jobId: bgJob.id`, 2s timeout, marking `failed` + returning `503 JOB_QUEUE_UNAVAILABLE` on enqueue failure).
- **AC-2**: `LetterboxdImportProcessor` in `WorkerModule` (queue `letterboxd-import`, `lockDuration: 300_000`, `attempts: 2`, exponential backoff `5000ms`, `removeOnComplete: true`, `removeOnFail: true`) claims the job conditionally (`WHERE id = $1 AND status = 'queued'` on attempt 0), loads `users.region` with `deleted_at IS NULL`, parses the CSV via a dedicated RFC 4180 parser (handling UTF 8 BOM, trimmed headers, trailing blank lines, quoted commas, `""` escapes, CRLF/LF), validates required `Name` and `Rating` headers, filters valid half star ratings via strict regex (counting unrated, invalid rating, or blank title rows in `skippedCount`), deduplicates by `(normalizeTitleForMatch(title), year)` keeping the most recent valid `watchedOn` date (breaking ties by later row index, counting overwritten duplicates in `skippedCount`), and enforces `1 <= totalRows <= 500` on deduplicated rated rows (failing cleanly with `UnrecoverableError` and safe `error_message` without burning daily quota).
- **AC-3**: Immediately after CSV validation, the worker initializes `background_jobs.progress` to `{ type: "letterboxd_import", processedRows: 0, totalRows }`, then resolves rated rows in parallel batches of 5 via `CatalogService.resolveMovieByTitleAndYear(row.title, row.year, user.region, { mode: "worker" })` (local Postgres first, then TMDB), catching `TmdbNotFoundError` per row (`unmatchedCount`), deduplicating resolved `movies.id` values across the import (preventing Postgres `21000` conflict errors and double counting), and updating `progress` + `updated_at` after each batch. Top level error handling marks the job `failed` on `UnrecoverableError` or the final retry attempt and trips `tmdb:circuit_open` on terminal `TmdbUnavailableError`.
- **AC-4**: Each uniquely matched film upserts into `user_taste_signals` (`source = 'letterboxd'`, `sentiment = NULL`, `rating` in `0.5..5.0`, calendar validated `watched_on` from `Watched Date` else `Date` or `null`, explicit `updated_at = now()`) and upserts `user_movies` (`status = 'watched'`, upgrading `watchlist` to `watched` while preserving `dismissed`), finalizing `progress.processedRows = totalRows` and `result_summary: { type: "letterboxd_import", matchedCount, unmatchedCount, skippedCount }` on completion.
- **AC-5**: When an import finishes with `matchedCount >= 5`, the worker commits `background_jobs.status = 'completed'` and sets `users.onboarding_completed_at = now()` (if still null) FIRST, and then calls `RecommendationsService.triggerRefresh(userId)` inside a `try/catch` that logs and ignores any error (`429`, `503`, etc.) so the completed import is never rolled back or failed.
- **AC-6**: `GET /v1/jobs/:jobId` (and `toBackgroundJobDto`) returns `oneOf` union DTOs for both `recommendation_refresh` and `letterboxd_import` `progress` and `resultSummary` (registered with `@ApiExtraModels`). `GET /v1/imports/letterboxd/latest` (authenticated) auto fails any stale `letterboxd_import` job (`>10 min`) and returns the user's single most recent `letterboxd_import` job (or `null`), `importsRemainingToday`, and `dailyImportLimit` (`5`).
- **AC-7**: `apps/web` provides a reusable `LetterboxdImportCard` component mounted below `SwipeDeck` on `/onboarding` and between Profile and Delete sections on `/account`, featuring a `.csv` file picker with 2 MiB client guard, explicit "Import CSV" submit button using a `FormData` `bodySerializer`, indeterminate "Preparing import..." state when `progress === null`, 2 second job polling tracked via `pollingJobId` + `handledJobIdsRef` (preventing repeat toasts on historical jobs), matched/unmatched/skipped summary, `X/5 imports remaining today`, error display, `meQueryKey(userId)` cache update + primary "View your feed" CTA on `/onboarding` once `matchedCount >= 5` (and helpful guidance when `< 5`).
- **AC-8**: All new endpoints and union job DTOs are documented with explicit `@nestjs/swagger` decorators (`@ApiConsumes("multipart/form-data")`, `@ApiBody`, `@ApiExtraModels`), `src/openapi.ts` mocks `ImportsService` cleanly offline, and `packages/api-client` is regenerated with zero OpenAPI drift.

## Decision

**Chosen option**: Option 2: Multipart CSV upload (`POST /v1/imports/letterboxd`) with a zero dependency RFC 4180 parser and async BullMQ `letterboxd-import` worker updating Postgres `background_jobs`

Build a clean module split in `apps/api/src/imports/` (`ImportsCoreModule`, `ImportsHttpModule`, `ImportsWorkerModule`) reusing Spec 0002 tables with zero migrations, Spec 0005 `CatalogService.resolveMovieByTitleAndYear`, and Spec 0006 `JobsController` + `RecommendationsService`, with a shared `LetterboxdImportCard` UI on `/onboarding` and `/account`.

**Implementation skills**: `nestjs-best-practices` (`Kadajett/agent-nestjs-skills`, `.agents/skills/nestjs-best-practices/`) · `supabase-postgres-best-practices` (`supabase/agent-skills`, `.agents/skills/supabase-postgres-best-practices/`) · `vercel-react-best-practices` (`vercel-labs/agent-skills`, `.agents/skills/vercel-react-best-practices/`) · `tanstack-query` (`tanstack-skills/tanstack-skills`, `.agents/skills/tanstack-query/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

### Module boundaries (`apps/api/src/imports/`)

- `ImportsCoreModule.register({ withQueue?: boolean })`: exports `ImportsRepository` and `ImportsService` (plus `BullModule.registerQueue({ name: "letterboxd-import" })` when `withQueue: true`; no HTTP controllers, no `@Processor`).
- `ImportsHttpModule` (imported by `ApiModule`): imports `ImportsCoreModule.register({ withQueue: true })`; mounts `ImportsController` with a Multer upload exception filter mapping `413 FILE_TOO_LARGE` and `400 INVALID_CSV_FILE`.
- `ImportsWorkerModule` (imported by `WorkerModule`): imports `ImportsCoreModule.register({ withQueue: true })`, `CatalogCoreModule.register({ withQueue: true })`, and `RecommendationsCoreModule.register({ withQueue: true })`; mounts `LetterboxdImportProcessor`.

### Data model sketch

Reuses Spec 0002 tables with **zero new migrations**:

| Entity | Primary key | Foreign keys | Role in Feature 8 |
|---|---|---|---|
| `user_taste_signals` | `id` (`uuid`) | `user_id -> users.id`, `movie_id -> movies.id` | Unique `(user_id, movie_id, source)`. Writes `source = 'letterboxd'`, `sentiment = NULL`, `rating` (`0.5` to `5.0`, half star steps), `watched_on` (calendar validated `YYYY-MM-DD` or `null`), `updated_at = now()`. |
| `user_movies` | `id` (`uuid`) | `user_id -> users.id`, `movie_id -> movies.id` | Unique `(user_id, movie_id)`. Inserts `status = 'watched'`; on conflict updates `status = 'watched'` ONLY when existing `status <> 'dismissed'`. |
| `background_jobs` | `id` (`uuid`) | `user_id -> users.id` | Tracks `type = 'letterboxd_import'`, `status`, `progress: { type: "letterboxd_import", processedRows, totalRows }`, `result_summary: { type: "letterboxd_import", matchedCount, unmatchedCount, skippedCount }`, `error_message`, `updated_at`. |
| `users` | `id` (`uuid`) | None | Locked with `FOR UPDATE` (`deleted_at IS NULL`) on upload trigger; `onboarding_completed_at` set to `now()` when `matchedCount >= 5` and still null. |

### Safe worker error messages (`SAFE_IMPORT_ERRORS`)

- Stale timeout (`>10 min`): `"Previous Letterboxd import timed out. Please try uploading again."`
- Queue unavailable: `"Could not queue your Letterboxd import. Please try again."`
- Invalid CSV syntax: `"Could not parse this CSV file. Export ratings.csv or diary.csv from Letterboxd and try again."`
- Missing headers: `"Missing required Letterboxd columns (Name and Rating). Please upload ratings.csv or diary.csv."`
- Zero valid rated rows: `"No rated movies were found in this CSV file. Please upload ratings.csv or a diary.csv with star ratings."`
- Over 500 rated rows: `"This CSV has more than 500 unique rated films. Please trim it to 500 or fewer rows and try again."`
- Catalog outage: `"Our movie catalog is temporarily unavailable. Please try importing again shortly."`
- Inactive user: `"Account is no longer active."`

### API surface

| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `/v1/imports/letterboxd` | `POST` | `multipart/form-data` `file` (CSV, max `2 * 1024 * 1024` bytes) | `202` `LetterboxdImportResponseDto` (`{ jobId, status, importsRemainingToday }`) | Bearer JWT + ActiveUser (10/min) | `400 INVALID_CSV_FILE`, `401`, `403`, `413 FILE_TOO_LARGE`, `429 IMPORT_QUOTA_EXCEEDED`, `503 JOB_QUEUE_UNAVAILABLE` |
| `/v1/imports/letterboxd/latest` | `GET` | None | `LatestLetterboxdImportResponseDto` (`{ job: BackgroundJobDto \| null, importsRemainingToday, dailyImportLimit }`) | Bearer JWT + ActiveUser (60/min) | `401`, `403` |
| `/v1/jobs/:jobId` (extended) | `GET` | `jobId: uuid` (`ParseUUIDPipe`) | `BackgroundJobDto` (`@ApiExtraModels` + `oneOf` for `RecommendationRefreshProgressDto \| LetterboxdImportProgressDto` and `RecommendationRefreshResultSummaryDto \| LetterboxdImportResultSummaryDto`) | Bearer JWT + ActiveUser (120/min) | `400`, `401`, `403`, `404 JOB_NOT_FOUND` |

### Value sourcing

| Action | Value produced / displayed | Source |
|---|---|---|
| `POST /v1/imports/letterboxd` | `csvText` | Uploaded multipart `file.buffer` (`<= 2 MiB`), checked for `length > 0`, no NUL bytes (`\0`), fatal UTF 8 decode (`new TextDecoder("utf-8", { fatal: true })`), and non empty trimmed/BOM stripped text |
| `LetterboxdImportProcessor` | `title`, `year`, `rating`, `watchedOn` | RFC 4180 CSV columns (trimmed, case insensitive): `Name` (required), `Year` (optional int `1888..2100`, else `undefined`), `Rating` (strict regex `/^(?:[0-4](?:\.[05])?\|5(?:\.0+)?\|0?\.[5])$/`, else skipped), `Watched Date` if non empty else `Date` (calendar validated via `Date.UTC` round trip, else `null`) |
| `LetterboxdImportProcessor` | Deduplicated rated rows (`totalRows`) | Keyed by `(normalizeTitleForMatch(title), year ?? "")` keeping most recent valid `watchedOn` (tie broken by later row index); overwritten duplicates increment `skippedCount`; enforced `1 <= totalRows <= 500` |
| `LetterboxdImportProcessor` | `matchedCount`, `unmatchedCount`, `skippedCount` | Resolved in batches of 5 via `CatalogService.resolveMovieByTitleAndYear(row.title, row.year, user.region, { mode: "worker" })`, deduplicated per resolved `movies.id`; `unmatchedCount` counts `null` / `TmdbNotFoundError`; `skippedCount` counts blank/invalid/duplicate CSV rows |
| `GET /v1/imports/letterboxd/latest` | `job`, `importsRemainingToday` (`0..5`) | Auto fails stale `letterboxd_import` rows (`updated_at < now() - interval '10 minutes'`), then selects most recent `letterboxd_import` row (`created_at DESC LIMIT 1`) and counts non failed UTC daily rows |
| `apps/web` `LetterboxdImportCard` | Multipart upload request | `getAuthedApiClient().POST("/v1/imports/letterboxd", { body: { file } as unknown as { file: string }, bodySerializer: () => formData })` so `openapi-fetch` sends `FormData` without `Content-Type: application/json` |

### Key invariants

- Upload size strictly capped at `2 * 1024 * 1024` bytes on both client and Multer, with exception filter emitting `413 FILE_TOO_LARGE` and `400 INVALID_CSV_FILE`.
- `watched_on` passes `Date.UTC` calendar round trip validation before reaching Postgres `date`.
- Resolved `movies.id` values are deduplicated across the import so `user_taste_signals` and `user_movies` never collide with Postgres `21000` or double count `matchedCount`.
- `user_movies` upsert upgrades `watchlist -> watched` and never overwrites `dismissed`.
- `background_jobs = 'completed'` and `users.onboarding_completed_at` commit BEFORE `RecommendationsService.triggerRefresh(userId)` is invoked in a catch all `try/catch`.
- `GET /v1/imports/letterboxd/latest` and `POST /v1/imports/letterboxd` both auto fail stale `letterboxd_import` jobs older than 10 minutes.
- `LetterboxdImportCard` uses `pollingJobId` + `handledJobIdsRef` (never firing toasts on historical completed jobs) and updates `meQueryKey(userId)` cache when `matchedCount >= 5`.

### Security model

- **Ownership isolation:** Both `/v1/imports/letterboxd` and `/v1/imports/letterboxd/latest` require `SupabaseJwtGuard` + `ActiveUserGuard` (`401`/`403`) and lock `users WHERE id = $1 AND deleted_at IS NULL FOR UPDATE`.
- **Upload safety:** Strict 2 MiB memory cap, NUL byte + fatal UTF 8 rejection, plain text CSV parsing (zero formula evaluation), and 500 unique rated row cap.
- **Per user rate limits:** 10 req/min HTTP throttle + 5 non failed imports per UTC day in Postgres.

### Configuration required

No new environment variables or external credentials required.

### Critical test scenarios

- Happy path (`ratings.csv` and `diary.csv`): uploading a valid CSV (UTF 8 BOM, quoted comma title, 6+ real films, 1 fictional title, 1 unrated diary row, 1 invalid calendar date `2024-02-30`) returns `202`, progresses `processedRows` / `totalRows`, persists `user_taste_signals` (`source = 'letterboxd'`, `watched_on: null` for invalid date) and `user_movies` (`status = 'watched'`, preserving `dismissed`), sets `onboarding_completed_at`, and enqueues `recommendation_refresh`, verifies **AC-1** through **AC-6**.
- Malformed, binary, and oversized uploads: binary/NUL byte file returns `400 INVALID_CSV_FILE`; >2 MiB returns `413 FILE_TOO_LARGE`; CSV missing `Name`/`Rating` or >500 unique rated rows fails worker cleanly without burning daily quota, verifies **AC-1**, **AC-2**.
- Idempotent re import, deduplication, and quota: re uploading with updated ratings updates in place with zero duplicates; concurrent uploads return same `jobId`; 6th non failed import today returns `429 IMPORT_QUOTA_EXCEEDED`, verifies **AC-1**, **AC-4**.
- Web UI and offline OpenAPI: `LetterboxdImportCard` renders cleanly on `/onboarding` and `/account`, polls every 2s, updates `meQueryKey` cache, and `pnpm openapi:generate` + `pnpm --filter @movie-app/web build` pass with zero drift, verifies **AC-7**, **AC-8**.

## Build plan

Ordered as **Tracer Bullet** vertical slices:

1. Build the zero dependency RFC 4180 CSV parser + Letterboxd row validator (`apps/api/src/imports/letterboxd-csv.parser.ts`) and `ImportsRepository` + `ImportsService` inside `ImportsCoreModule.register({ withQueue })`; extend `BackgroundJobDto` (`@ApiExtraModels` + `oneOf` for both job types) and `toBackgroundJobDto()` in `JobsService`, satisfies **AC-1**, **AC-2**, **AC-4**, **AC-6**.
2. Build `ImportsController` (`POST /v1/imports/letterboxd` with `FileInterceptor` 2 MiB limit + Multer error filter emitting `413 FILE_TOO_LARGE` / `400 INVALID_CSV_FILE`, `GET /v1/imports/letterboxd/latest`) inside `ImportsHttpModule`, wire into `ApiModule`, update offline `src/openapi.ts`, and regenerate `packages/api-client`, satisfies **AC-1**, **AC-6**, **AC-8**.
3. Build `LetterboxdImportProcessor` and `ImportsWorkerModule` on BullMQ queue `letterboxd-import` in `WorkerModule` (`lockDuration: 300_000`, `attempts: 2`, conditional claim, active user + `region` check, batch of 5 resolution with `{ mode: "worker" }`, resolved `movieId` deduplication, `user_taste_signals` + `user_movies` upsert preserving `dismissed`, commit before catch all `triggerRefresh`), satisfies **AC-2**, **AC-3**, **AC-4**, **AC-5**.
4. Build reusable `LetterboxdImportCard` in `apps/web/src/components/imports/letterboxd-import-card.tsx` (file picker, 2 MiB client guard, explicit "Import CSV" button with `FormData` `bodySerializer`, `pollingJobId` + `handledJobIdsRef`, progress bar, summary, `meQueryKey` cache update + "View your feed" CTA on `/onboarding`) and mount on `/onboarding` and `/account`, satisfies **AC-6**, **AC-7**.

## Consequences

**Positive**:
- Zero database migrations and zero new runtime npm packages.
- Reuses Spec 0005 local first TMDB resolution and Spec 0006 `GET /v1/jobs/:jobId` polling + `RecommendationsService.triggerRefresh`, keeping the codebase cohesive.
- Handles real world Letterboxd `ratings.csv` and `diary.csv` quirks (UTF 8 BOM, commas in titles, rewatches, invalid calendar dates, unrated diary entries) cleanly.

**Negative / tradeoffs**:
- Validating CSV headers asynchronously in the worker means users with a wrong CSV file wait ~1 to 2 seconds for the polled job to show the error instead of an immediate `400` response.
- Capping imports at 500 unique rated rows protects TMDB quota and worker time, though power users with 1,000+ Letterboxd ratings would need to trim their CSV until a higher tier exists.

**Neutral**:
- A minimal local `UploadedCsvFile` interface in `apps/api/src/imports/` keeps `apps/api` free of extra dev dependencies while staying strictly typed.
