# 0008. Watchlist, watched, and dismiss actions

**Date**: 2026-12-14
**Status**: Accepted

## Summary

This spec defines how signed in users save recommended movies to their watchlist, mark films as already watched, or dismiss picks as not interested directly from the home feed and manage all three lists on a dedicated `/watchlist` page. It reuses the existing `user_movies` table from Spec 0002 with zero database migrations and filters `watched` and `dismissed` picks out of `GET /v1/recommendations` at read time so Undo and Restore bring films back with their original AI reasons. Recent dismissed titles also feed into future AI refreshes as soft negative cues without mutating `user_taste_signals`.

## Requirements

**User stories**:
- As a signed in movie fan, I want to bookmark films to my watchlist, mark films as watched, or dismiss picks as not interested right from my recommendation feed so my feed stays fresh and relevant.
- As a user who taps Watched or Dismiss by mistake, I want an Undo toast that restores the movie and its previous state immediately so I never lose a good recommendation.
- As a signed in user, I want a dedicated `/watchlist` page with Watchlist, Watched, and Dismissed tabs, sorting, and pagination so I can manage my saved films, move watched items out of my watchlist, or restore dismissed films.

**Acceptance criteria**:
- **AC-1**: `PUT /v1/library/movies/:movieId` (authenticated, UUID `movieId` validated via `ParseUUIDPipe`, JSON body `{ status: "watchlist" | "watched" | "dismissed" }`) verifies the movie exists in `public.movies` (returning `404 MOVIE_NOT_FOUND` if missing), upserts `(user_id, movie_id, status)` into `public.user_movies` with an explicit `updated_at = now()`, and returns `200` with `{ movieId, status, updatedAt }`. Repeated identical calls are idempotent.
- **AC-2**: `DELETE /v1/library/movies/:movieId` (authenticated, UUID `movieId` validated via `ParseUUIDPipe`) removes any `public.user_movies` row for `(user.id, movieId)` and returns `200` with `{ movieId, status: null }`, remaining idempotent (`200`) even when no row existed.
- **AC-3**: `GET /v1/recommendations` performs a `LEFT JOIN` against `public.user_movies` on `(user_id = $1 AND movie_id = user_recommendations.movie_id)`, preserves the underlying `user_recommendations` rows intact, excludes rows where `user_movies.status IN ('watched', 'dismissed')`, exposes `libraryStatus: "watchlist" | null` on every returned `RecommendationItemDto`, exposes `totalGeneratedCount: number` (the unfiltered count of `user_recommendations` rows for `user.id`) on `RecommendationsFeedResponseDto`, and checks `totalGeneratedCount === 0` (not filtered `items.length === 0`) when deciding whether to return `latestFailedJob`.
- **AC-4**: `RecommendationsRepository.getUserTasteContextForWorker` and `GeminiRecommendationsService` continue excluding all `watched` and `dismissed` movie IDs and titles from future picks (ordering `libraryRows` by `updated_at DESC` and prioritizing them ahead of older taste signals in `excludedTitles` so large imports never truncate dismissals), hydrate `credits` and `movie_genres` for up to 15 most recently `dismissed` movies (`user_movies.status = 'dismissed' ORDER BY updated_at DESC LIMIT 15`), exclude dismissed movie IDs from the prompt's `liked` list so a dismissed rated film never sends contradictory cues, and pass those dismissed films in a dedicated soft negative section of the Gemini prompt ("Dismissed as not interested, avoid similar picks") without writing to `user_taste_signals`.
- **AC-5**: `GET /v1/library/movies` (authenticated, `@Throttle({ default: { limit: 60, ttl: 60_000 } })`, query params `status`: `"watchlist" | "watched" | "dismissed"` defaulting to `"watchlist"`, `sort`: `"recent" | "title" | "year"` defaulting to `"recent"`, `limit`: integer `1..50` defaulting to `24`, `offset`: integer `0..100_000` defaulting to `0`) returns `{ items: LibraryMovieItemDto[], counts: { watchlist, watched, dismissed }, total, hasMore, nextOffset, imageBaseUrl }` where each `LibraryMovieItemDto` contains `{ id, status, createdAt, updatedAt, movie: RecommendationMovieDto }` (ISO 8601 strings, genres nested inside `movie.genres`, `nextOffset: number | null`), with deterministic ordering (`recent`: `updated_at DESC, movie_id ASC`; `title`: `LOWER(title) ASC, movie_id ASC`; `year`: `release_year DESC NULLS LAST, updated_at DESC, movie_id ASC`).
- **AC-6**: On `/` (`HomeFeed`, using generated types from `@movie-app/api-client`), every `MovieCard` renders interactive Watchlist, Watched, and Dismiss buttons (`onStatusChange`, `status={item.libraryStatus}`). Tapping Watchlist toggles the bookmark optimistically in place; tapping Watched or Dismiss removes the card from the feed optimistically and, once the mutation settles (`onSuccess`), shows a Sonner toast with an Undo action that restores the exact prior status (`PUT` back to `watchlist` if previously bookmarked, or `DELETE` if previously `null`) and invalidates both `["recommendations", userId]` and `["library", userId]`. Per movie in flight locking disables that card's buttons until the mutation settles, error rollbacks are scoped to that single `movieId` (never restoring a stale whole list snapshot over another concurrent click), `LetterboxdImportCard` also invalidates `["library", userId]` on completion, and when `items.length === 0 && totalGeneratedCount > 0` the feed renders a cleared picks empty state with a Watchlist link and Refresh picks button (disabled with daily limit guidance when `refreshesRemainingToday === 0`).
- **AC-7**: `/watchlist` (protected by `middleware.ts`, accessible to any signed in user regardless of `onboardingCompletedAt`, Warm Cinema Editorial tokens from `design.md`) renders responsive `Tabs` (fitting 375px mobile cleanly without overflow) for Watchlist (default), Watched, and Dismissed with live item counts, a native `<select>` sort selector (`Recently added`, `Title A to Z`, `Release year`) stored in local state, a responsive `MovieCard` grid (`reason={null}`) with working status transitions and immediate optimistic updates (plus `onSuccess` Undo toast when moving or removing a film), a Load more button using `useInfiniteQuery` with client side `movie.id` deduplication and next offset derived from the current rendered count (auto refetching if optimistic removal empties loaded items while `counts[status] > 0`), loading skeletons, error state with retry, and tailored empty states per tab (Watchlist: save picks from your feed → `/`; Watched: mark films you have seen → `/`; Dismissed: films you hide appear here → `/`).
- **AC-8**: All new endpoints and updated DTOs (`LibraryController` with `@Throttle`, `@ApiForbiddenResponse`, `@ApiTooManyRequestsResponse`, `LibraryMovieItemDto`, `RecommendationItemDto.libraryStatus`, `RecommendationsFeedResponseDto.totalGeneratedCount`) carry explicit `@nestjs/swagger` decorators, `apps/api/src/openapi.ts` mocks `LibraryService` cleanly offline, and `packages/api-client/src/schema.d.ts` is regenerated with zero OpenAPI drift.

## Decision

**Chosen option**: Option 1: Dedicated `/v1/library/movies` API with read time feed filtering and a three tab `/watchlist` view

Build a focused `LibraryModule` (`LibraryController`, `LibraryService`, `LibraryRepository`) in `apps/api/src/library/` backed by the existing `user_movies` table, filter `watched` and `dismissed` movies dynamically in `GET /v1/recommendations` via `LEFT JOIN`, pass recent dismissed films as soft negative cues to Gemini, wire optimistic card actions with Undo on `/`, and build `/watchlist` with Watchlist, Watched, and Dismissed tabs, sort controls, and offset pagination.

**Implementation skills**: `nestjs-best-practices` (`Kadajett/agent-nestjs-skills`, `.agents/skills/nestjs-best-practices/`) · `vercel-react-best-practices` (`vercel-labs/agent-skills`, `.agents/skills/vercel-react-best-practices/`) · `tanstack-query` (`tanstack-skills/tanstack-skills`, `.agents/skills/tanstack-query/`) · `supabase-postgres-best-practices` (`supabase/agent-skills`, `.agents/skills/supabase-postgres-best-practices/`)

## Rationale

Reasoning and options: see [rationale.md](./rationale.md).

## Feature design

**Data model sketch**:
Reuses existing Spec 0002 tables with zero database migrations (`packages/db/src/schema/interactions.ts` and `packages/db/src/schema/recommendations.ts`):
- `public.user_movies`: `id` (uuid PK), `user_id` (uuid FK → `users.id` cascade), `movie_id` (uuid FK → `movies.id` cascade), `status` (`user_movie_status` enum: `watchlist` | `watched` | `dismissed`), `created_at` (timestamptz), `updated_at` (timestamptz). Unique constraint on `(user_id, movie_id)`. Indexes on `(user_id, status, updated_at DESC)` and `(movie_id)`.
- `public.user_recommendations`: unchanged (`user_id`, `movie_id`, `rank`, `reason`, `model`, `generated_at`, `updated_at`). Rows remain intact when a user marks a pick `watched` or `dismissed` so Undo and Restore recover the original rank and AI reason.

**State transitions**:
Per `(user_id, movie_id)` in `user_movies`:
- `null` (no row) ↔ `watchlist` (`PUT { status: "watchlist" }` / `DELETE`)
- `null` (no row) ↔ `watched` (`PUT { status: "watched" }` / `DELETE`)
- `null` (no row) ↔ `dismissed` (`PUT { status: "dismissed" }` / `DELETE`)
- Any active status (`watchlist`, `watched`, `dismissed`) → any other active status (`PUT { status: nextStatus }`, updating `status` and `updated_at`)

**API surface**:
| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `/v1/library/movies` | `GET` | `status?: "watchlist" \| "watched" \| "dismissed"` (default `"watchlist"`), `sort?: "recent" \| "title" \| "year"` (default `"recent"`), `limit?: 1..50` (default `24`), `offset?: 0..100_000` (default `0`) | `{ items: LibraryMovieItemDto[], counts: { watchlist, watched, dismissed }, total, hasMore, nextOffset: number \| null, imageBaseUrl }` | bearer (`60/min`) | `400` validation error, `401` unauthorized, `403` inactive user, `429` throttled |
| `/v1/library/movies/:movieId` | `PUT` | Path `movieId: uuid`, body `{ status: "watchlist" \| "watched" \| "dismissed" }` | `{ movieId, status, updatedAt }` | bearer (`60/min`) | `400` invalid UUID or status, `401` unauthorized, `403` inactive user, `404 MOVIE_NOT_FOUND`, `429` throttled |
| `/v1/library/movies/:movieId` | `DELETE` | Path `movieId: uuid` | `{ movieId, status: null }` | bearer (`60/min`) | `400` invalid UUID, `401` unauthorized, `403` inactive user, `429` throttled |
| `/v1/recommendations` | `GET` | none (existing endpoint) | Existing feed payload plus `totalGeneratedCount: number` and `libraryStatus: "watchlist" \| null` on each `items[]` entry, excluding `watched` and `dismissed` movies | bearer | `401` unauthorized, `403` inactive user, `429` throttled |

**Value sourcing**:
| Action | Value produced / displayed | Source |
|---|---|---|
| `PUT /v1/library/movies/:movieId` | `movieId`, `status`, `updatedAt` | Path param `movieId` verified in `public.movies`, validated request body `status`, server `new Date()` written to `user_movies.updated_at` |
| `DELETE /v1/library/movies/:movieId` | `movieId`, `status: null` | Path param `movieId`, literal `null` after scoped delete on `user_movies` |
| `GET /v1/library/movies` | `items[]` (`id`, `status`, `createdAt`, `updatedAt`, `movie: RecommendationMovieDto`) | `user_movies` joined with `movies` and batch hydrated `movie_genres` + `genres` nested in `movie.genres` for authenticated `user.id` |
| `GET /v1/library/movies` | `counts` (`watchlist`, `watched`, `dismissed`) and `total` | Single grouped `SELECT status, count(*)::int FROM user_movies WHERE user_id = $1 GROUP BY status` query; `total` equals `counts[status]` |
| `GET /v1/library/movies` | `hasMore`, `nextOffset`, `imageBaseUrl` | Derived from `offset + items.length < total`, `hasMore ? offset + items.length : null`, and `TMDB_IMAGE_BASE_URL` constant (Spec 0005) |
| `GET /v1/recommendations` | Filtered `items[]`, `libraryStatus`, `totalGeneratedCount`, and `latestFailedJob` | `user_recommendations LEFT JOIN user_movies` scoped to `user.id`; `totalGeneratedCount` = unfiltered count of `user_recommendations` rows (`latestFailedJob` checks `totalGeneratedCount === 0`); visible `items[]` filters `user_movies.status IS NULL OR user_movies.status = 'watchlist'`, mapping `user_movies.status ?? null` |
| `RecommendationRefreshProcessor` | Soft negative `dismissed` prompt entries and prioritized `excludedTitles` | `user_movies` joined with `movies` (`credits` selected), `ORDER BY updated_at DESC`, prioritized ahead of older signals in `excludedTitles`; top 15 `dismissed` movie IDs merged into `movie_genres` query and removed from `liked` |
| Web `HomeFeed` Undo toast | Prior status restored on Undo | Client captured `previousStatus` (`"watchlist" \| null`) before optimistic update; Undo toast fires in `onSuccess` and invokes `PUT` (if `"watchlist"`) or `DELETE` (if `null`) followed by invalidating `["recommendations", userId]` and `["library", userId]` |
| Web `/watchlist` tab counts & list | Tab badges, sorted movie cards (`reason={null}`), Load more state | `GET /v1/library/movies` TanStack `useInfiniteQuery` keyed by `["library", userId, status, sort]` with next offset = current rendered item count and client side `movie.id` deduplication |

**Key invariants**:
- At most one `user_movies` row exists per `(user_id, movie_id)`, enforced by `user_movies_user_id_movie_id_uidx`.
- `PUT` and `DELETE` on `/v1/library/movies/:movieId` are strictly idempotent and never write to `user_taste_signals`.
- `GET /v1/recommendations` never returns a movie whose `user_movies.status` is `watched` or `dismissed`.
- `counts.watchlist`, `counts.watched`, and `counts.dismissed` are always computed live from `user_movies` for `user.id` (never cached as stale stored counters).
- Pagination ordering always includes `movie_id ASC` as a final deterministic tie breaker so Load more never duplicates or skips rows with identical timestamps or release years.
- On the web client, mutations for the same `movieId` are serialized via a `pendingMovieIds` guard so rapid double clicks cannot race out of order.

**Security model**:
- All `/v1/library/*` endpoints sit behind the global `SupabaseJwtGuard` → `UserThrottlerGuard` → `ActiveUserGuard` pipeline.
- Every read, upsert, and delete filters by `user.id` from the verified `ES256` JWT; a user can never read or modify another user's library rows.
- `public.user_movies` keeps RLS enabled with zero PostgREST policies; `apps/web` never queries `user_movies` directly.
- `/watchlist` is already listed in `apps/web/src/middleware.ts` private route protection, redirecting unauthenticated visitors to `/sign-in`.

**Critical test scenarios**:
- Happy path: user bookmarks a feed pick (`PUT watchlist`), marks another `watched`, dismisses a third, verifies `GET /v1/recommendations` hides `watched` and `dismissed` while returning `libraryStatus: "watchlist"` on the bookmarked pick, verifies `GET /v1/library/movies` returns accurate tab counts and sorted pages, then clicks Undo (`DELETE` or `PUT` prior status) and sees the pick return to the feed, verifies **AC-1**, **AC-2**, **AC-3**, **AC-5**, **AC-6**, **AC-7**.
- Failure case: `PUT /v1/library/movies/:movieId` with a nonexistent UUID returns `404 MOVIE_NOT_FOUND`, invalid status or non UUID returns `400`, repeated `DELETE` returns `200`, and simulated API error in `HomeFeed` rolls back the optimistic UI change cleanly, verifies **AC-1**, **AC-2**, **AC-6**.
- Worker feedback loop: dismissing a film leaves `user_taste_signals` untouched while including the film in `WorkerTasteContext.dismissed` and `excludedMovieIds` on the next recommendation refresh, verifies **AC-4**.
- Auth and OpenAPI: unauthenticated requests to `/v1/library/movies` return `401`, cross user isolation holds across two accounts, and `pnpm openapi:generate` succeeds offline with zero drift, verifies **AC-1**, **AC-5**, **AC-8**.

## Build plan

Ordered as Tracer Bullet vertical slices (backend contract and data path first, then AI prompt integration, then interactive feed and `/watchlist` UI):

1. Build `LibraryModule` (`apps/api/src/library/`: `library.dto.ts`, `library.repository.ts`, `library.service.ts`, `library.controller.ts`, `library.module.ts`) implementing `GET /v1/library/movies`, `PUT /v1/library/movies/:movieId`, and `DELETE /v1/library/movies/:movieId`, wire into `ApiModule` and `src/openapi.ts`, and regenerate `packages/api-client`, satisfies **AC-1**, **AC-2**, **AC-5**, **AC-8**.
2. Update `RecommendationsRepository.getFeedState`, `RecommendationsService.getFeed`, `RecommendationItemDto`, `getUserTasteContextForWorker`, and `GeminiRecommendationsService` to filter `watched` and `dismissed` items via `LEFT JOIN`, expose `libraryStatus`, and include up to 15 recent `dismissed` movies as soft negative cues in the Gemini prompt, satisfies **AC-3**, **AC-4**, **AC-8**.
3. Wire optimistic Watchlist, Watched, and Dismiss actions with per card pending lock, Undo toast (restoring prior status), rollback on error, and cleared feed empty state into `apps/web/src/components/feed/home-feed.tsx` plus a shared `useMovieLibraryMutation` hook, satisfies **AC-6**.
4. Build the `/watchlist` page (`apps/web/src/app/watchlist/page.tsx` and `apps/web/src/components/library/watchlist-view.tsx`) with Watchlist, Watched, and Dismissed tabs, live counts, sort selector, `useInfiniteQuery` Load more pagination, optimistic list transitions with Undo toast, and WCAG AA states, satisfies **AC-7**.

## Consequences

**Positive**:
- Zero database migrations and zero new npm dependencies; builds directly on Spec 0002's `user_movies` indexes and Spec 0003's `MovieCard` action buttons.
- Preserving `user_recommendations` rows and filtering via `LEFT JOIN` makes Undo and Restore instantaneous and lossless (original AI reason and rank stay intact).
- Dedicated `/v1/library/movies/:movieId` endpoints are immediately reusable by Feature 10 (Movie detail page) and Feature 11 (Vibe search cards).

**Negative / tradeoffs**:
- If a user dismisses or watches most of their current 12 to 15 recommended picks, the visible feed shrinks until they click Refresh picks (mitigated by the cleared feed empty state with a direct Refresh CTA).
- Offset pagination (`limit` + `offset`) can shift by one item across pages if a user mutates items while browsing deeper pages; deterministic tie breaking plus optimistic local cache removal keeps UX smooth at typical personal watchlist sizes (tens to a few hundred films).

**Neutral**:
- `RecommendationItemDto` gains a required `libraryStatus` field (`"watchlist" | null`), requiring a clean `pnpm openapi:generate` pass so `@movie-app/api-client` stays in sync.

## Follow-up

- [ ] Feature 10 (Movie detail page) should reuse `useMovieLibraryMutation` and `/v1/library/movies/:movieId` for in place Watchlist and Watched controls.
- [ ] Feature 12 (Shareable vibe and watchlist links) can read `public.user_movies` where `status = 'watchlist'` through a dedicated public share token endpoint without changing this schema.
