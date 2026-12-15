# 0011. Shareable vibe and watchlist links

**Date**: 2026-12-15
**Status**: Accepted

## Summary

This spec defines how signed in users create, copy, and revoke read only public share links for their personal watchlist or any saved vibe search, and how visitors view those shared lists at `/s/[slug]` without signing in. It reuses the existing `share_links` table from Spec 0002 with zero database migrations and renders `/s/[slug]` as a public Next.js Server Component with Open Graph and Twitter preview cards.

## Requirements

**User stories**:
- As a signed in movie fan, I want to share a read only link to my watchlist or a vibe search result with friends so they can browse my picks without creating an account.
- As a user who shared a link, I want to copy the link or revoke it anytime from the same screen or from Account settings so I stay in control of what is public.
- As a friend opening a shared link in a chat app or browser, I want a crisp social preview card and a clean, fast movie grid where I can click any film to see details and streaming options.

**Acceptance criteria**:
- **AC-1**: `POST /v1/shares` (authenticated, `@Throttle({ default: { limit: 30, ttl: 60_000 } })`, JSON body `{ targetType: "watchlist" | "vibe_search", vibeSearchId?: string (uuid), title?: string }`) sanitizes `title` in DTO `@Transform` (stripping ASCII control characters `[\u0000-\u001F\u007F]`, normalizing `[\r\n\t]+` to `" "`, collapsing whitespace, and treating empty/whitespace only strings as `undefined` before `@MaxLength(120)`), validates that `vibeSearchId` is omitted/null when `targetType === "watchlist"` and required when `targetType === "vibe_search"` (`400` otherwise), verifies ownership of `vibeSearchId` (`404 VIBE_SEARCH_NOT_FOUND` if missing or owned by another user), runs inside a `FOR UPDATE` transaction on active `public.users` (`deleted_at IS NULL`, `403` otherwise), reuses an existing non revoked (`revoked_at IS NULL`) link for `(user.id, targetType, vibeSearchId)` if present, otherwise enforces a max of 50 active share links per user (`429 SHARE_LIMIT_EXCEEDED`) and inserts a 10 character URL safe slug (`[A-Za-z0-9_-]`) via `INSERT ... ON CONFLICT (slug) DO NOTHING RETURNING` (retrying up to 3 times without aborting the transaction), returning `201 ShareLinkDto` with resolved `title` (`share_links.title ?? vibe_searches.prompt ?? "Shared Watchlist"`).
- **AC-2**: `GET /v1/shares` (authenticated, `@Throttle({ default: { limit: 60, ttl: 60_000 } })`) returns `200 ShareLinksListResponseDto` listing the caller's active (`revoked_at IS NULL`) share links ordered by `created_at DESC` (limit 50), each with `{ id, slug, targetType, vibeSearchId, title, createdAt }` where `title` is resolved via `LEFT JOIN vibe_searches` (`share_links.title ?? vibe_searches.prompt ?? "Shared Watchlist"`).
- **AC-3**: `DELETE /v1/shares/:id` (authenticated, `@Throttle({ default: { limit: 30, ttl: 60_000 } })`, UUID `id` validated via `ParseUUIDPipe`) marks the link revoked (`revoked_at = now()`) when owned by `user.id`, returning `200 { id, revoked: true }` idempotently (even if already revoked) and `404 SHARE_LINK_NOT_FOUND` if missing or owned by another user.
- **AC-4**: `GET /v1/shares/public/:slug` (`@Public()`, `@Throttle({ default: { limit: 60, ttl: 60_000 } })`) validates slug format (`^[A-Za-z0-9_-]{6,32}$`, `400` otherwise) and looks up an active (`revoked_at IS NULL`) share link whose owner is active (`deleted_at IS NULL`), returning `404 SHARE_LINK_NOT_FOUND` if missing, revoked, or soft deleted. It never exposes `ownerUserId`, `email`, or private user fields, and returns `PublicShareDetailDto`: `{ slug, targetType, title, prompt, ownerDisplayName, createdAt, totalCount, imageBaseUrl, items: SharedMovieItemDto[] }` where each `SharedMovieItemDto` contains `{ movie: RecommendationMovieDto, reason: string | null, rank: number | null }` (`watchlist` live from `user_movies` ordered by `updated_at DESC, movie_id ASC` capped at 100 with `totalCount` from live count and `reason: null, rank: null`; `vibe_search` ordered by `rank ASC` with `totalCount = items.length`, `reason`, and `rank`).
- **AC-5**: `/s/[slug]` (`apps/web/src/app/s/[slug]/page.tsx`, `export const dynamic = "force-dynamic"`, `RECOVERY_EXEMPT_PREFIXES` in `app-shell.tsx` including `"/s"`) is a publicly accessible Next.js 15 Server Component (awaiting `params: Promise<{ slug: string }>`) backed by a shared `React.cache` loader (`cache: "no-store"`, 8s timeout) so revocation and soft delete take effect immediately. `generateMetadata` returns `{title} · Reel` and a concise description (`Shared by {ownerDisplayName} · {totalCount} films` or safe fallbacks on `404`/`5xx`), `openGraph`, and `twitter: { card: "summary_large_image" }` paired with `apps/web/src/app/s/[slug]/opengraph-image.tsx` (exempted from `biome.json` `noDefaultExport`, `params: { slug: string }`, flex only Satori `ImageResponse` with Warm Cinema Editorial hex colors, `headers: { "Cache-Control": "no-store" }`, returning HTTP `404` on `400`/`404` and a branded fallback on `5xx`). `page.tsx` maps `400`/`404` to `notFound()` outside `try/catch` (`not-found.tsx` explaining the link is unavailable or revoked) and renders `SharedListView` (header with target badge, resolved title, owner display name fallback `"A Reel member"`, total count + `Showing the 100 most recently added of N films` when truncated, empty state when `items.length === 0`, read only `MovieCard` grid linking to `/movies/${slug}`, and a `/sign-up?next=/s/${slug}` CTA for signed out visitors).
- **AC-6**: Signed in users can open a reusable `ShareLinkDialog` (`apps/web/src/components/shares/share-link-dialog.tsx`) from `/watchlist` (Watchlist tab, disabled when empty/loading/error) and `/vibe` (when `activeSearch && activeSearch.items.length > 0`). Opening the dialog reads `GET /v1/shares` (`["shares", userId]`) to show an existing active link immediately, or lets the user enter an optional title (`maxLength={120}`) and click "Create share link" (`POST /v1/shares`), then copy `/s/${slug}` (handling clipboard errors gracefully), open preview, or revoke (`DELETE /v1/shares/:id`, resetting to create state). `/account` includes a "Shared links" card listing active links (`X/50 active`) with target badge, resolved title, created date, Copy link, and Revoke controls.
- **AC-7**: All new endpoints and DTOs (`SharesController`, `CreateShareLinkDto`, `ShareLinkDto`, `ShareLinksListResponseDto`, `RevokeShareLinkResponseDto`, `PublicShareDetailDto`, `SharedMovieItemDto`) carry explicit `@nestjs/swagger` decorators, `apps/api/src/openapi.ts` mocks `SharesService` offline cleanly, and `packages/api-client/src/schema.d.ts` is regenerated with zero OpenAPI drift.

## Decision

**Chosen option**: Option 1: Dedicated `SharesModule` (`/v1/shares*`) with idempotent active link reuse and public SSR `/s/[slug]`

Build `SharesModule` (`apps/api/src/shares/`) in `ApiModule` backed by the existing `share_links` table, reuse active links per `(owner, targetType, vibeSearchId)` unless revoked, serve live watchlist or persisted vibe picks publicly without leaking owner identity, and render `/s/[slug]` with `opengraph-image.tsx` social preview cards plus `ShareLinkDialog` on `/watchlist`, `/vibe`, and `/account`.

**Implementation skills**: `nestjs-best-practices` (`Kadajett/agent-nestjs-skills`, `.agents/skills/nestjs-best-practices/`) · `vercel-react-best-practices` (`vercel-labs/agent-skills`, `.agents/skills/vercel-react-best-practices/`) · `tanstack-query` (`tanstack-skills/tanstack-skills`, `.agents/skills/tanstack-query/`)

## Rationale

Reasoning and options: see [rationale.md](./rationale.md).

## Feature design

**Data model sketch**:
Reuses existing Spec 0002 `public.share_links` table (`packages/db/src/schema/vibes.ts`) with zero database migrations:
- `id` (uuid PK), `slug` (text unique), `owner_user_id` (uuid FK → `users.id` cascade), `target_type` (`share_target_type` enum: `watchlist` | `vibe_search`), `vibe_search_id` (uuid nullable, composite FK to `vibe_searches(id, user_id)`), `title` (text nullable), `revoked_at` (timestamptz nullable), `created_at` (timestamptz).

**API surface**:
| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `/v1/shares` | `POST` | `{ targetType, vibeSearchId?, title? }` | `ShareLinkDto` (`id, slug, targetType, vibeSearchId, title, createdAt`) | bearer (`30/min`) | `400`, `401`, `403`, `404 VIBE_SEARCH_NOT_FOUND`, `429 SHARE_LIMIT_EXCEEDED` |
| `/v1/shares` | `GET` | none | `ShareLinksListResponseDto` (`links[]`) | bearer (`60/min`) | `401`, `403`, `429` |
| `/v1/shares/:id` | `DELETE` | Path `id: uuid` | `{ id, revoked: true }` | bearer (`30/min`) | `400`, `401`, `403`, `404 SHARE_LINK_NOT_FOUND`, `429` |
| `/v1/shares/public/:slug` | `GET` | Path `slug: string` | `PublicShareDetailDto` (`slug, targetType, title, prompt, ownerDisplayName, createdAt, totalCount, imageBaseUrl, items[]`) | public (`60/min`) | `400`, `404 SHARE_LINK_NOT_FOUND`, `429` |

**Value sourcing**:
| Action | Value produced / displayed | Source |
|---|---|---|
| `POST /v1/shares` | `slug` (10 chars) | Cryptographically random 10 char string from `[A-Za-z0-9_-]` generated via `node:crypto` `randomBytes`, retried up to 3 times on unique collision |
| `POST /v1/shares` | `title` | Optional sanitized request `title`, or `null` (resolved at read time) |
| `GET /v1/shares/public/:slug` | `title`, `prompt`, `ownerDisplayName` | `share_links.title` (fallback `vibe_searches.prompt` for `vibe_search`, `"Shared Watchlist"` for `watchlist`); `vibe_searches.prompt` (`null` for `watchlist`); `users.display_name` (`null` if unset, never email/id) |
| `GET /v1/shares/public/:slug` | `items[]`, `totalCount` | Live `user_movies` (`status = 'watchlist'`) for `watchlist` (capped at 100, `totalCount` from live count) or `vibe_search_results` for `vibe_search`, hydrated with `movies` and `genres` |
| Web `/s/[slug]` (`opengraph-image.tsx`) | 1200x630 PNG social card | `ImageResponse` rendered from `PublicShareDetailDto` (`title`, `totalCount`, `ownerDisplayName`, up to 4 movie titles) |
| Web `ShareLinkDialog` & `/account` | Share URL `${origin}/s/${slug}` | Client `window.location.origin` + `ShareLinkDto.slug`, synchronized via `["shares", userId]` TanStack Query key |

**Key invariants**:
- `GET /v1/shares/public/:slug` never returns `ownerUserId`, `email`, or any private `users`/`user_movies` fields beyond `displayName`.
- Revoking a link (`revoked_at IS NOT NULL`) immediately makes `GET /v1/shares/public/:slug` return `404 SHARE_LINK_NOT_FOUND` (and removes it from `GET /v1/shares`).
- `POST /v1/shares` never exceeds 50 active share links per user (`SHARE_LIMIT_EXCEEDED`).
- Slug validation rejects malformed slugs (anything outside `^[A-Za-z0-9_-]{6,32}$`) with `400` before querying Postgres.

**Security model**:
- `POST /v1/shares`, `GET /v1/shares`, and `DELETE /v1/shares/:id` sit behind `SupabaseJwtGuard` → `UserThrottlerGuard` → `ActiveUserGuard` and scope all queries to `user.id`.
- `GET /v1/shares/public/:slug` is `@Public()` and IP throttled (`60/min`), returning strictly public fields only when `revoked_at IS NULL` and `users.deleted_at IS NULL`.
- `/s/[slug]` is publicly accessible (not in `middleware.ts` private routes) and renders `MovieCard` without `onStatusChange` so visitors cannot mutate anything.

**Critical test scenarios**:
- Happy path: user creates a watchlist share link and a vibe share link via `POST /v1/shares`, repeats `POST` and receives the exact same slug, fetches `GET /v1/shares/public/:slug` unauthenticated and receives live watchlist / vibe items without owner email, revokes via `DELETE /v1/shares/:id`, and confirms `GET /v1/shares/public/:slug` returns `404 SHARE_LINK_NOT_FOUND`, verifies **AC-1**, **AC-2**, **AC-3**, **AC-4**.
- Ownership and validation: user B cannot create a share link for user A's `vibeSearchId` (`404 VIBE_SEARCH_NOT_FOUND`) and cannot revoke user A's share link (`404 SHARE_LINK_NOT_FOUND`); invalid `targetType`/`vibeSearchId` combinations return `400`, verifies **AC-1**, **AC-3**.
- SSR and OpenAPI: `/s/[slug]` and `/s/[slug]/opengraph-image` compile cleanly in `pnpm --filter @movie-app/web build`, SSR returns `200` with `og:title` and `twitter:card` tags (and `404` on revoked/missing slugs), and `pnpm openapi:generate` succeeds offline, verifies **AC-5**, **AC-6**, **AC-7**.

## Build plan

1. Build `SharesModule` (`apps/api/src/shares/`: `shares.constants.ts`, `shares.dto.ts`, `shares.repository.ts`, `shares.service.ts`, `shares.controller.ts`, `shares.module.ts`), wire into `ApiModule` and `src/openapi.ts`, and regenerate `packages/api-client`, satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**, **AC-7**.
2. Build public `/s/[slug]` SSR route (`apps/web/src/app/s/[slug]/page.tsx`, `not-found.tsx`, `opengraph-image.tsx`) and `SharedListView` / `SharedListError` components (`apps/web/src/components/shares/`), satisfies **AC-5**.
3. Build `ShareLinkDialog` (`apps/web/src/components/shares/share-link-dialog.tsx`) and mount Share buttons on `/watchlist` and `/vibe` plus the "Shared links" management card in `/account`, satisfies **AC-6**.

## Consequences

**Positive**:
- Zero database migrations and zero new npm packages; uses Spec 0002's `share_links` table and composite FK constraints directly.
- Public `/s/[slug]` SSR with `opengraph-image.tsx` produces rich social preview cards automatically for messaging apps and social networks.

**Negative / tradeoffs**:
- Live watchlist shares reflect subsequent additions/removals (which most users expect when sharing a watchlist), whereas a frozen watchlist snapshot would require an extra snapshot table.

**Neutral**:
- `MovieCard` already hides its 3 action buttons whenever `onStatusChange` is omitted, making it safely read only on `/s/[slug]` with zero component changes.
