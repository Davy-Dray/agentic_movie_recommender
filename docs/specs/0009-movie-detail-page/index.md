# 0009. Movie detail page

**Date**: 2026-12-15
**Status**: Accepted

## Summary

This spec defines the `/movies/[slug]` detail page where movie fans inspect a film's synopsis, release year, runtime, genres, TMDB rating, directors, top billed cast, regional streaming availability, and in place Watchlist, Watched, and Dismiss controls before deciding what to watch tonight. It renders initial movie metadata via a Next.js Server Component backed by the existing public `GET /v1/movies/:idOrSlug` endpoint and adds one lightweight authenticated endpoint (`GET /v1/library/movies/:movieId`) for personal status and active AI pick reasons, requiring zero database migrations and zero new npm packages.

## Requirements

**User stories**:
- As a movie fan clicking any card on the home feed or watchlist, I want a dedicated movie detail page showing the backdrop, synopsis, cast, runtime, and where to stream it in my country so I can decide whether to watch it tonight.
- As a signed in user, I want to see why Reel recommended this film (when it is in my current feed) and update its Watchlist, Watched, or Dismissed status directly from the detail page with instant feedback and Undo.
- As a signed out visitor exploring a movie link, I want full movie details and streaming info with a clear prompt to sign in and return straight to that movie to save it.

**Acceptance criteria**:
- **AC-1**: `GET /v1/library/movies/:movieId` (authenticated, `@Throttle({ default: { limit: 60, ttl: 60_000 } })`, UUID `movieId` validated via `ParseUUIDPipe`) queries `public.user_movies` and `public.user_recommendations` for `(user.id, movieId)` in parallel and returns `200 MovieLibraryStateResponseDto`: `{ movieId, status: "watchlist" | "watched" | "dismissed" | null, recommendationReason: string | null }`. Returns `400` on invalid UUID, `401` when unauthenticated, `403` for inactive users, and `200` with `null` fields when the user has no library or recommendation row for that movie.
- **AC-2**: `/movies/[slug]` (`apps/web/src/app/movies/[slug]/page.tsx`) is a publicly accessible Next.js 15 App Router Server Component (awaiting `params: Promise<{ slug: string }>`) backed by a shared `React.cache(...)` loader calling `GET /v1/movies/{slug}?region=US` with `next: { revalidate: 300 }` and an 8 second `AbortSignal.timeout`. `generateMetadata` returns `{title} ({releaseYear}) · Reel` (or `{title} · Reel` when `releaseYear` is null) and `overview` (or a clean fallback description), returning safe fallback metadata on `503`/network errors. `page.tsx` calls `notFound()` outside `try/catch` on `404` (rendered by `apps/web/src/app/movies/[slug]/not-found.tsx` with a link back to `/`), and renders a client retry wrapper (`router.refresh()`) inside `ErrorState` on `503`, `429`, or network failures without throwing a 500 error.
- **AC-3**: The detail view (`apps/web/src/components/movie/movie-detail-view.tsx`) builds to `design.md` Warm Cinema Editorial tokens in this editorial order: Back link (using `router.back()` only when `document.referrer` is same origin, else navigating to `/`), Hero (optional `w1280` backdrop fading into `bg-canvas` with a clean surface fallback when null/broken so semantic `text-ink` keeps WCAG AA contrast in both dark and `.light` themes, poster via `PosterImage`, title, release year, formatted runtime, TMDB rating formatted `X.X/10` only when `voteAverage > 0 && voteCount > 0`, directors when present, genre badges, and action bar), "Why Reel picked this" AI callout banner (shown only when `recommendationReason` is non null), Synopsis (`overview` or clean fallback), "Where to watch" regional streaming section, Top cast grid (up to 10 cast members keyed by `${member.tmdbId}-${index}` with `w185` profile photo or initials fallback, actor name, and character name when non empty), and required TMDB plus JustWatch attribution footer.
- **AC-4**: In the action bar on `/movies/[slug]`, render a neutral skeleton while `authLoading` or `GET /v1/library/movies/:movieId` is pending (preventing a "Sign in to save" flash or stale `previousStatus`). Signed in users see accessible Watchlist, Watched, and Dismiss buttons (`aria-pressed`, `min-h-11` touch targets, keyboard navigable) backed by `GET /v1/library/movies/:movieId` (attaching `statusCode` on thrown errors so `Providers` skips retries on `4xx`/`429`) and `useMovieLibraryMutation` (updating optimistically in place, rolling back `["library-movie", userId, movieId]` to `previousStatus` in `catch`, showing an `onSuccess` Undo toast, and syncing across `["library-movie", userId, movieId]`, `["library", userId]`, and `["recommendations", userId]`). On `403` (soft deleted account), keep public movie details visible and show an inline link to `/account` to restore the account; on other library errors, show a localized retry notice. Signed out visitors see a "Sign in to save" button linking to `/sign-in?next=/movies/${slug}`.
- **AC-5**: The "Where to watch" section groups streaming providers into Stream (`flatrate`), Free (`free`), Rent (`rent`), and Buy (`buy`) with provider logos (`w92` with text fallback when null/broken) and an external TMDB/JustWatch attribution link when `tmdbLink` is present, shows a section scoped loading skeleton while fetching a non `"US"` region, renders an inline `ErrorState` with retry on `503`/`429`/network failure (attaching `statusCode` on errors, never misreporting an outage as "no providers"), shows a clear empty notice when a successful response has no providers for that region, defaults to the signed in user's profile `region` (from `useMeQuery`, without overwriting a manual selection made before `useMeQuery` resolves) or `"US"` when signed out, and provides a native `<select>` region switcher sharing `SUPPORTED_REGIONS` with `/account` (injecting a fallback `<option>` if `me.region` is outside the curated list).
- **AC-6**: Clicking any `MovieCard` on `/` (`HomeFeed`, including signed out starter deck preview posters wrapped with `prefetch={false}`) or `/watchlist` (`WatchlistView`) navigates to `/movies/${movie.slug}` via `href` while keeping the 3 bottom action buttons (`relative z-10`) clickable independently without triggering card navigation, `MovieCard`'s stretched `<Link>` displays a visible WCAG AA `focus-visible:ring-2 focus-visible:ring-accent` indicator, and every interactive element on `/movies/[slug]` meets WCAG AA keyboard focus and contrast rules.
- **AC-7**: `GET /v1/library/movies/:movieId` and `MovieLibraryStateResponseDto` (`status` annotated with `@ApiProperty({ enum: LIBRARY_STATUSES, nullable: true, example: null })`) carry explicit `@nestjs/swagger` decorators (`@ApiOkResponse`, `@ApiBadRequestResponse`, `@ApiUnauthorizedResponse`, `@ApiForbiddenResponse`, `@ApiTooManyRequestsResponse`), `apps/api/src/openapi.ts` works offline with zero live DB/Redis dependencies, and `packages/api-client/src/schema.d.ts` is regenerated with zero OpenAPI drift and exact `"watchlist" | "watched" | "dismissed" | null` typing.

## Decision

**Chosen option**: Option 1: Public Server Component at `/movies/[slug]` plus authenticated `GET /v1/library/movies/:movieId` client island

Render `/movies/[slug]` as a public Next.js Server Component backed by `GET /v1/movies/:idOrSlug` for fast initial load, clean 404 handling, and Feature 13 SEO readiness, while hydrating signed in user status, active AI pick reason, optimistic library actions, and inline regional streaming switches in a client island backed by `GET /v1/library/movies/:movieId` and the existing `/v1/library/movies/:movieId` mutations.

**Implementation skills**: `nestjs-best-practices` (`Kadajett/agent-nestjs-skills`, `.agents/skills/nestjs-best-practices/`) · `vercel-react-best-practices` (`vercel-labs/agent-skills`, `.agents/skills/vercel-react-best-practices/`) · `tanstack-query` (`tanstack-skills/tanstack-skills`, `.agents/skills/tanstack-query/`)

## Rationale

Reasoning and options: see [rationale.md](./rationale.md).

## Feature design

**Data model sketch**:
Reuses existing Spec 0002 tables with zero database migrations:
- `public.movies`, `public.genres`, `public.movie_genres`, `public.movie_availability`: read via existing `GET /v1/movies/:idOrSlug`.
- `public.user_movies`: read by `(user_id, movie_id)` unique index for personal library status.
- `public.user_recommendations`: read by `(user_id, movie_id)` for active personalized AI `reason`.

**API surface**:
| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `/v1/library/movies/:movieId` | `GET` | Path `movieId: uuid` | `{ movieId, status: "watchlist" \| "watched" \| "dismissed" \| null, recommendationReason: string \| null }` | bearer (`60/min`) | `400` invalid UUID, `401` unauthorized, `403` inactive user, `429` throttled |
| `/v1/movies/:idOrSlug` | `GET` | Path `idOrSlug`, query `region?` (existing) | `MovieDetailDto` (metadata, genres, credits, regional availability, attribution) | public / optional bearer (`60/min`) | `400` invalid region, `404` movie not found, `429` throttled, `503` TMDB unavailable |
| `/v1/library/movies/:movieId` | `PUT` / `DELETE` | Existing Feature 9 endpoints | Updated status or `null` | bearer (`60/min`) | `400`, `401`, `403`, `404`, `429` |

**Value sourcing**:
| Action | Value produced / displayed | Source |
|---|---|---|
| `GET /v1/library/movies/:movieId` | `status`, `recommendationReason` | Parallel queries on `public.user_movies` (`status`) and `public.user_recommendations` (`reason`) filtered by authenticated `user.id` and path `movieId` |
| `/movies/[slug]` SSR (`page.tsx`) | Initial `MovieDetailDto`, `<title>`, `<meta description>` | Public `GET /v1/movies/{slug}` (default region `"US"`) on server; `title`, `releaseYear`, `overview` feed `generateMetadata` |
| `MovieDetailView` action bar | Active button state (`watchlist` / `watched` / `dismissed` / `null`) and AI reason callout | `GET /v1/library/movies/{movieId}` TanStack Query keyed by `["library-movie", userId, movieId]`, updated optimistically by `useMovieLibraryMutation` |
| `MovieDetailView` "Where to watch" | Regional streaming providers (`flatrate`, `free`, `rent`, `buy`), `tmdbLink`, selected region | Initial SSR `movie.availability` for `"US"`, switching via TanStack Query `["movie-availability", slug, selectedRegion]` calling `GET /v1/movies/{slug}?region={selectedRegion}` when signed in user's `me.region` differs from `"US"` or user picks another region from shared `SUPPORTED_REGIONS` |
| `MovieDetailView` cast & attribution | Top 10 cast cards, directors, TMDB + JustWatch notices | `movie.credits.cast.slice(0, 10)`, `movie.credits.directors`, `movie.imageBaseUrl`, `movie.attribution.tmdb`, `movie.attribution.justWatch` from `MovieDetailDto` |
| `HomeFeed` & `WatchlistView` cards | Card destination link | `href={"/movies/" + item.movie.slug}` passed to `MovieCard` (and `<Link>` wrapper on signed out starter deck preview posters using `movie.slug`) |

**Key invariants**:
- `GET /v1/movies/:idOrSlug` stays completely user agnostic in SSR so public movie pages remain cacheable and ready for Feature 13 SEO without leaking user state across requests.
- `GET /v1/library/movies/:movieId` is strictly scoped to `user.id` from the verified `ES256` JWT and never returns another user's status or AI reason.
- Toggling a status button on `/movies/[slug]` synchronizes `["library-movie", userId, movieId]`, `["library", userId]`, and `["recommendations", userId]` so navigating back to `/` or `/watchlist` shows the updated state immediately.
- TMDB and JustWatch attribution copy from `MovieDetailDto.attribution` is always rendered on `/movies/[slug]`.

**Security model**:
- `GET /v1/library/movies/:movieId` sits behind `SupabaseJwtGuard` → `UserThrottlerGuard` → `ActiveUserGuard` and scopes all reads to `user.id`.
- `/movies/[slug]` is intentionally public (not in `middleware.ts` protected paths); signed out visitors can view movie details and streaming info, and clicking "Sign in to save" routes through `/sign-in?next=/movies/${slug}` (validated by `safe-redirect.ts`).

**Critical test scenarios**:
- Happy path: clicking a `MovieCard` on `/` or `/watchlist` opens `/movies/[slug]` showing full metadata, cast, streaming providers, AI reason callout (when present), and working Watchlist/Watched/Dismiss buttons with Undo, verifies **AC-1**, **AC-2**, **AC-3**, **AC-4**, **AC-6**.
- Region switching: changing the region selector on `/movies/[slug]` fetches `GET /v1/movies/{slug}?region={code}` and updates the streaming provider list cleanly, verifies **AC-5**.
- Failure and 404 cases: `/movies/nonexistent-slug` returns a clean 404 Not Found page, invalid UUID on `GET /v1/library/movies/not-a-uuid` returns `400`, unauthenticated call returns `401`, and cross user isolation holds across two accounts, verifies **AC-1**, **AC-2**.
- OpenAPI contract: `pnpm openapi:generate` succeeds offline with zero drift and exposes `GET /v1/library/movies/{movieId}` in `packages/api-client/src/schema.d.ts`, verifies **AC-7**.

## Build plan

Ordered as Tracer Bullet vertical slices (backend endpoint and client types first, then shared region helper + mutation cache sync, then `/movies/[slug]` page and card links):

1. Add `GET /v1/library/movies/:movieId` (`MovieLibraryStateResponseDto`, `LibraryRepository.getUserMovieState`, `LibraryService.getMovieState`, `LibraryController.getMovieState`) and regenerate `packages/api-client`, satisfies **AC-1**, **AC-7**.
2. Extract shared `SUPPORTED_REGIONS` helper (`apps/web/src/lib/regions.ts`, reused by `/account` and `/movies/[slug]`) and extend `useMovieLibraryMutation` to optimistically patch and invalidate `["library-movie", userId, movieId]`, satisfies **AC-4**, **AC-5**.
3. Build `/movies/[slug]` Server Component (`page.tsx`, `not-found.tsx`) and `MovieDetailView` client component (`apps/web/src/components/movie/movie-detail-view.tsx`) with editorial hero, AI reason callout, synopsis, regional "Where to watch" switcher, top 10 cast grid, accessible action bar / sign in CTA, and TMDB/JustWatch attribution, satisfies **AC-2**, **AC-3**, **AC-4**, **AC-5**.
4. Wire `href={"/movies/" + slug}` onto `MovieCard` in `HomeFeed` (including signed out preview posters) and `WatchlistView`, verifying independent action button clicks and WCAG AA keyboard navigation, satisfies **AC-6**.

## Consequences

**Positive**:
- Zero database migrations and zero new npm packages; reuses Spec 0005's cached catalog + regional streaming API and Spec 0008's library mutations.
- Clean public SSR + private client island split sets up Feature 13 (Public SEO movie pages) with minimal rework.
- Clicking any film on `/` or `/watchlist` now completes the discovery loop from recommendation to watching tonight.

**Negative / tradeoffs**:
- Signed in users whose profile region differs from `"US"` trigger one lightweight client refetch of `GET /v1/movies/{slug}?region={userRegion}` after initial SSR render so their local streaming providers appear without blocking public SSR caching.

**Neutral**:
- `apps/web/src/app/account/account-settings.tsx` imports its region dropdown options from the new shared `apps/web/src/lib/regions.ts` constant to avoid duplication.

## Follow-up

- [ ] Feature 13 (Public SEO movie and curated vibe pages) can extend `/movies/[slug]/page.tsx` with JSON-LD `Movie` structured data, Open Graph images, canonical URLs, and sitemap entries on top of this Server Component.
