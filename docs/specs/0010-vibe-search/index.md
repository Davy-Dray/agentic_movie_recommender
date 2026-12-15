# 0010. Natural language vibe search

**Date**: 2026-12-15
**Status**: Accepted

## Summary

This spec defines natural language **Vibe search** at `/vibe`, where signed in users describe a mood, setting, or feeling in plain English and receive up to 12 ranked movie recommendations with tailored one sentence reasons tied to that exact vibe. It reuses the existing `vibe_searches` and `vibe_search_results` tables from Spec 0002 with zero database migrations, pairs `@google/genai` (`gemini-3.8-flash` with `gemini-3.5-flash-lite` fallback) with parallel local catalog and TMDB resolution, and caches resolved candidate pools in Redis for 24 hours alongside a 10 per day UTC quota to keep per query AI costs bounded.

## Requirements

**User stories**:
- As a signed in movie fan, I want to type a mood or scenario like "rainy night neo noir in Tokyo" and get ranked films with clear reasons tied to my prompt so I can find the right movie for tonight in seconds.
- As a user with an existing watch history, I want an option (on by default) to hide films I have already watched or dismissed from vibe results, and to save any result to my watchlist or open its detail page immediately.
- As a returning user, I want to revisit my recent vibe searches from a history strip without burning my daily AI search quota.

**Acceptance criteria**:
- **AC-1**: `POST /v1/vibes/search` (authenticated, `@Throttle({ default: { limit: 15, ttl: 60_000 } })`, JSON body `{ prompt: string, excludeSeen?: boolean (default true) }`) sanitizes `prompt` in `VibeSearchRequestDto` `@Transform` BEFORE `3..300` char validation and persistence (replacing `[\r\n\t]+` with `" "`, stripping ASCII control characters `[\u0000-\u001F\u007F]`, trimming, and collapsing whitespace), computes `normalizedPrompt = prompt.toLowerCase()`, checks a 24 hour Redis cache (`vibe:cache:v1:<sha256(normalizedPrompt)>`) for a resolved candidate pool (up to 16 `{ movieId, reason }` items + `model`), and on a cache miss verifies the user has fewer than 10 non cached vibe searches today (UTC, counting `vibe_searches` where `model NOT LIKE 'cache:%'`, returning `429 VIBE_QUOTA_EXCEEDED` otherwise) and acquires a 45 second per user Redis inflight lock (`vibe:inflight:<userId>`) with a per request UUID token and atomic Lua compare and delete on release (returning `429 VIBE_SEARCH_IN_PROGRESS` on concurrent uncached searches; failing open if Redis is unreachable because the final `FOR UPDATE` transaction enforces the hard quota).
- **AC-2**: On a cache miss, `GeminiVibeService` calls `@google/genai` `interactions.create` (honoring `GEMINI_MODEL` default `gemini-3.8-flash` and `GEMINI_FALLBACK_MODEL` default `gemini-3.5-flash-lite` on `503`/`429`/timeout, `maxRetries: 0`, `timeout: 12_000` on both primary and fallback, `store: false`, structured JSON schema `{ recommendations: [{ title, releaseYear, reason }] }` requesting 16 distinct real feature films with a 1 sentence reason truncated to 180 chars). Candidates are resolved in parallel batches of 5 via `CatalogService.resolveMovieByTitleAndYear(title, year, user.region, { mode: "http" })` (local Postgres first, then TMDB): per movie `NotFoundException` (`MOVIE_NOT_FOUND`) is dropped, whereas `ServiceUnavailableException` (`TMDB_UNAVAILABLE`) aborts immediately with `503 VIBE_SEARCH_UNAVAILABLE` (without caching or burning quota) so a TMDB outage never poisons the 24h Redis cache. Deduplicated resolved pools (`>= 1` movie) are cached in Redis for 24 hours (`86_400s`). Missing `GEMINI_API_KEY` (`GeminiConfigError`), Gemini failure, or 0 resolved movies return `503 VIBE_SEARCH_UNAVAILABLE` without burning daily quota.
- **AC-3**: Before returning, `VibeService` filters out the caller's `watched` and `dismissed` `movieId`s when `excludeSeen` is `true` (counting excluded candidates in `filteredOutCount`, `0` when `excludeSeen` is `false`, and capping visible results at 12; if every candidate was already seen, it returns `items: []` cleanly with `filteredOutCount > 0`). Inside a short `SELECT id FROM public.users WHERE id = $1 AND deleted_at IS NULL FOR UPDATE` transaction, it rejects soft deleted accounts (`403`), re checks the `< 10` daily non cached quota on cache misses (`429 VIBE_QUOTA_EXCEEDED`), inserts `vibe_searches` (`model: cached ? "cache:" + pool.model : pool.model`) and `vibe_search_results` (`rank 1..N`, `similarity_score: null`), and returns `201 VibeSearchDetailDto` with `model` stripped of any `"cache:"` prefix, `cached`, `filteredOutCount`, `searchesRemainingToday`, `dailySearchLimit` (`10`), `imageBaseUrl`, and `items: VibeSearchResultItemDto[]` (`{ id, rank, reason, libraryStatus, movie: RecommendationMovieDto }`).
- **AC-4**: `GET /v1/vibes/history` (authenticated, `@Throttle({ default: { limit: 60, ttl: 60_000 } })`, query `limit?: 1..20` default `10`) returns `200 VibeHistoryResponseDto`: `{ searches: VibeSearchSummaryDto[] (id, prompt, resultCount computed via LEFT JOIN COUNT(vibe_search_results.id)::int, createdAt), searchesRemainingToday, dailySearchLimit }`, ordered by `created_at DESC` for the authenticated user only.
- **AC-5**: `GET /v1/vibes/:id` (authenticated, `@Throttle({ default: { limit: 60, ttl: 60_000 } })`, UUID `id` validated via `ParseUUIDPipe`) returns `200 VibeSearchDetailDto` for a past search owned by `user.id` (returning `404 VIBE_SEARCH_NOT_FOUND` if missing or owned by another user), deriving `cached = row.model.startsWith("cache:")`, stripping `"cache:"` from `model`, setting `filteredOutCount = 0`, querying `searchesRemainingToday` + `dailySearchLimit`, and returning all persisted `vibe_search_results` rows hydrated with movies, genres, and live `libraryStatus` from `public.user_movies` without burning daily quota.
- **AC-6**: `/vibe` (`apps/web/src/app/vibe/page.tsx` + `apps/web/src/components/vibe/vibe-search-view.tsx`, protected by `middleware.ts`, Warm Cinema Editorial tokens from `design.md`) renders: an editorial prompt form (`3..300` chars with character counter and remaining daily quota badge, kept enabled at `0/10` with a notice that cached prompts still work while distinguishing `429 VIBE_QUOTA_EXCEEDED`, `429 VIBE_SEARCH_IN_PROGRESS`, and generic `429` via `error.code`), 6 clickable starter vibe chips that populate and immediately submit using the current `excludeSeen` toggle, a "Hide movies I have watched or dismissed" checkbox toggle (default on), a staged loading skeleton cycling local copy every 1.5 seconds, a responsive `MovieCard` grid linking to `/movies/${movie.slug}` with tailored vibe reasons and in place Watchlist/Watched/Dismiss controls (`showUndoToast: true`, `useMovieLibraryMutation` patching and invalidating the `["vibe", userId]` prefix for mounted `useQuery(["vibe", userId, activeSearchId])`), clean empty/all seen (with one click "Show watched films too" re submit)/quota reached/error states, and a "Recent vibes" history strip loading past searches on click.
- **AC-7**: All new endpoints and DTOs (`VibesController`, `VibeSearchRequestDto`, `VibeSearchResultItemDto`, `VibeSearchDetailDto`, `VibeSearchSummaryDto`, `VibeHistoryResponseDto`) carry explicit `@nestjs/swagger` decorators (`@ApiForbiddenResponse`, `@ApiTooManyRequestsResponse`, `@ApiServiceUnavailableResponse`), `apps/api/src/openapi.ts` mocks `VibesService` offline cleanly, and `packages/api-client/src/schema.d.ts` is regenerated with zero OpenAPI drift.

## Decision

**Chosen option**: Option 1: Synchronous Gemini Flash vibe generation with 24h Redis candidate caching and per user filtering

Build `VibesModule` (`apps/api/src/vibes/`) in `ApiModule` exposing `POST /v1/vibes/search`, `GET /v1/vibes/history`, and `GET /v1/vibes/:id`. Generate 16 structured vibe candidates via `@google/genai` (`gemini-3.8-flash` + `gemini-3.5-flash-lite` fallback), resolve in parallel against local Postgres and TMDB, cache resolved candidate pools in Redis for 24 hours by normalized prompt, filter per user `watched`/`dismissed` movies at read/persist time, enforce a 10 per day UTC quota on non cached AI calls, and build `/vibe` in `apps/web`.

**Implementation skills**: `gemini-api-dev` (`gemini-api`, `~/.gemini/config/plugins/gemini-api/skills/gemini-api-dev/`) · `nestjs-best-practices` (`Kadajett/agent-nestjs-skills`, `.agents/skills/nestjs-best-practices/`) · `vercel-react-best-practices` (`vercel-labs/agent-skills`, `.agents/skills/vercel-react-best-practices/`) · `tanstack-query` (`tanstack-skills/tanstack-skills`, `.agents/skills/tanstack-query/`)

## Rationale

Reasoning and options: see [rationale.md](./rationale.md).

## Feature design

**Data model sketch**:
Reuses existing Spec 0002 tables (`packages/db/src/schema/vibes.ts`) with zero database migrations:
- `public.vibe_searches`: `id` (uuid PK), `user_id` (uuid FK → `users.id` cascade), `prompt` (text), `normalized_prompt` (text), `model` (text; `"cache:<model>"` on Redis cache hit so daily AI quota excludes cache hits without schema changes), `created_at` (timestamptz). Index `(user_id, created_at DESC)`.
- `public.vibe_search_results`: `id` (uuid PK), `vibe_search_id` (uuid FK → `vibe_searches.id` cascade), `movie_id` (uuid FK → `movies.id` cascade), `rank` (smallint > 0), `reason` (text), `similarity_score` (double precision, `null` for direct Gemini retrieval). Unique `(vibe_search_id, movie_id)` and `(vibe_search_id, rank)`.

**API surface**:
| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `/v1/vibes/search` | `POST` | `{ prompt: string (3..300), excludeSeen?: boolean (default true) }` | `VibeSearchDetailDto` (`id`, `prompt`, `model`, `cached`, `createdAt`, `filteredOutCount`, `searchesRemainingToday`, `dailySearchLimit`, `items[]`, `imageBaseUrl`) | bearer (`15/min`) | `400` validation, `401`, `403`, `429 VIBE_QUOTA_EXCEEDED` / `VIBE_SEARCH_IN_PROGRESS`, `503 VIBE_SEARCH_UNAVAILABLE` |
| `/v1/vibes/history` | `GET` | Query `limit?: 1..20` (default `10`) | `VibeHistoryResponseDto` (`searches[]`, `searchesRemainingToday`, `dailySearchLimit`) | bearer (`60/min`) | `400`, `401`, `403`, `429` |
| `/v1/vibes/:id` | `GET` | Path `id: uuid` | `VibeSearchDetailDto` (reopened search with live `libraryStatus`) | bearer (`60/min`) | `400`, `401`, `403`, `404 VIBE_SEARCH_NOT_FOUND`, `429` |

**Value sourcing**:
| Action | Value produced / displayed | Source |
|---|---|---|
| `POST /v1/vibes/search` | `normalizedPrompt`, Redis cache key | Derived from `prompt.trim().toLowerCase().replace(/\s+/g, " ")` and SHA 256 hex digest (`vibe:cache:v1:<hash>`) |
| `POST /v1/vibes/search` | Resolved candidates (`movieId`, `reason`, `model`) | Redis cache `vibe:cache:v1:<hash>` (24h TTL) if hit; else `GeminiVibeService` (`gemini-3.8-flash` / `gemini-3.5-flash-lite`) + parallel batch of 5 `CatalogService.resolveMovieByTitleAndYear(..., user.region, { mode: "http" })` |
| `POST /v1/vibes/search` | `items[]` + `filteredOutCount` + `libraryStatus` | Candidate pool filtered against caller's `user_movies` (`status IN ('watched', 'dismissed')`) when `excludeSeen = true`, capped at 12; `libraryStatus` hydrated from `user_movies` (`watchlist` / `watched` / `dismissed` / `null`) |
| `POST /v1/vibes/search`, `GET /v1/vibes/history`, `GET /v1/vibes/:id` | `searchesRemainingToday`, `dailySearchLimit` | `Math.max(0, 10 - count)` where `count` is `vibe_searches` for `user.id` with `model NOT LIKE 'cache:%'` and `created_at >= date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'`; `dailySearchLimit = 10` |
| `GET /v1/vibes/history` | `searches[].resultCount` | `LEFT JOIN vibe_search_results` + `COUNT(vibe_search_results.id)::int` grouped by `vibe_searches.id` |
| `GET /v1/vibes/:id` | `model`, `cached`, `filteredOutCount`, `items[]` | `cached = row.model.startsWith("cache:")`, `model` stripped of `"cache:"`, `filteredOutCount = 0`, all persisted `vibe_search_results` joined with `movies`, `movie_genres`, `genres`, and `LEFT JOIN user_movies` |
| Web `/vibe` starter chips | 6 example vibe prompts | Static curated array in `apps/web/src/components/vibe/vibe-search-view.tsx` |
| Web `/vibe` card actions | Optimistic Watchlist/Watched/Dismiss status | Shared `useMovieLibraryMutation` patching and invalidating `["vibe", userId, activeSearchId]` alongside `["library", userId]` and `["recommendations", userId]` |

**Key invariants**:
- Never hold a Postgres `FOR UPDATE` row lock across external Gemini or TMDB network calls; use a short 20 second Redis inflight lock (`vibe:inflight:<userId>`) to serialize concurrent uncached searches per user and a short Postgres transaction only when persisting `vibe_searches` + `vibe_search_results`.
- Redis cache failures (`REDIS_CACHE_CLIENT`) fail open gracefully (treat as cache miss, log warning, never crash the search).
- Failed Gemini or TMDB calls (`503 VIBE_SEARCH_UNAVAILABLE`) never insert a `vibe_searches` row and never burn the user's daily quota.
- Cache hit rows store `model = "cache:<actualModel>"` so history and Feature 12 share links still work seamlessly while non cached AI quota counts remain exact.
- `GET /v1/vibes/:id` strictly enforces `vibe_searches.user_id = user.id`; another user's search ID always returns `404 VIBE_SEARCH_NOT_FOUND`.

**Security model**:
- All `/v1/vibes/*` routes sit behind `SupabaseJwtGuard` → `UserThrottlerGuard` → `ActiveUserGuard`.
- User prompts are treated strictly as untrusted data inside the Gemini user turn (never interpolated into system instructions) with a `300` character hard cap and control character stripping.
- `/vibe` is already protected by `apps/web/src/middleware.ts`, redirecting unauthenticated visitors to `/sign-in`.

**Critical test scenarios**:
- Happy path: authenticated user submits a vibe prompt via `POST /v1/vibes/search`, receives ranked movies with tailored reasons and `searchesRemainingToday = 9`, repeats the same prompt (hitting Redis cache with `cached: true` and `searchesRemainingToday` unchanged at `9`), fetches `GET /v1/vibes/history` and reopens via `GET /v1/vibes/:id` with live `libraryStatus`, verifies **AC-1**, **AC-2**, **AC-3**, **AC-4**, **AC-5**.
- Personal filtering: marking a returned movie `watched` or `dismissed` and searching the same prompt with `excludeSeen: true` omits that movie from `items` and increments `filteredOutCount`, while `excludeSeen: false` includes it with its `libraryStatus`, verifies **AC-3**.
- Quota, validation, and isolation: prompts shorter than 3 or longer than 300 chars return `400`; 11th uncached search in a UTC day returns `429 VIBE_QUOTA_EXCEEDED`; another user calling `GET /v1/vibes/:id` receives `404 VIBE_SEARCH_NOT_FOUND`; unauthenticated requests receive `401`, verifies **AC-1**, **AC-4**, **AC-5**.
- Web and OpenAPI: `/vibe` builds cleanly in `pnpm --filter @movie-app/web build` and `pnpm openapi:generate` succeeds offline with zero drift, verifies **AC-6**, **AC-7**.

## Build plan

Ordered as Tracer Bullet vertical slices:

1. Build `VibesModule` backend (`apps/api/src/vibes/`: `vibes.constants.ts`, `vibes.dto.ts`, `gemini-vibe.service.ts`, `vibes.repository.ts`, `vibes.service.ts`, `vibes.controller.ts`, `vibes.module.ts`), wire into `ApiModule` and `src/openapi.ts`, and regenerate `packages/api-client`, satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**, **AC-5**, **AC-7**.
2. Extend `useMovieLibraryMutation` in `apps/web/src/components/library/use-movie-library-mutation.ts` to patch and invalidate `["vibe", userId]` queries so Watchlist, Watched, and Dismiss toggles on `/vibe` stay in sync with `/` and `/watchlist`, satisfies **AC-6**.
3. Build `/vibe` page (`apps/web/src/app/vibe/page.tsx` and `apps/web/src/components/vibe/vibe-search-view.tsx`) with editorial prompt bar, 6 starter vibe chips, `excludeSeen` toggle, quota indicator, staged loading state, interactive `MovieCard` grid with `/movies/${slug}` links, all seen / quota / error states, and Recent vibes history strip, satisfies **AC-6**.

## Consequences

**Positive**:
- Zero database migrations and zero new npm packages; reuses Spec 0002's `vibe_searches`/`vibe_search_results` tables, Spec 0005's catalog resolution, Spec 0006's `@google/genai` pattern, and Spec 0008's `MovieCard` library actions.
- Covers the entire cinema catalog on day one (not limited to the 450 locally seeded films) while keeping repeat and starter chip searches near zero cost via 24 hour Redis caching.
- Persisting every vibe search in `vibe_searches` makes Feature 12 (Shareable vibe and watchlist links) ready to plug in directly via `share_links.vibe_search_id`.

**Negative / tradeoffs**:
- Cold uncached vibe searches take roughly 2 to 5 seconds synchronously while Gemini generates candidates and uncached TMDB titles resolve (mitigated by staged loading copy and 24 hour Redis caching).
- `movie_embeddings` remains unused until the local catalog grows large enough (10k+ films) to warrant hybrid vector pre retrieval.

**Neutral**:
- Cached vibe searches store `model = "cache:<model>"` in `vibe_searches.model` so daily non cached quota queries stay fast and accurate without altering the table schema.

## Follow-up

- [ ] Feature 12 (Shareable vibe and watchlist links) can attach a "Share this vibe" button to `VibeSearchView` using the persisted `vibe_searches.id` (`share_links.vibe_search_id`).
