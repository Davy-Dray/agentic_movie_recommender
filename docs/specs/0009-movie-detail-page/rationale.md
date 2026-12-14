# 0009. Rationale: Movie detail page

## Context

Users can now browse a personalized feed on `/` and manage saved lists on `/watchlist`, but `MovieCard` titles are not yet clickable and there is no way to inspect a film's synopsis, cast, director, TMDB rating, or streaming availability before deciding what to watch tonight.

Spec 0005 already built `GET /v1/movies/:idOrSlug` returning full cached metadata, credits, and regional watch providers (`flatrate`, `free`, `rent`, `buy`) with TMDB and JustWatch attribution. Spec 0008 already built `PUT` and `DELETE /v1/library/movies/:movieId` plus `useMovieLibraryMutation`. The main architectural questions for Feature 10 are how `/movies/[slug]` balances public SSR caching with signed in user state (library status and AI pick reason) and how regional streaming availability adapts to both signed in users and signed out visitors.

## Options considered

### Option 1: Public Server Component at `/movies/[slug]` plus authenticated `GET /v1/library/movies/:movieId` client island

Render `/movies/[slug]` as a public Next.js Server Component fetching `GET /v1/movies/{slug}` for fast first paint, dynamic metadata, and clean `404` handling, while a client island fetches `GET /v1/library/movies/:movieId` for signed in users (returning library status and active AI pick reason) and handles optimistic mutations plus inline region switching.

**Pros**:
- Keeps `GET /v1/movies/:idOrSlug` public and cacheable without mixing private user state into SSR HTML, laying a clean foundation for Feature 13 SEO pages.
- Reuses `useMovieLibraryMutation` and TanStack Query cache invalidation so status changes on `/movies/[slug]` immediately reflect on `/` and `/watchlist`.
- Zero database migrations and minimal backend surface (one small `GET` route on `LibraryController`).

**Cons**:
- Signed in users trigger one small parallel client query for their personal status and (if non US region) one regional availability refetch after initial SSR render.

### Option 2: Extend `GET /v1/movies/:idOrSlug` with user state and fetch everything client side

Make `/movies/[slug]` a client only page that sends a Bearer token to `GET /v1/movies/:idOrSlug` and receives `userStatus` and `recommendationReason` inline.

**Pros**:
- Single HTTP request for signed in users.

**Cons**:
- Loses Server Component metadata and fast first paint, forcing a rewrite when Feature 13 adds public SEO, Open Graph cards, and structured data.
- Mixes private user specific fields into a public catalog DTO.

## Rationale

Option 1 cleanly separates public movie catalog data from private user state. Because Feature 13 explicitly calls for search indexable public movie pages with SEO metadata, starting `/movies/[slug]` as a public Server Component now avoids rebuilding the route later while keeping `GET /v1/movies/:idOrSlug` pure. Adding one tiny authenticated endpoint (`GET /v1/library/movies/:movieId`) on `LibraryController` gives signed in users instant access to both their library status and active AI recommendation reason without bloating the catalog API.
