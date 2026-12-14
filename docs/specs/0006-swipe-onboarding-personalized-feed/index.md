# 0006. Build swipe onboarding and personalized AI recommendation feed

**Date**: 2026-12-11
**Status**: Accepted

## Summary

This spec defines the first complete end to end recommendation loop in Reel: a signed in user swipes through a curated starter deck of real cached movies on `/onboarding` to seed their taste, triggers a background Gemini recommendation job in `WorkerModule`, and views a ranked personalized feed with tailored two line reasons on `/`. Every AI pick is resolved against our TMDB catalog before saving so invented titles are never shown, and job progress plus daily refresh quotas live in Postgres so restarts never lose user state.

## Requirements

**User stories**:
- As a new movie fan, I want to swipe through a starter deck of recognizable films on mobile or desktop (with touch gestures, buttons, and keyboard shortcuts) and resume where I left off if I reload.
- As a signed in movie fan, I want to unlock a personalized feed of 15 to 20 movies with clear two line reasons explaining why each film fits my taste, and refresh my picks when I want new ideas.
- As a signed out visitor on `/`, I want to see a warm editorial preview of films and a clear sign in call to action so I immediately understand what Reel does.
- As an operator, I want every AI recommendation resolved against TMDB and every refresh rate limited to 5 per user per UTC day so AI costs stay bounded and hallucinated titles never reach the UI.

**Acceptance criteria**:
- **AC-1**: `GET /v1/onboarding/deck` (authenticated) returns the user's remaining unswiped starter deck films from `CatalogService.getStarterDeck(50)` ordered by `starter_deck_rank ASC`, along with `nonSkipCount`, `totalSwiped`, `skippedCount`, `minRequired` (`5`), `canComplete`, `onboardingCompletedAt`, and `lastSwipedMovie` (for Undo). `GET /v1/onboarding/preview` (`@Public()`, IP throttled) returns the top 8 starter deck films for the signed out `/` welcome hero.
- **AC-2**: `POST /v1/onboarding/swipes` (authenticated) idempotently upserts `(user_id, movie_id, 'swipe')` into `user_taste_signals` with `sentiment` (`like`, `dislike`, or `skip`), `rating = NULL`, and explicit `updatedAt = now()`, returning updated counts. `DELETE /v1/onboarding/swipes/:movieId` (authenticated, `ParseUUIDPipe`) removes that user's swipe signal for Undo; `POST /v1/onboarding/swipes/reset-skips` (authenticated) deletes only `sentiment = 'skip'` signals so a user who skipped 46+ films can recover and finish onboarding.
- **AC-3**: `POST /v1/onboarding/complete` (authenticated) runs inside a `SELECT id FROM users WHERE id = $1 FOR UPDATE` transaction that checks `nonSkipCount >= 5` (`400 ONBOARDING_MIN_SWIPES_NOT_MET`), auto fails any stale `queued`/`running` job older than 5 minutes, returns `202` with an existing active `jobId` if one is already running, enforces the 5 per UTC day quota (`429 REFRESH_QUOTA_EXCEEDED`), sets `users.onboarding_completed_at = now()` if null, inserts `background_jobs` (`queued`), commits, and then enqueues on BullMQ `recommendation-refresh` (`jobId: bgJob.id`, 2s timeout; on enqueue failure marks the job `failed` and returns `503 JOB_QUEUE_UNAVAILABLE`).
- **AC-4**: `RecommendationRefreshProcessor` in `WorkerModule` (queue `recommendation-refresh`, `lockDuration: 120_000`) claims the job conditionally (`WHERE id = $1 AND status = 'queued'`), verifies the user is active (`deleted_at IS NULL`), updates `background_jobs.progress` (`{ type: "recommendation_refresh", stage }` plus `updatedAt`) through `profiling` → `generating` → `resolving` → `saving`, calls `@google/genai` `interactions.create(body, { timeout: 30_000 })` (`model: GEMINI_MODEL ?? "gemini-3.8-flash"`, `store: false`, strict JSON schema requesting 25 candidates while passing an explicit "already seen or skipped, do not recommend" exclusion list), resolves each candidate through `CatalogService.resolveMovieByTitleAndYear()` (reusing fresh Postgres rows and catching `TmdbNotFoundError` per candidate), filters out duplicates and seen films, caps at 20 picks, and atomically replaces `user_recommendations` (`rank` `1..N`, `model`, trimmed single paragraph `reason <= 240` chars) inside one Postgres transaction when at least 5 resolve.
- **AC-5**: BullMQ uses `attempts: 2` with exponential backoff (`5000ms`), `removeOnComplete: true`, and `removeOnFail: true`, writing `background_jobs.status = 'failed'` (with safe user facing `error_message`) ONLY on `UnrecoverableError` or the final attempt so UI polling never stops mid retry. A failed refresh never deletes existing `user_recommendations` and never counts against the 5 per UTC day quota.
- **AC-6**: `GET /v1/recommendations` (authenticated) returns active ranked `user_recommendations` joined with `movies` and `genres`, plus `activeJob` (non stale `queued`/`running` job), `latestFailedJob` (most recent `failed` job within 24 hours only when `items.length === 0` and no newer job exists), `refreshesRemainingToday`, `dailyRefreshLimit` (`5`), and `imageBaseUrl`. `POST /v1/recommendations/refresh` enforces at least 1 non skip or rated taste signal (`400 NO_TASTE_SIGNALS`), serializes via `FOR UPDATE`, deduplicates active jobs (`202`), and enforces the 5 per UTC day quota (`429 REFRESH_QUOTA_EXCEEDED`). `GET /v1/jobs/:jobId` (authenticated, `ParseUUIDPipe`, owner scoped) returns the job or `404 JOB_NOT_FOUND`.
- **AC-7**: `/onboarding` in `apps/web` renders an interactive Warm Cinema Editorial swipe deck with native Pointer Events (`touch-action: pan-y`, `setPointerCapture`, 96px drag threshold, respecting `prefers-reduced-motion: reduce`), always visible WCAG AA buttons (`Dislike`, `Skip`, `Like`, `Undo`), keyboard shortcuts (`ArrowLeft`, `ArrowDown` with `preventDefault()`, `ArrowRight`, `Backspace`/`z`, ignored when inputs are focused or modifier keys held), sequential swipe/Undo mutation handling, progress toward 5 non skip swipes, "Review skipped films" recovery when the deck empties before 5 non skip swipes, "Build my feed" CTA once unlocked (updating `meQueryKey(userId)` cache before navigating to `/`), and a "Back to feed" link when already onboarded.
- **AC-8**: `/` in `apps/web` shows a neutral skeleton while auth/profile loads (no flash of signed out hero), shows `ErrorState` if `meQuery` fails, renders an editorial welcome hero + 8 poster starter deck preview + "Sign in to personalize" CTA (`/sign-in`) when signed out, redirects signed in users with `onboardingCompletedAt === null` to `/onboarding`, and renders the personalized `MovieCard` grid (with 2 line AI reasons, omitting `onStatusChange` and `href` until Features 9 and 10), live stage progress banner polling `GET /v1/jobs/:jobId` every 2 seconds while refreshing (keeping existing cards visible during manual refreshes), a "Refresh picks" button disabled at 0 remaining, plus `EmptyState` and `ErrorState` with a working Retry action.
- **AC-9**: All new endpoints are documented with explicit `@nestjs/swagger` DTOs (including nullable annotations and `ErrorResponseDto` responses), `src/openapi.ts` runs offline without live Postgres, Redis, TMDB, or `GEMINI_API_KEY`, and `packages/api-client` is regenerated with zero OpenAPI drift.

## Decision

**Chosen option**: Option 2: Background BullMQ Gemini recommendation pipeline (`gemini-3.8-flash` via `@google/genai` Interactions API) with Postgres job status, 2 second TanStack Query polling, and native Pointer Events swipe UI

Split recommendations into `RecommendationsCoreModule.register({ withQueue })`, `RecommendationsHttpModule` (`ApiModule`), and `RecommendationsWorkerModule` (`WorkerModule`, owning `GeminiRecommendationsService` so `ApiModule` never requires `GEMINI_API_KEY`), reusing Spec 0002 tables with zero migrations and Spec 0005 `CatalogService` for TMDB grounding. Note: per the installed `gemini-api-dev` skill, this spec uses the current balanced Flash model `gemini-3.8-flash` (configurable via `GEMINI_MODEL`) instead of the deprecated `gemini-2.5-flash` family.

**Implementation skills**: `gemini-api-dev` (Gemini API plugin, `~/.gemini/config/plugins/gemini-api/skills/gemini-api-dev/`) · `nestjs-best-practices` (`Kadajett/agent-nestjs-skills`, `.agents/skills/nestjs-best-practices/`) · `supabase-postgres-best-practices` (`supabase/agent-skills`, `.agents/skills/supabase-postgres-best-practices/`) · `vercel-react-best-practices` (`vercel-labs/agent-skills`, `.agents/skills/vercel-react-best-practices/`) · `tanstack-query` (`tanstack-skills/tanstack-skills`, `.agents/skills/tanstack-query/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

### Module boundaries (`apps/api/src/recommendations/`)

- `RecommendationsCoreModule.register({ withQueue?: boolean })`: exports `RecommendationsRepository`, `OnboardingService`, `RecommendationsService`, and `JobsService` (plus `BullModule.registerQueue({ name: "recommendation-refresh" })` when `withQueue: true`; no HTTP controllers, no `@Processor`, no `GoogleGenAI` client).
- `RecommendationsHttpModule` (imported by `ApiModule`): imports `RecommendationsCoreModule.register({ withQueue: true })` and `CatalogCoreModule.register({ withQueue: true })`; mounts `OnboardingController`, `RecommendationsController`, and `JobsController`.
- `RecommendationsWorkerModule` (imported by `WorkerModule`): imports `RecommendationsCoreModule.register({ withQueue: true })` and `CatalogCoreModule.register({ withQueue: true })`; provides `GeminiRecommendationsService` (lazy `GoogleGenAI` client so missing key only fails on invocation) and `RecommendationRefreshProcessor`.

### Data model sketch

Reuses existing Spec 0002 tables with **zero new migrations**:

| Entity | Primary key | Foreign keys | Role in Feature 7 |
|---|---|---|---|
| `users` | `id` (`uuid`) | None | Locked with `FOR UPDATE` during job trigger transactions; `onboarding_completed_at` set to `now()` on first `POST /v1/onboarding/complete`; `region` used when resolving TMDB picks. |
| `user_taste_signals` | `id` (`uuid`) | `user_id -> users.id`, `movie_id -> movies.id` | Unique `(user_id, movie_id, source)`. Feature 7 writes `source = 'swipe'`, `sentiment IN ('like', 'dislike', 'skip')`, `rating = NULL`, explicit `updated_at = now()`. |
| `user_recommendations` | `id` (`uuid`) | `user_id -> users.id`, `movie_id -> movies.id` | Unique `(user_id, movie_id)` and `(user_id, rank)`. Replaced atomically (`rank` `1..N`, `model`, `reason`) inside one transaction on successful refresh. |
| `background_jobs` | `id` (`uuid`) | `user_id -> users.id` | Tracks `type = 'recommendation_refresh'`, `status`, `bullmq_job_id`, `progress` (`{ type: "recommendation_refresh", stage }`), `result_summary` (`{ type: "recommendation_refresh", generatedCount, resolvedCount, droppedCount }`), `error_message`, `started_at`, `completed_at`, `updated_at`. |
| `movies`, `genres`, `movie_genres`, `user_movies` | `id` (`uuid`) | Standard FKs | Supplies starter deck, hydrated feed cards, and exclusion list (`user_movies` where `status IN ('watched', 'dismissed')`). |

### State transitions

**Onboarding lifecycle (`users.onboarding_completed_at`):**
- `null` (0 to 4 non skip swipes) → `canComplete: false`; `/` redirects signed in user to `/onboarding`. If all 50 cards are swiped with `nonSkipCount < 5`, `/onboarding` shows "Review skipped films" (`POST /v1/onboarding/swipes/reset-skips`).
- `null` (5+ non skip swipes) → `canComplete: true`; user clicks "Build my feed" → `POST /v1/onboarding/complete` sets `onboarding_completed_at = now()` and enqueues first `recommendation_refresh` job → client updates `meQueryKey(userId)` cache immediately and navigates to `/`.
- Non null → `/` shows feed (or live refresh progress while initial job runs); revisiting `/onboarding` remains allowed to swipe more films and rebuild the feed.

**Background refresh job (`background_jobs.status` and `progress.stage`):**
- Trigger transaction (`SELECT id FROM users WHERE id = $1 FOR UPDATE`):
  1. Auto fail any stale `queued`/`running` `recommendation_refresh` job for `user_id` with `updated_at < now() - interval '5 minutes'` (`error_message`: `"Previous recommendation refresh timed out. Please try again."`).
  2. Verify minimum taste signals (`nonSkipCount >= 5` on `/onboarding/complete`; `>= 1` non skip or rated signal on `/recommendations/refresh`).
  3. If a non stale `queued`/`running` job exists → commit and return `202` with that existing `jobId` (no quota burned).
  4. Check UTC daily non failed count `< 5` → else `429 REFRESH_QUOTA_EXCEEDED`.
  5. Update `users.onboarding_completed_at = now()` if null (on `/onboarding/complete` only), insert `background_jobs` (`status = 'queued'`), and commit.
  6. Call `queue.add("recommendation-refresh", { backgroundJobId: job.id, userId }, { jobId: job.id, removeOnComplete: true, removeOnFail: true, attempts: 2, backoff: { type: "exponential", delay: 5000 } })` raced against 2s timeout. On failure/timeout, update `background_jobs.status = 'failed'` (`error_message`: `"Could not queue your recommendation refresh. Please try again."`) and return `503 JOB_QUEUE_UNAVAILABLE`.
- Worker execution (`lockDuration: 120_000`):
  1. Conditionally claim `UPDATE background_jobs SET status = 'running', started_at = now(), updated_at = now(), progress = '{"type":"recommendation_refresh","stage":"profiling"}' WHERE id = $1 AND status = 'queued'`. If 0 rows updated (already timed out or failed), return cleanly.
  2. Verify `users` row exists and `deleted_at IS NULL`; if missing/deleted, mark job `failed` with `UnrecoverableError` and skip Gemini.
  3. Progress stages (`profiling` → `generating` → `resolving` → `saving`), updating `updated_at = now()` at every stage.
  4. On `>= 5` resolved picks: replace `user_recommendations` in one transaction (`DELETE` + `INSERT`), mark `status = 'completed'`, `completed_at = now()`, `result_summary = { type: "recommendation_refresh", generatedCount, resolvedCount: saved.length, droppedCount: generatedCount - saved.length }`.
  5. On error: write `status = 'failed'` ONLY on `UnrecoverableError` (invalid config, `< 5` resolved, deleted user) or on the final retry attempt (`job.attemptsMade + 1 >= maxAttempts`). Safe `error_message` constants:
     - Gemini error/timeout: `"We could not generate recommendations right now. Please try again in a moment."`
     - Fewer than 5 TMDB matches: `"We could not match enough verified movies for your taste right now. Please try refreshing again."`
     - TMDB outage: `"Our movie catalog is temporarily unavailable. Please try again shortly."`

### API surface

| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `/v1/onboarding/preview` | `GET` | None | `{ movies: OnboardingMovieDto[], imageBaseUrl }` (top 8 starter deck) | `@Public()` (IP throttled: 60/min) | `429` |
| `/v1/onboarding/deck` | `GET` | None | `OnboardingDeckResponseDto` | Bearer JWT + ActiveUser (60/min) | `401`, `403` |
| `/v1/onboarding/swipes` | `POST` | `{ movieId: uuid, sentiment: 'like' \| 'dislike' \| 'skip' }` | `{ movieId, sentiment, nonSkipCount, totalSwiped, skippedCount, canComplete }` | Bearer JWT + ActiveUser (120/min) | `400`, `401`, `403`, `404 MOVIE_NOT_FOUND` |
| `/v1/onboarding/swipes/:movieId` | `DELETE` | `movieId: uuid` (`ParseUUIDPipe`) | `{ removed: boolean, nonSkipCount, totalSwiped, skippedCount, canComplete }` | Bearer JWT + ActiveUser (60/min) | `400`, `401`, `403` |
| `/v1/onboarding/swipes/reset-skips` | `POST` | None | `{ clearedCount, nonSkipCount, totalSwiped, skippedCount, canComplete }` | Bearer JWT + ActiveUser (20/min) | `401`, `403` |
| `/v1/onboarding/complete` | `POST` | None | `202` `{ onboardingCompletedAt, jobId, status }` | Bearer JWT + ActiveUser (10/min) | `400 ONBOARDING_MIN_SWIPES_NOT_MET`, `401`, `403`, `429 REFRESH_QUOTA_EXCEEDED`, `503 JOB_QUEUE_UNAVAILABLE` |
| `/v1/recommendations` | `GET` | None | `RecommendationsFeedResponseDto` | Bearer JWT + ActiveUser (60/min) | `401`, `403` |
| `/v1/recommendations/refresh` | `POST` | None | `202` `{ jobId, status, refreshesRemainingToday }` | Bearer JWT + ActiveUser (10/min) | `400 NO_TASTE_SIGNALS`, `401`, `403`, `429 REFRESH_QUOTA_EXCEEDED`, `503 JOB_QUEUE_UNAVAILABLE` |
| `/v1/jobs/:jobId` | `GET` | `jobId: uuid` (`ParseUUIDPipe`) | `BackgroundJobDto` | Bearer JWT + ActiveUser (120/min) | `400`, `401`, `403`, `404 JOB_NOT_FOUND` |

**Explicit DTO contracts (`@nestjs/swagger`, nullable fields annotated explicitly):**
- `OnboardingMovieDto`: `{ id: string, tmdbId: number, slug: string, title: string, releaseYear: number | null, runtimeMinutes: number | null, posterPath: string | null, overview: string | null, genres: GenreDto[] }`
- `LastSwipedMovieDto`: `{ movieId: string, title: string, posterPath: string | null, sentiment: 'like' | 'dislike' | 'skip' }`
- `OnboardingDeckResponseDto`: `{ movies: OnboardingMovieDto[], nonSkipCount: number, totalSwiped: number, skippedCount: number, minRequired: number, canComplete: boolean, onboardingCompletedAt: string | null, lastSwipedMovie: LastSwipedMovieDto | null, imageBaseUrl: string }`
- `RecommendationMovieDto`: `{ id: string, tmdbId: number, slug: string, title: string, releaseYear: number | null, runtimeMinutes: number | null, posterPath: string | null, genres: GenreDto[] }`
- `RecommendationItemDto`: `{ id: string, rank: number, reason: string, generatedAt: string, movie: RecommendationMovieDto }`
- `BackgroundJobProgressDto`: `{ type: 'recommendation_refresh', stage: 'profiling' | 'generating' | 'resolving' | 'saving' }`
- `BackgroundJobResultSummaryDto`: `{ type: 'recommendation_refresh', generatedCount: number, resolvedCount: number, droppedCount: number }`
- `BackgroundJobDto`: `{ id: string, type: 'recommendation_refresh' | 'letterboxd_import', status: 'queued' | 'running' | 'completed' | 'failed', progress: BackgroundJobProgressDto | null, resultSummary: BackgroundJobResultSummaryDto | null, errorMessage: string | null, createdAt: string, startedAt: string | null, completedAt: string | null }`
- `RecommendationsFeedResponseDto`: `{ items: RecommendationItemDto[], activeJob: BackgroundJobDto | null, latestFailedJob: BackgroundJobDto | null, refreshesRemainingToday: number, dailyRefreshLimit: number, imageBaseUrl: string }`

**Frontend UI states (`apps/web`, built strictly to `design.md`):**
- **`/onboarding`:**
  - Card anatomy: `PosterImage` + title, `releaseYear`, `runtimeMinutes`, genre `Badge`s, and `line-clamp-3` `overview` (hidden when null); constrained height so controls + "Build my feed" CTA fit above `AppShell`'s fixed `h-16` mobile bottom bar without scrolling.
  - Pointer drag: `touch-action: pan-y` and `setPointerCapture`; horizontal threshold `96px` shows token styled `Like` (`text-positive`) / `Pass` (`text-danger`) badge; disabled rotation/animation when `prefers-reduced-motion: reduce`.
  - Keyboard shortcuts: `ArrowLeft` (Dislike), `ArrowDown` (`e.preventDefault()`, Skip), `ArrowRight` (Like), `Backspace`/`z` (Undo) — ignored when `e.metaKey || e.ctrlKey || e.altKey` or an input/button/textarea is focused.
  - Mutation sequencing: disable swipe/Undo controls while an in flight swipe or Undo request is pending; Undo calls `DELETE /v1/onboarding/swipes/:movieId` and refetches `GET /v1/onboarding/deck`.
- **`/` (Home and Feed):**
  - Loading: neutral skeleton while `useSupabaseUser().loading` or (when signed in) `meQuery.isPending` is true (prevents signed out hero flash); if `meQuery.isError`, render `ErrorState` with Retry.
  - Signed out: Warm Cinema Editorial hero + 8 poster preview strip (using `PosterImage`, gracefully hidden if preview fails or returns empty) + "Sign in to personalize" CTA linking to `/sign-in`.
  - Signed in, `onboardingCompletedAt === null`: redirect to `/onboarding`.
  - Signed in, onboarded: `MovieCard` grid (`grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5`, omitting `onStatusChange` and `href`), live stage progress banner polling `GET /v1/jobs/:jobId` every 2 seconds while `queued`/`running` (copy: `queued` → `"Preparing your taste profile..."`, `profiling` → `"Analyzing your taste..."`, `generating` → `"Picking films for you..."`, `resolving` → `"Verifying catalog matches..."`, `saving` → `"Saving your feed..."`), keeping existing feed cards visible beneath the banner during manual refreshes, invalidating `recommendations` query on `completed`/`failed`, "Refresh picks" button showing `X/5 left today` (disabled when `0` or job active), plus `EmptyState` / `ErrorState` with Retry when `items.length === 0`.

### Value sourcing

| Action | Value produced / displayed | Source |
|---|---|---|
| `GET /v1/onboarding/preview` | Top 8 starter deck movies + `imageBaseUrl` | `CatalogService.getStarterDeck(8)` + constant `TMDB_IMAGE_BASE_URL` |
| `GET /v1/onboarding/deck` | Unswiped starter deck films, counts, `lastSwipedMovie` | `CatalogService.getStarterDeck(50)` minus user's `user_taste_signals` (`source = 'swipe'`); `nonSkipCount` counts `sentiment IN ('like', 'dislike')`; `lastSwipedMovie` is most recent `updated_at DESC` swipe |
| `POST /v1/onboarding/complete` & `/v1/recommendations/refresh` | `refreshesRemainingToday` (`0..5`) | `5 - count(background_jobs)` where `user_id = currentUser.id AND type = 'recommendation_refresh' AND status <> 'failed' AND created_at >= date_trunc('day', now() AT TIME ZONE 'UTC')` |
| `RecommendationRefreshProcessor` | Deduplicated taste profile + exclusion list | User's `user_taste_signals` deduplicated per `movie_id` (preferring `manual`/`letterboxd` ratings `>= 3.5` liked / `<= 2.5` disliked over `swipe`), cap 60 most recent (explicitly supporting 0 likes / 5 dislikes); separate exclusion list of all `user_taste_signals` (including `skip`) + `user_movies` (`watched`/`dismissed`) |
| `RecommendationRefreshProcessor` | Candidate picks (`title`, `releaseYear`, `reason`) | `@google/genai` `interactions.create({ model: GEMINI_MODEL ?? "gemini-3.8-flash", store: false, system_instruction, input, response_format: { type: "text", mime_type: "application/json", schema } }, { timeout: 30_000 })`, verified `status === "completed"`, `reason` trimmed single paragraph `<= 240` chars |
| `RecommendationRefreshProcessor` | Resolved `movieId`, `rank`, `model` | `CatalogService.resolveMovieByTitleAndYear(title, releaseYear, user.region, { mode: "worker" })` (reusing fresh Postgres rows and catching `TmdbNotFoundError` per candidate); `rank` contiguous `1..N` (`N <= 20`), `model` = actual Gemini model used |
| `GET /v1/recommendations` | `items[]`, `activeJob`, `latestFailedJob` | `user_recommendations` ordered by `rank ASC` joined with `movies` + `genres`; `activeJob` = non stale `queued`/`running` job; `latestFailedJob` = failed job within 24 hours only when `items.length === 0` and no newer job exists |

### Key invariants

- Every swipe signal written by Feature 7 sets `source = 'swipe'`, `sentiment IN ('like', 'dislike', 'skip')`, `rating = NULL`, and explicit `updated_at = now()`.
- Trigger endpoints serialize per user via `SELECT id FROM users WHERE id = $1 FOR UPDATE`, commit before `queue.add()`, and auto fail stale `queued`/`running` jobs older than 5 minutes.
- Every AI pick in `user_recommendations` resolves to a real `movies.id`, excludes all user seen/swiped/dismissed films, and replaces prior rows atomically only when `>= 5` picks resolve.
- `CatalogService.getOrFetchMovieByTmdbId` checks Postgres freshness first even in `worker` mode (only hitting TMDB when missing or stale) so resolving 25 picks avoids redundant TMDB calls and `movie_genres` write contention.
- `GEMINI_API_KEY` lives exclusively in `apps/api` (`WorkerModule`) and is instantiated lazily so `ApiModule` boots cleanly without it.

### Security model

- **Ownership isolation:** All authenticated endpoints scope reads and writes to `@CurrentUser().id`. `GET /v1/jobs/:jobId` uses `ParseUUIDPipe` and returns `404 JOB_NOT_FOUND` for missing or unowned jobs.
- **Public preview:** Only `GET /v1/onboarding/preview` is `@Public()` (IP throttled at 60/min).
- **AI cost protection:** Per user throttle (10/min) + 5 per UTC day Postgres quota (serialized via `FOR UPDATE`) + single active job deduplication + `store: false` on Gemini Interactions calls.
- **Soft deleted accounts:** All authenticated routes pass through `ActiveUserGuard` (`403 ACCOUNT_SCHEDULED_FOR_DELETION`), and the worker verifies `users.deleted_at IS NULL` before calling Gemini.

### Configuration required

- `GEMINI_API_KEY`: Google Gemini API key required in `apps/api` (`WorkerModule`, already listed in `apps/api/.env.example`).
- `GEMINI_MODEL` (optional): overrides default `"gemini-3.8-flash"`.

### Critical test scenarios

- Onboarding happy path: new signed in user on `/` redirects to `/onboarding`, swipes 5+ films (mix of like, dislike, skip, plus 1 Undo), clicks "Build my feed" (updating `meQuery` cache immediately), sees live stage progress on `/`, and lands on 15 to 20 ranked `MovieCard` picks with 2 line AI reasons, verifies **AC-1**, **AC-2**, **AC-3**, **AC-4**, **AC-7**, **AC-8**.
- Reload resume, minimum threshold, and empty deck recovery: `POST /v1/onboarding/complete` with 4 likes and 3 skips returns `400 ONBOARDING_MIN_SWIPES_NOT_MET`; reloading `/onboarding` resumes from Postgres; `POST /v1/onboarding/swipes/reset-skips` clears skips for recovery, verifies **AC-1**, **AC-2**, **AC-3**, **AC-7**.
- TMDB grounding and failure preservation: unresolvable or `404` Gemini candidates are dropped per candidate without crashing the job; fewer than 5 resolved marks the job `failed` without deleting prior `user_recommendations` or burning daily quota, verifies **AC-4**, **AC-5**.
- Concurrency, quota, and ownership: two concurrent `POST /v1/recommendations/refresh` calls serialize via `FOR UPDATE` and return the same `jobId`; a 6th non failed refresh on the same UTC day returns `429 REFRESH_QUOTA_EXCEEDED`; another user calling `GET /v1/jobs/:jobId` receives `404 JOB_NOT_FOUND`, verifies **AC-6**.
- Signed out `/` and accessibility: signed out `/` renders the hero + 8 poster preview + `/sign-in` CTA; `/onboarding` works via keyboard (`ArrowLeft`, `ArrowDown`, `ArrowRight`, `z`) and visible buttons in dark and light mode, verifies **AC-1**, **AC-7**, **AC-8**.
- Offline OpenAPI contract: `pnpm openapi:generate` succeeds without live DB, Redis, TMDB, or `GEMINI_API_KEY`, verifies **AC-9**.

## Build plan

Ordered as **Tracer Bullet** vertical slices:

1. Install `@google/genai` in `apps/api`, update `CatalogService.getOrFetchMovieByTmdbId` to reuse fresh Postgres rows in `worker` mode, and build `RecommendationsRepository` (`FOR UPDATE` trigger transaction, stale job recovery, UTC quota count, swipe upsert/delete/reset, atomic `user_recommendations` replacement), `OnboardingService`, `RecommendationsService`, and `JobsService` inside `RecommendationsCoreModule.register({ withQueue })`, satisfies **AC-1**, **AC-2**, **AC-3**, **AC-5**, **AC-6**.
2. Build `OnboardingController`, `RecommendationsController`, `JobsController` (with `ParseUUIDPipe` and explicit `@nestjs/swagger` DTOs) inside `RecommendationsHttpModule`, wire into `ApiModule`, update offline `src/openapi.ts`, and regenerate `packages/api-client`, satisfies **AC-1**, **AC-2**, **AC-3**, **AC-6**, **AC-9**.
3. Build `GeminiRecommendationsService` (`@google/genai` `interactions.create` with `gemini-3.8-flash`, `store: false`, `{ timeout: 30_000 }`, JSON schema, prompt builder with exclusion list) and `RecommendationRefreshProcessor` (`lockDuration: 120_000`, conditional job claim, active user check, 4 stage updates, per candidate `TmdbNotFoundError` catch, final attempt failure handling) inside `RecommendationsWorkerModule` wired into `WorkerModule`, satisfies **AC-4**, **AC-5**.
4. Build the `/onboarding` page and `SwipeDeck` component in `apps/web` (native Pointer Events with `touch-action: pan-y` and `setPointerCapture`, accessible buttons, guarded keyboard shortcuts, sequential Undo, "Review skipped films" recovery, progress bar, `meQueryKey` cache update on complete) strictly following `design.md`, satisfies **AC-1**, **AC-2**, **AC-3**, **AC-7**.
5. Build the `/` Home and Personalized Feed page in `apps/web` (loading skeleton, signed out editorial hero + 8 poster preview, onboarding redirect, `MovieCard` grid with 2 line AI reasons, 2 second job polling stage banner keeping existing cards visible on manual refresh, rate limited "Refresh picks" button, `EmptyState`, and `ErrorState` with Retry), satisfies **AC-1**, **AC-6**, **AC-8**.

## Consequences

**Positive**:
- Delivers the core end to end value of Reel (sign in → swipe → AI personalized feed with reasons) on top of real cached TMDB data with zero database migrations.
- `SELECT ... FOR UPDATE` serialization and 5 minute stale job auto recovery eliminate concurrent quota/deduplication races and permanently stuck jobs without schema changes.
- Native Pointer Events keep the client bundle light and guarantee mobile touch and keyboard parity above `AppShell`'s bottom nav bar.
- Using `gemini-3.8-flash` via `@google/genai` Interactions API keeps the AI layer on the current supported Google SDK and model line, with `GEMINI_API_KEY` isolated to `WorkerModule`.

**Negative / tradeoffs**:
- 2 second polling on `GET /v1/jobs/:jobId` adds a few lightweight HTTP reads during a 5 to 15 second refresh instead of instant push updates.
- Resolving up to 25 Gemini candidates against TMDB can take 5 to 15 seconds on uncached titles, making the live stage progress banner essential for perceived speed.
- Leaving `MovieCard` action buttons and `/movies/:slug` links omitted until Features 9 and 10 keeps Slice 1 honest, meaning feed cards are read only for now.

**Neutral**:
- Developers running locally need a Google Gemini API key (`GEMINI_API_KEY`) in `apps/api/.env` and the `worker` process (`pnpm --filter @movie-app/api dev:worker`) running to execute live feed refreshes.

## Follow-up

- [ ] Obtain a Google Gemini API key (`GEMINI_API_KEY`) from Google AI Studio and add it to local `apps/api/.env` and Railway `worker` environment variables before running live feed verification.
