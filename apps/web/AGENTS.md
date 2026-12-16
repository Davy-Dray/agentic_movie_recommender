# Web App (`apps/web`)

## Overview

Next.js 15 App Router web frontend deployed to Vercel (`fra1`). Handles public SEO pages, signed in recommendation feeds, Supabase SSR auth callbacks, and typed API requests through `@movie-app/api-client`.

## Key files

| File | Owns |
|---|---|
| `next.config.ts` | Next.js config (`images: { unoptimized: true }`, dev `distDir: ".next-dev"`, wrapped with `withSentryConfig` from `@sentry/nextjs/config` uploading source maps only when `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, and `SENTRY_PROJECT` are set) |
| `src/app/globals.css` | Warm Cinema Editorial dark/light semantic tokens, `@custom-variant dark`, `tw-animate-css`, and shadcn variable aliases |
| `src/components/ui/` | Accessible shadcn/ui Radix primitives (`Button`, `Input`, `Badge`, `Skeleton`, `Tabs`, `Dialog`, `Sheet`, `Toaster`) |
| `src/components/layout/app-shell.tsx` | Responsive `AppShell` (skip link, desktop top navbar, mobile top bar with `ThemeToggle`, desktop and mobile legal/TMDB/JustWatch attribution footer, sticky mobile bottom tab bar) |
| `src/components/movie/` | `PosterImage` (Next.js `<Image unoptimized fill />` + typographic fallback), `MovieCard` / `MovieCardSkeleton`, and `MovieDetailView` / `MovieDetailError` mounted at `/movies/[slug]` |
| `src/components/feedback/` | `EmptyState` and `ErrorState` (`role="alert"`) |
| `src/middleware.ts` | Refreshes Supabase SSR auth cookies via `getUser()`, protects private routes (`/account`, `/watchlist`, `/vibe`, `/onboarding`), excludes `robots.txt` and `sitemap.xml`, and copies cookies on redirect |
| `src/app/auth/callback/route.ts` | OAuth and PKCE password reset code exchange (`exchangeCodeForSession`) with validated `next` redirect and `/sign-in?authError=callback` fallback |
| `src/app/auth/confirm/route.ts` | Email OTP verification (`verifyOtp`) with validated `next` redirect and `/sign-in?authError=confirm` fallback |
| `src/lib/auth/safe-redirect.ts` | Same origin redirect validation blocking protocol relative paths, backslashes, and control characters |
| `src/lib/api.ts` | `getPublicApiClient()` and `getAuthedApiClient()` (`@movie-app/api-client`) helpers |
| `src/lib/regions.ts` | Shared `SUPPORTED_REGIONS` ISO country list reused by `/account` and `/movies/[slug]` |
| `src/components/auth/` | `useSupabaseUser`, `meQueryKey`, `AuthCard`, `EmailVerificationBanner`, and `AccountScheduledForDeletion` recovery gate |
| `src/components/onboarding/` | `SwipeDeck` interactive starter deck (native Pointer Events, WCAG AA buttons, keyboard shortcuts, Undo, skip reset) mounted at `/onboarding` |
| `src/components/feed/` | `HomeFeed` (SSR hydrated signed out editorial hero + featured curated vibes + 8 poster preview, server session guard preventing signed in flash, onboarding redirect, `MovieCard` grid with 2 line AI reasons, 2s job polling) mounted at `/` |
| `src/components/imports/` | `LetterboxdImportCard` (2 MiB client guard, `FormData` CSV upload, 2s job polling, matched/unmatched/skipped summary) mounted on `/onboarding` and `/account` |
| `src/components/library/` | `useMovieLibraryMutation` (optimistic Watchlist/Watched/Dismiss mutations with `onSuccess` Undo and cross cache invalidation) and `WatchlistView` mounted at `/watchlist` |
| `src/components/vibe/` | `VibeSearchView` (natural language prompt bar, 6 starter chips, `excludeSeen` toggle, staged loading, `MovieCard` grid, Recent vibes strip) mounted at `/vibe` |
| `src/components/shares/` | `ShareLinkDialog` (mounted on `/watchlist` and `/vibe`), `SharedLinksCard` (mounted on `/account`), and read only `SharedListView` mounted at `/s/[slug]` with `noindex` metadata and `no-store` `opengraph-image.tsx` |
| `src/lib/{site,seo,json-ld,public-movie,public-vibes}.ts` | Server only canonical URL resolver (`NEXT_PUBLIC_SITE_URL`), `buildPageMetadata()`, XSS safe `<JsonLd />` Schema.org builders (`WebSite`, `Movie`, `CollectionPage` + `ItemList`), and cached SSR loaders |
| `src/app/{robots.ts,sitemap.ts,vibes/}` | Public `robots.txt` (`allow: ["/", "/vibes", "/privacy", "/terms", "/cookies"]`, disallows private routes and `/s/`), `force-dynamic` `sitemap.xml`, `/vibes` directory, `/vibes/[slug]` collection pages (`CuratedVibeCard`, `CuratedVibeCta`, `/vibe?prompt=` prefill), and Satori `opengraph-image.tsx` cards |
| `src/lib/{legal,analytics,sentry-scrub}.ts` | Env backed legal config (`NEXT_PUBLIC_LEGAL_*`), strict opt in PostHog EU wrapper (`posthog-js`, zero PII, manual pathname pageviews), and Sentry v11 `beforeSend` / `beforeSendSpan` PII scrubbers |
| `src/components/legal/` | `CookieConsentProvider` (equal prominence banner, Preferences dialog, `/v1/me` reconciliation, `localStorage` fallback), `CookiePreferencesButton`, and `LegalPageShell` |
| `src/app/{privacy,terms,cookies,error,global-error}.tsx` | Public SSR legal pages (`/privacy`, `/terms`, `/cookies`, recovery exempt) and Warm Cinema Editorial Sentry error boundaries (`error.tsx`, `global-error.tsx`) |
| `src/instrumentation*.ts`, `sentry.*.config.ts` | `@sentry/nextjs` v11 browser, Node server, and Edge instrumentation reading `NEXT_PUBLIC_SENTRY_DSN` with 10% tracing and session replay disabled |

## Commands

```bash
pnpm --filter @movie-app/web dev
pnpm --filter @movie-app/web build
pnpm --filter @movie-app/web typecheck
```

## Conventions

- Inherits root `AGENTS.md` rules (Clean Architecture boundaries, folder by feature, named exports except where Next.js requires default exports, WCAG AA accessibility).
- Build all UI to root `design.md` using semantic Tailwind v4 tokens from `src/app/globals.css` (no hardcoded hex values); support both dark (default) and light modes via `next-themes` class strategy.
- Use `@supabase/ssr` only for auth sessions and cookies; never query application tables directly from the web app.
- Use `createPublicClient()` for cached public SEO pages and `createAuthedClient()` with TanStack Query for signed in flows.
- Never place `SUPABASE_SERVICE_ROLE_KEY` or other server secrets in `apps/web`.

## Gotchas

- `vercel.json` pins serverless functions to `fra1` (Frankfurt) next to Supabase Postgres.
- Vercel builds `apps/web` from the committed `packages/api-client/src/schema.d.ts` without running `api#openapi`.
- Dev output lives in `.next-dev` (`next.config.ts`) so running `pnpm build` never clobbers a running `next dev` server.
- `/design-system` is a dev only showcase that calls `notFound()` whenever `NODE_ENV === "production"`.
- Scope user queries by `userId` (for example `meQueryKey(userId)`) and call `queryClient.clear()` on sign out; `Providers` disables TanStack Query retries on `400`/`401`/`403`/`404`/`409`/`422`/`429`.
- `@sentry/nextjs` v11 exports `withSentryConfig` from `@sentry/nextjs/config` and uses `beforeSendSpan` for streaming trace scrubbing; missing `NEXT_PUBLIC_SENTRY_DSN` or `NEXT_PUBLIC_POSTHOG_KEY` degrade cleanly to no ops in local dev and CI.

## Agent skills

- [vercel-react-best-practices](../../.agents/skills/vercel-react-best-practices/): `vercel-labs/agent-skills`, React and Next.js performance and App Router patterns
- [tanstack-query](../../.agents/skills/tanstack-query/): `tanstack-skills/tanstack-skills`, TanStack Query caching, mutations, and server state
- [sentry-nextjs-sdk](../../.agents/skills/sentry-nextjs-sdk/): `getsentry/sentry-agent-skills`, Next.js error monitoring and tracing

## Related specs

- [0001. Stack and architecture](../../docs/specs/0001-stack-architecture/index.md)
- [0003. Establish Warm Cinema Editorial design system and UI foundation](../../docs/specs/0003-design-system-ui-foundation/index.md)
- [0004. Implement user authentication and account management](../../docs/specs/0004-user-auth-account-management/index.md)
- [0006. Build swipe onboarding and personalized AI recommendation feed](../../docs/specs/0006-swipe-onboarding-personalized-feed/index.md)
- [0007. Import Letterboxd ratings CSV into taste profiles and feed](../../docs/specs/0007-letterboxd-csv-import/index.md)
- [0008. Watchlist, watched, and dismiss actions](../../docs/specs/0008-watchlist-watched-dismiss-actions/index.md)
- [0009. Movie detail page](../../docs/specs/0009-movie-detail-page/index.md)
- [0010. Natural language vibe search](../../docs/specs/0010-vibe-search/index.md)
- [0011. Shareable vibe and watchlist links](../../docs/specs/0011-shareable-vibe-watchlist-links/index.md)
- [0012. Public SEO movie and curated vibe pages](../../docs/specs/0012-public-seo-curated-vibes/index.md)
- [0013. Product analytics, error monitoring, and legal pages](../../docs/specs/0013-analytics-error-monitoring-legal/index.md)

_Drafted by /audit from the repo, worth a quick human pass. Edit freely: once a line stops matching this draft, later runs treat it as curated and will flag rather than overwrite it._
