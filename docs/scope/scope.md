# Scope: Movie Recommendation App

A public consumer web app for movie fans on mobile and desktop browsers. You sign in, seed your taste by swiping through films or importing a Letterboxd CSV file, and get a personalized recommendation feed with clear reasons, a watchlist, and natural language vibe search.

**Build approach:** Tracer Bullet (vertical slices, where each feature is built end to end through every layer and works for real).
**Workflow:** Beta (`/check verify`, then `/test` after `/develop`). The project default level of rigor. `/architect` is the recommended first stop for a feature with a real decision, and you can skip it whenever you already know how you want to build. Any feature can carry its own tag (such as `· GA`) to run more or less process.

_These are recommendations to keep your build orderly, not requirements. Skip anything that does not fit: if you already know how to build a feature, run `/develop` and skip `/architect`. You decide when a feature is `done`._

## At a glance

| # | Feature | Phase | Status |
|---|---------|-------|--------|
| 1 | Stack and architecture | Foundation | done |
| 2 | Coding standards and tooling | Foundation | done |
| 3 | Data model | Foundation | done |
| 4 | Design system and UI foundation | Foundation | done |
| 5 | User authentication and account management | Slice 1 | done |
| 6 | Movie catalog sync and local cache | Slice 1 | done |
| 7 | Swipe onboarding and personalized feed | Slice 1 | done |
| 8 | Letterboxd CSV import | Slice 2 | done |
| 9 | Watchlist, watched, and dismiss actions | Slice 3 | done |
| 10 | Movie detail page | Slice 4 | done |
| 11 | Vibe search | Slice 5 | done |
| 12 | Shareable vibe and watchlist links | Slice 6 | done |
| 13 | Public SEO movie and curated vibe pages | Slice 6 | done |
| 14 | Product analytics, error monitoring, and legal pages | Slice 7 | in-progress |

## Foundations

### 1. Stack and architecture · done
spec [0001](../specs/0001-stack-architecture/index.md) · code in `apps/`, `packages/`
Decide the technical stack (web app framework, database, authentication approach, external movie catalog source, AI approach for reasons and vibe search, and hosting) and scaffold a minimal runnable project so every slice builds on real structure.
**Done when:** the stack decision is recorded in a spec, and the empty scaffold boots locally and passes build.
- [x] Decide the stack (spec): `/architect stack and architecture`
- [x] Scaffold from the decision: `/develop stack and architecture`
- [x] Verify it: `/check verify stack and architecture`
- [x] Test it: `/test stack and architecture` (skipped by user after manual verification)

### 2. Coding standards and tooling · done
code in `biome.json`, `.husky/pre-commit`, `.github/workflows/ci.yml`
Capture project conventions and tooling choices into root `AGENTS.md` from the real scaffolded project, then install lint, format, type checking, and pre commit enforcement.
**Done when:** root `AGENTS.md` reflects the real stack, and lint, format, type checking, and pre commit hooks run clean.
- [x] Capture conventions and tooling choices: `/audit`
- [x] Install the tooling: `/develop tooling`
- [x] Check it runs clean: `/test`

### 3. Data model · done
spec [0002](../specs/0002-data-model/index.md) · code in `packages/db/`, `.github/workflows/ci.yml`
Core entities and relationships every slice builds on: users, cached movies with streaming availability, user taste signals (imported ratings, swipes, watchlist, watched, dismissed), personalized recommendations with cached reasons, and shareable links.
**Done when:** entities, keys, and constraints support onboarding, feed generation, vibe search, watchlist tracking, and public sharing without a breaking migration.
- [x] Design it (spec): `/architect data model`
- [x] Build it: `/develop data model`
  - [x] Define all 15 Drizzle tables, enums, types, constraints, and FK indexes in `packages/db` (`AC-1`, `AC-2`, `AC-3`, `AC-4`, `AC-5`)
  - [x] Generate custom `pgvector` extension and schema migrations and apply locally (`AC-1`, `AC-5`)
  - [x] Add automated RLS and FK index check script plus Postgres CI verification job (`AC-2`, `AC-3`)
  - [x] Export typed package surface and verify ESM/CJS build, constraints, and soft delete cascade (`AC-4`, `AC-6`, `AC-7`)
- [x] Verify it: `/check verify data model`
- [x] Test it: `/test data model`

### 4. Design system and UI foundation · done
spec [0003](../specs/0003-design-system-ui-foundation/index.md) · code in `design.md`, `apps/web/src/components/`, `apps/web/src/app/design-system/`
Visual language, responsive mobile and desktop layout primitives, movie card patterns, and accessibility baseline so every screen feels cohesive and easy to use.
**Done when:** `design.md` defines type, color, spacing, and core components, and base components meet WCAG AA contrast, keyboard navigation, and screen reader label standards.
- [x] Design it (spec): `/architect design system and UI foundation`
- [x] Build it: `/develop design system and UI foundation`
  - [x] Write root `design.md`, install UI packages, and configure fonts and dark/light tokens in `globals.css` (`AC-1`, `AC-2`)
  - [x] Add `ThemeProvider`, `ThemeToggle`, theme synced `Toaster`, and shadcn/ui Radix primitives (`AC-2`, `AC-3`)
  - [x] Build responsive `AppShell` with skip link, desktop navbar, mobile top bar, and bottom tab bar (`AC-4`)
  - [x] Build `PosterImage`, `MovieCard`, feedback states, and dev only `/design-system` preview route (`AC-5`, `AC-6`, `AC-7`)
- [x] Verify it: `/check verify design system and UI foundation`
- [x] Test it: `/test design system and UI foundation`

## Slice 1: Core recommendation loop

### 5. User authentication and account management · done · GA
spec [0004](../specs/0004-user-auth-account-management/index.md) · code in `apps/api/src/auth/`, `apps/api/src/account/`, `apps/web/src/components/auth/`, `apps/web/src/middleware.ts`
Real user sign up, sign in, session handling, and account deletion so taste profiles and watchlists stay private and users control their own data.
**Done when:** a user can sign up, sign in, stay signed in across reloads, sign out, and permanently delete their account and stored data.
- [x] Design it (spec): `/architect user authentication and account management`
- [x] Build it: `/develop user authentication and account management`
  - [x] Add global `ES256` `SupabaseJwtGuard`, `ThrottlerGuard`, `ActiveUserGuard`, error codes, and security audit logs in `apps/api` (`AC-1`, `AC-2`, `AC-4`)
  - [x] Implement `/v1/me` REST endpoints and regenerate `packages/api-client` (`AC-3`, `AC-4`)
  - [x] Implement `SupabaseAdminService` and daily BullMQ `account-purge` worker with Redis tombstone (`AC-4`, `AC-5`)
  - [x] Harden middleware and redirect checks, configure local `ES256` keys, and build auth, `/account`, and 30 day recovery UI in `apps/web` (`AC-6`, `AC-7`, `AC-8`)
- [x] Verify it: `/check verify user authentication and account management`
- [x] Test it: `/test user authentication and account management`
- [x] Review it (fresh model): `/check review user authentication and account management`
- [x] Document it: `/document user authentication and account management`

### 6. Movie catalog sync and local cache · done
spec [0005](../specs/0005-movie-catalog-sync/index.md) · code in `apps/api/src/catalog/`, `apps/api/src/auth/`, `packages/api-client/`
Fetch live movie metadata, posters, cast, runtime, and regional streaming availability, and cache them locally so browsing stays fast and external API costs stay low.
**Done when:** movies can be fetched and refreshed on demand, cached entries serve feed and detail views without redundant external calls, and missing metadata falls back gracefully.
- [x] Design it (spec): `/architect movie catalog sync and local cache`
- [x] Build it: `/develop movie catalog sync and local cache`
  - [x] Build `TmdbClientService`, shared Redis rate limiter, single flight lock, and `CatalogRepository` plus `CatalogService` in `CatalogCoreModule` (`AC-2`, `AC-3`, `AC-4`, `AC-5`, `AC-6`, `AC-7`)
  - [x] Add `@OptionalAuth()` and public IP throttling, implement `CatalogHttpModule` endpoints and Swagger DTOs, and regenerate `packages/api-client` (`AC-2`, `AC-3`, `AC-8`)
  - [x] Implement `CatalogSyncModule` and BullMQ `catalog-sync` worker processor with weekly fan out scheduler and circuit breaker (`AC-4`, `AC-7`)
  - [x] Author curated 50 film starter deck manifest and standalone `seed:catalog` CLI script (`AC-1`, `AC-6`)
- [x] Verify it: `/check verify movie catalog sync and local cache`
- [x] Test it: `/test movie catalog sync and local cache`

### 7. Swipe onboarding and personalized feed · done
spec [0006](../specs/0006-swipe-onboarding-personalized-feed/index.md) · code in `apps/api/src/recommendations/`, `apps/web/src/components/onboarding/`, `apps/web/src/components/feed/`, `apps/web/src/app/onboarding/`, `apps/web/src/app/page.tsx`
The first working end to end thread of the product: a signed in user swipes through a starter deck of real movies to seed their taste, then sees a personalized recommendation feed where every pick explains why it fits them.
**Done when:** a new user can complete swipe onboarding on mobile or desktop, taste signals persist in the database, and the feed renders real recommended movies with clear reasons, plus empty and error states.
- [x] Design it (spec): `/architect swipe onboarding and personalized feed`
- [x] Build it: `/develop swipe onboarding and personalized feed`
  - [x] Install `@google/genai`, update `CatalogService` worker freshness, and build `RecommendationsCoreModule` plus `RecommendationsHttpModule` endpoints and `packages/api-client` (`AC-1`, `AC-2`, `AC-3`, `AC-5`, `AC-6`, `AC-9`)
  - [x] Build `GeminiRecommendationsService` (`gemini-3.8-flash`) and `RecommendationRefreshProcessor` in `RecommendationsWorkerModule` (`AC-4`, `AC-5`)
  - [x] Build `/onboarding` interactive `SwipeDeck` UI with native Pointer Events, accessible buttons, keyboard shortcuts, Undo, and skip reset (`AC-1`, `AC-2`, `AC-3`, `AC-7`)
  - [x] Build `/` welcome hero, onboarding redirect, personalized `MovieCard` grid with 2 line AI reasons, 2 second job polling, and refresh controls (`AC-1`, `AC-6`, `AC-8`)
- [x] Verify it: `/check verify swipe onboarding and personalized feed`
- [x] Test it: `/test swipe onboarding and personalized feed`

## Slice 2: Letterboxd import

### 8. Letterboxd CSV import · done
spec [0007](../specs/0007-letterboxd-csv-import/index.md) · code in `apps/api/src/imports/`, `apps/api/src/recommendations/`, `apps/web/src/components/imports/`, `apps/web/src/app/onboarding/`, `apps/web/src/app/account/`
Let users upload their Letterboxd ratings CSV file during onboarding or later, match films against the movie catalog, and refresh their personalized feed from their full watch history.
**Done when:** uploading a valid Letterboxd CSV imports ratings into the user's taste profile, reports matched and unmatched rows clearly, rejects malformed files safely, and updates feed recommendations.
- [x] Design it (spec): `/architect letterboxd csv import`
- [x] Build it: `/develop letterboxd csv import`
  - [x] Build zero dependency RFC 4180 Letterboxd CSV parser, `ImportsCoreModule`, and extended `oneOf` `BackgroundJobDto` plus `JobsService` (`AC-1`, `AC-2`, `AC-4`, `AC-6`)
  - [x] Build `ImportsHttpModule` (`POST /v1/imports/letterboxd` with Multer error code filter, `GET /v1/imports/letterboxd/latest`), wire `openapi.ts`, and regenerate `packages/api-client` (`AC-1`, `AC-6`, `AC-8`)
  - [x] Build `LetterboxdImportProcessor` and `ImportsWorkerModule` on BullMQ `letterboxd-import` with batch resolution, `user_taste_signals`/`user_movies` upserts, and post import feed refresh (`AC-2`, `AC-3`, `AC-4`, `AC-5`)
  - [x] Build reusable `LetterboxdImportCard` in `apps/web` and mount it on `/onboarding` and `/account` (`AC-6`, `AC-7`)
- [x] Verify it: `/check verify letterboxd csv import`
- [x] Test it: `/test letterboxd csv import`

## Slice 3: Watchlist and feedback actions

### 9. Watchlist, watched, and dismiss actions · done
spec [0008](../specs/0008-watchlist-watched-dismiss-actions/index.md) · code in `apps/api/src/library/`, `apps/api/src/recommendations/`, `apps/web/src/components/library/`, `apps/web/src/components/feed/`, `apps/web/src/app/watchlist/`
Let signed in users save recommended movies to a personal watchlist, mark films as already watched, or dismiss picks as not interested so future recommendations get sharper.
**Done when:** watchlist, watched, and not interested actions persist immediately from feed cards, a dedicated watchlist view lists saved films, and watched or dismissed movies stop appearing in the recommendation feed.
- [x] Design it (spec): `/architect watchlist, watched, and dismiss actions`
- [x] Build it: `/develop watchlist, watched, and dismiss actions`
  - [x] Build `LibraryModule` (`/v1/library/movies`, `PUT` and `DELETE /v1/library/movies/:movieId`), wire `openapi.ts`, and regenerate `packages/api-client` (`AC-1`, `AC-2`, `AC-5`, `AC-8`)
  - [x] Update `GET /v1/recommendations` (`LEFT JOIN` filtering, `libraryStatus`, `totalGeneratedCount`, `latestFailedJob` fix) and Gemini worker soft negative `dismissed` cues (`AC-3`, `AC-4`, `AC-8`)
  - [x] Wire optimistic Watchlist, Watched, and Dismiss actions with `onSuccess` Undo toast, single movie rollback, and cleared feed empty state into `HomeFeed` (`AC-6`)
  - [x] Build `/watchlist` page with responsive Watchlist, Watched, and Dismissed tabs, live counts, sort selector, `useInfiniteQuery` Load more pagination, and tailored empty states (`AC-7`)
- [x] Verify it: `/check verify watchlist, watched, and dismiss actions`
- [x] Test it: `/test watchlist, watched, and dismiss actions`

## Slice 4: Movie detail view

### 10. Movie detail page · done
spec [0009](../specs/0009-movie-detail-page/index.md) · code in `apps/api/src/library/`, `apps/web/src/app/movies/[slug]/`, `apps/web/src/components/movie/`, `apps/web/src/lib/regions.ts`
Give users enough context on any movie to decide whether to watch it tonight: synopsis, cast, runtime, release year, streaming availability, and quick watchlist or watched controls.
**Done when:** clicking any movie card opens its detail view with cached metadata and streaming info, supports keyboard navigation, and lets signed in users update watchlist or watched status in place.
- [x] Design it (spec): `/architect movie detail page`
- [x] Build it: `/develop movie detail page`
  - [x] Add `GET /v1/library/movies/:movieId` (`MovieLibraryStateResponseDto`) and regenerate `packages/api-client` (`AC-1`, `AC-7`)
  - [x] Extract shared `SUPPORTED_REGIONS` helper and extend `useMovieLibraryMutation` with `["library-movie", userId, movieId]` cache sync and `previousStatus` rollback (`AC-4`, `AC-5`)
  - [x] Build `/movies/[slug]` Server Component (`page.tsx`, `not-found.tsx`, cached SSR loader) and `MovieDetailView` client island with hero, AI reason callout, regional "Where to watch" switcher, cast grid, and accessible action bar (`AC-2`, `AC-3`, `AC-4`, `AC-5`)
  - [x] Wire `href` links to `/movies/[slug]` on `HomeFeed` (including `prefetch={false}` preview posters) and `WatchlistView` and add visible focus ring on `MovieCard` (`AC-6`)
- [x] Verify it: `/check verify movie detail page`
- [x] Test it: `/test movie detail page`

## Slice 5: Vibe search

### 11. Vibe search · done
spec [0010](../specs/0010-vibe-search/index.md) · code in `apps/api/src/vibes/`, `apps/web/src/components/vibe/`, `apps/web/src/app/vibe/`
Natural language search where users describe a mood, setting, or feeling and get ranked movie recommendations with tailored reasons, designed to keep AI usage costs predictable.
**Done when:** submitting a vibe query returns relevant movies with specific reasons tied to the prompt, handles empty or rate limited states cleanly, and keeps per query AI cost bounded.
- [x] Design it (spec): `/architect vibe search`
- [x] Build it: `/develop vibe search`
  - [x] Build `VibesModule` (`GeminiVibeService`, `VibesRepository`, `VibesService`, `VibesController` for `POST /v1/vibes/search`, `GET /v1/vibes/history`, `GET /v1/vibes/:id`), wire `ApiModule` and `openapi.ts`, and regenerate `packages/api-client` (`AC-1`, `AC-2`, `AC-3`, `AC-4`, `AC-5`, `AC-7`)
  - [x] Extend `useMovieLibraryMutation` to patch and invalidate `["vibe", userId]` prefix queries in place (`AC-6`)
  - [x] Build `/vibe` page (`page.tsx` and `VibeSearchView`) with prompt bar, 6 starter vibe chips, `excludeSeen` toggle, quota badge, staged loading copy, interactive `MovieCard` grid, all seen/quota/error states, and Recent vibes history strip (`AC-6`)
- [x] Verify it: `/check verify vibe search`
- [x] Test it: `/test vibe search`

## Slice 6: Sharing and public discovery

### 12. Shareable vibe and watchlist links · done
spec [0011](../specs/0011-shareable-vibe-watchlist-links/index.md) · code in `apps/api/src/shares/`, `apps/web/src/app/s/[slug]/`, `apps/web/src/components/shares/`, `apps/web/src/lib/public-share.ts`
Generate read only public links for a vibe search result or a personal watchlist so users can share picks with friends without requiring recipients to sign in.
**Done when:** a signed in user can create and revoke a public share link for their watchlist or a vibe result, visitors can view the shared list cleanly without signing in, and social preview cards render properly.
- [x] Design it (spec): `/architect shareable vibe and watchlist links`
- [x] Build it: `/develop shareable vibe and watchlist links`
  - [x] Build `SharesModule` (`POST /v1/shares`, `GET /v1/shares`, `DELETE /v1/shares/:id`, public `GET /v1/shares/public/:slug`), wire `ApiModule` and `openapi.ts`, and regenerate `packages/api-client` (`AC-1`, `AC-2`, `AC-3`, `AC-4`, `AC-7`)
  - [x] Build public `/s/[slug]` SSR route (`page.tsx`, `not-found.tsx`, `opengraph-image.tsx` with `no-store` caching) and `SharedListView` / `SharedListError`, plus `AppShell` `"/s"` and `biome.json` overrides (`AC-5`)
  - [x] Build `ShareLinkDialog` and mount Share controls on `/watchlist`, `/vibe`, and the "Shared links" list on `/account` (`AC-6`)
- [x] Verify it: `/check verify shareable vibe and watchlist links`
- [x] Test it: `/test shareable vibe and watchlist links`

### 13. Public SEO movie and curated vibe pages · done
spec [0012](../specs/0012-public-seo-curated-vibes/index.md) · code in `apps/api/src/vibes/`, `apps/api/src/catalog/`, `apps/web/src/app/vibes/`, `apps/web/src/app/robots.ts`, `apps/web/src/app/sitemap.ts`, `apps/web/src/lib/seo.ts`
Public landing page, search indexable movie pages, and curated vibe collection pages so new movie fans discover the app through web search before signing in.
**Done when:** public landing, movie, and curated vibe pages render fast with SEO metadata, structured data, sitemap, social cards, and clear sign in prompts to personalize recommendations.
- [x] Design it (spec): `/architect public seo movie and curated vibe pages`
- [x] Build it: `/develop public seo movie and curated vibe pages`
  - [x] Add public curated vibes and sitemap API endpoints, 8 collection manifest, `seed:vibes` CLI script, and regenerated `packages/api-client` (`AC-1`, `AC-2`, `AC-3`, `AC-8`)
  - [x] Build site SEO helpers (`site.ts`, `seo.ts`, `<JsonLd />`), `robots.ts`, `sitemap.ts`, `/s/[slug]` `noindex`, and `/movies/[slug]` Open Graph plus `Movie` JSON LD (`AC-4`, `AC-5`, `AC-6`)
  - [x] Build `/vibes` directory, `/vibes/[slug]` collection pages with `opengraph-image.tsx` and `CollectionPage` JSON LD, and `/vibe?prompt=` prefill handoff (`AC-7`)
  - [x] Convert `/` to an async Server Component with root `opengraph-image.tsx`, `WebSite` JSON LD, and immediate editorial landing hydration in `HomeFeed` (`AC-8`)
- [x] Verify it: `/check verify public seo movie and curated vibe pages`
- [x] Test it: `/test public seo movie and curated vibe pages`

## Slice 7: Launch readiness

### 14. Product analytics, error monitoring, and legal pages · in-progress
spec [0013](../specs/0013-analytics-error-monitoring-legal/index.md) · code in `packages/db/src/schema/users.ts`, `apps/api/src/account/`, `apps/api/src/common/analytics/`, `apps/api/src/common/sentry/`, `apps/web/src/lib/{legal,analytics,sentry-scrub}.ts`, `apps/web/src/components/legal/`, `apps/web/src/app/{privacy,terms,cookies,error,global-error}.tsx`
Measure core health metrics (onboarding completion, watchlist saves, vibe searches, and runtime failures) and publish the privacy policy, terms of use, and cookie notice required for a public launch.
**Done when:** key product events and errors are recorded without leaking private user data, legal pages are linked from the footer and sign up flow, and cookie notice preferences are respected.
- [x] Design it (spec): `/architect product analytics, error monitoring, and legal pages`
- [x] Build it: `/develop product analytics, error monitoring, and legal pages`
  - [x] Add `analytics_consent` columns to `public.users`, extend `/v1/me` with audit logging, and regenerate `packages/api-client` (`AC-1`)
  - [x] Build env configured `/privacy`, `/terms`, and `/cookies` SSR pages, SEO updates, global attribution footer, and `/sign-up` notice (`AC-7`, `AC-8`)
  - [x] Build cookie consent banner, reconciliation, `/account` toggle, PostHog EU web events, and consent gated BullMQ worker analytics (`AC-2`, `AC-3`, `AC-4`, `AC-8`)
  - [x] Wire `@sentry/nextjs` and `@sentry/nestjs` (HTTP and BullMQ workers) with 10 percent tracing, PII scrubbing, error boundaries, and `turbo.json` env vars (`AC-5`, `AC-6`)
- [ ] Verify it: `/check verify product analytics, error monitoring, and legal pages`
- [ ] Test it: `/test product analytics, error monitoring, and legal pages`

## Deferred
Out of scope for the current build pass, kept here so the plan stays honest.
- **Taste profile and reimport dashboard**: view rating breakdowns, top genres, and manage Letterboxd reimports · needs a decision
- **Email digests and alerts**: weekly personalized movie picks and streaming availability alerts · needs a decision
- **Monetization and billing**: paid subscription tier or streaming referral links · needs a decision · GA
- **Multi language support**: localized interface and regional catalog copy · needs a decision

## Legend

**The decision box.** Every feature that needs a decision carries one box whose label ends with `(spec)`. Its wording varies (`Design it (spec)` normally, `Decide the stack (spec)` on Stack and architecture), so skills locate it by that `(spec)` suffix. Every other box is an execution box, and `/architect` never ticks one.

**Feature lifecycle:** the scope updates as a feature moves; each row shows what appears and who sets it:

| State | Set by | The feature shows |
|---|---|---|
| `planned` · needs a decision | `/scope` | one box: `Design it (spec): /architect <feature>` |
| `in-progress` (designed) | **`/architect` at spec capture** | `Design it` ticked; spec linked; `Build it: /develop <feature>` with **2 to 5 milestones**; the tier's closing boxes (`Verify it` Alpha+, `Test it` Beta+, `Review it` + `Document it` GA); any surfaced follow up enrolled |
| `in-progress` (building) | `/develop` | milestone sub boxes tick one by one; code pointer filled |
| `in-progress` (verified) | `/check verify` | `Build it` and milestones ticked; `Verify it` ticked |
| `done` | **you, when you decide it is** (any skill sets it when you say so); `/sync` reconciles | boxes you ran ticked, skipped ones marked skipped; the tier's last stage (`Prototype` → after `/develop`; `Alpha` → after `/check verify`; `Beta`/`GA` → after `/test`) is the suggested point to call it done; `/sync` captures conventions |

- **Next step** = the first unticked box (always a command or a tracked milestone).
- **needs a decision** = run `/architect` first; otherwise go straight to `/develop` (or `/audit` for coding standards and tooling). The tag drops once the spec is captured.
- **Atomic build tasks live in the spec's `## Build plan`, not here:** the scope carries only the milestone rollup.
- **Status** `planned` → `in-progress` → `done`, plus `existing` (before this workflow) and `dropped` (removed from scope, kept for history).
- **Approach tag** beside a heading (such as `· Facade`) overrides the project default for that feature; no tag inherits it.
- **Workflow tier tag** beside a heading (such as `· GA`, `· Prototype`) sets that one feature's rigor above or below the project default; no tag inherits the default. It sets the feature's check boxes and each skill's next suggestion.
- **Workflow** (header line) is the project default for what runs after `/develop`: **Prototype** = nothing (rely on `/develop`'s own build time self check); **Alpha** = `/check verify`; **Beta** = `/check verify` then `/test`; **GA** = adds a fresh model `/check review` then `/document`. A feature built on an unratified decision (an `Assumed` spec) stays flagged, and that never blocks `done`.
- **Pointer line** (`spec <n> · code in <path>`): the spec link added by `/architect`, the code path by `/develop`.
