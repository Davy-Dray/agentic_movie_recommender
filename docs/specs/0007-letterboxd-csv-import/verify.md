# Verification plan: 0007. Import Letterboxd ratings CSV into taste profiles and feed

Run these live checks against local Postgres (`:54322`), local Redis (`:6379`), local Supabase (`:54321`), `apps/api`, `apps/api` worker, and `apps/web` (`:3000`):

1. **Valid `ratings.csv` and `diary.csv` import (`AC-1`, `AC-2`, `AC-3`, `AC-4`, `AC-5`, `AC-6`)**:
   - Upload a valid Letterboxd CSV (with UTF 8 BOM, a quoted comma title, 6+ real films, 1 fictional unmatchable film, 1 blank rating row, 1 duplicate film with newer date, and 1 invalid calendar date `2024-02-30`) via `POST /v1/imports/letterboxd`: confirm `202` with `jobId`.
   - Poll `GET /v1/jobs/:jobId`: confirm `progress.type === "letterboxd_import"` advances and finishes `completed` with `matchedCount >= 6`, `unmatchedCount >= 1`, `skippedCount >= 2`.
   - Confirm Postgres `user_taste_signals` has `source = 'letterboxd'`, `sentiment IS NULL`, valid half star `rating`, and `watched_on` (`null` for `2024-02-30`); confirm `user_movies` has `status = 'watched'` for matched films while an existing `dismissed` row stays `dismissed`.
   - Confirm `users.onboarding_completed_at` was set and a `recommendation_refresh` job was automatically enqueued.

2. **Malformed, binary, and oversized uploads (`AC-1`, `AC-2`)**:
   - Uploading a non UTF 8 or NUL byte binary file returns `400` with `code: "INVALID_CSV_FILE"`; uploading >2 MiB returns `413` with `code: "FILE_TOO_LARGE"`.
   - Uploading a CSV missing `Name`/`Rating` headers or containing >500 unique rated rows fails the worker job with a clear `errorMessage` and does NOT burn daily import quota.

3. **Idempotency, concurrency deduplication, `/latest`, and daily quota (`AC-1`, `AC-4`, `AC-6`)**:
   - Re uploading the same CSV with changed ratings updates existing `user_taste_signals` with zero duplicates.
   - Two concurrent uploads return the same active `jobId`; `GET /v1/imports/letterboxd/latest` returns the latest job and `importsRemainingToday`; a 6th non failed import today returns `429 IMPORT_QUOTA_EXCEEDED`.

4. **Web UI and offline OpenAPI (`AC-7`, `AC-8`)**:
   - Confirm `LetterboxdImportCard` renders cleanly on `/onboarding` and `/account` in dark and light mode, passes `pnpm --filter @movie-app/web build`, and `pnpm openapi:generate` passes offline with zero drift.
