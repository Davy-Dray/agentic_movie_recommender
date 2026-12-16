# 0013. Product analytics, error monitoring, and legal pages

**Date**: 2026-12-15
**Status**: In Progress

## Summary

This spec defines how Reel measures core product health, captures runtime crashes, and publishes the legal pages needed for a public EU launch. It adds strict opt in product analytics through PostHog EU (on both the web app and background workers), wires Sentry error monitoring with 10 percent performance tracing across web, API, and BullMQ workers, and ships public `/privacy`, `/terms`, and `/cookies` pages with a global attribution footer. For building, the work lands in four end to end vertical slices: consent persistence on `public.users`, public legal pages and footer, PostHog analytics with cookie consent controls, and Sentry monitoring with strict PII scrubbing.

## Requirements

**User stories**:
- As a visitor or signed in user, I want clear control over whether analytics cookies are enabled before any tracking starts so that my privacy preferences are respected across sessions and devices.
- As a visitor considering signing up, I want easy access to the Privacy Policy, Terms of Use, Cookie Notice, and data source attributions so that I understand how my data is handled.
- As the product owner, I want accurate counts of sign ups, onboarding completions, Letterboxd imports, feed refreshes, watchlist saves, vibe searches, and share links without collecting personal text so that I can measure product health safely.
- As the engineer operating Reel, I want unexpected runtime crashes and terminal background job failures reported to Sentry with clean stack traces and zero leaked secrets so that I can fix production issues quickly.

**Acceptance criteria**:
- **AC-1**: `public.users` adds `analytics_consent` (`boolean NOT NULL DEFAULT false`) and `analytics_consent_updated_at` (`timestamptz NULL`) in a Drizzle migration with RLS preserved; `GET /v1/me` returns both fields, `PATCH /v1/me` accepts optional `analyticsConsent?: boolean` (rejecting `null` with `400`), sets `analyticsConsentUpdatedAt` to the current UTC timestamp whenever `analyticsConsent` is explicitly provided (even on a first time `false` save), records `"account.analytics_consent_updated"` in `AuditLoggerService`, and regenerates `packages/api-client` cleanly.
- **AC-2**: First time visitors see an accessible cookie consent banner with equal prominence **Accept analytics** and **Decline** buttons, and zero PostHog network requests fire before explicit acceptance. The choice persists in `localStorage` (`reel_cookie_consent_v1`); when storage is blocked, state starts `undecided` in memory and is excluded from sign in reconciliation. `CookieConsentProvider` runs its own `useMeQuery` on all routes (independent of `AppShell` recovery exemptions) and skips `PATCH /v1/me` if `me.deletedAt !== null`. When a visitor signs in, if `analyticsConsentUpdatedAt === null` and a persisted local banner choice exists, the web app syncs that choice to `PATCH /v1/me`; once saved on the account, the server value wins across devices, and post sign in `identify` plus `auth_signed_in` wait until `GET /v1/me` resolves. Clicking **Cookie preferences** in the footer or toggling analytics on `/account` updates consent immediately (calling `posthog.opt_in_capturing()` when re enabling, and rolling back with an error toast if `/account` `PATCH /v1/me` fails); signing out calls `posthog.reset()`.
- **AC-3**: When `NEXT_PUBLIC_POSTHOG_KEY` is set and consent is accepted, `posthog-js` initializes directly against PostHog EU (`NEXT_PUBLIC_POSTHOG_HOST`, defaulting to `https://eu.i.posthog.com`) with `autocapture: false`, `capture_pageview: false` (manual App Router route change capture with pathname only and no query parameters), session recording disabled, and `identify(user.id)` using only the opaque user UUID. Explicit named events fire for `auth_signed_up`, `auth_signed_in`, `onboarding_completed` (`source: "swipe"` with `swipeCount: nonSkipCount`), `movie_library_updated` (in `onSuccess` with `surface`, skipping Undo reversals), `vibe_search_submitted` (in `onSuccess` with `resultCount`, `excludeSeen`, and `usedStarterChip`), `share_link_created` (`type: "watchlist" | "vibe"`), and `curated_vibe_cta_clicked` (on *"Try this vibe in Vibe search"* and *"Create free account"* only) with bounded non PII properties (never email, display name, raw vibe prompt text, or CSV contents). When the key is unset, all tracking helpers act as silent no ops.
- **AC-4**: `apps/api` provides an `AnalyticsModule` wrapping `posthog-node` (configured for EU host, attaching an explicit `error` listener so async transport errors never crash workers, flushing in `onApplicationShutdown` with a 3 second timeout `try/catch`, silent no op when `POSTHOG_API_KEY` is unset). `LetterboxdImportProcessor` and `RecommendationRefreshProcessor` check the user's `analytics_consent` flag in Postgres before emitting `letterboxd_import_completed`, `onboarding_completed` (`source: "letterboxd"`, emitted only when `onboarding_completed_at` transitions from `NULL`), and `recommendation_refresh_completed` (with `trigger: "onboarding" | "import" | "manual"` passed in `RecommendationRefreshJobData`) using opaque `distinctId: userId` and aggregate counts only. Declined users emit zero server side PostHog events, and PostHog network failures never fail or retry a background job.
- **AC-5**: `apps/web` configures `@sentry/nextjs` across browser, Node server, and Edge runtimes (`src/instrumentation.ts`, `src/instrumentation-client.ts`, `sentry.server.config.ts`, `sentry.edge.config.ts`, and `withSentryConfig` in `next.config.ts`), reading `NEXT_PUBLIC_SENTRY_DSN` in all three runtimes with `sendDefaultPii: false`, `tracesSampleRate: 0.1`, session replay disabled, and shared `beforeSend` plus `beforeSendTransaction` scrubbers stripping emails, cookies, auth headers, and query strings (including `/auth/callback`, `/auth/confirm`, and `/vibe`). `src/app/global-error.tsx` (importing `./globals.css` and rendering a plain `<a href="/">` Home link) and `src/app/error.tsx` capture React render exceptions and render an accessible Warm Cinema Editorial fallback with Retry and Home actions. Missing `NEXT_PUBLIC_SENTRY_DSN` runs as a clean no op, missing `SENTRY_AUTH_TOKEN` skips source map upload cleanly, and new build time env vars are declared in `turbo.json`.
- **AC-6**: `apps/api` initializes `@sentry/nestjs` before Nest bootstraps in both `src/main.ts` and `src/worker.ts` (never in `src/openapi.ts`) with `sendDefaultPii: false`, `tracesSampleRate: 0.1`, and shared `beforeSend` plus `beforeSendTransaction` scrubbers stripping `Authorization`, `Cookie`, user emails, multipart CSV bodies, and raw vibe prompt strings across `request.data`, `extra`, `breadcrumbs`, and `exception`. `configureApp()` accepts an optional `onServerError` callback wired from `main.ts` into `GlobalHttpExceptionFilter` so `app.config.ts` and `openapi.ts` never import `@sentry/nestjs`; the filter reports unexpected 5xx exceptions while ignoring 4xx client errors (`400`, `401`, `403`, `404`, `409`, `413`, `422`, `429`). All four BullMQ processors (`LetterboxdImportProcessor`, `RecommendationRefreshProcessor`, `AccountPurgeProcessor`, `CatalogSyncProcessor`) report terminal failures via a shared helper in `@OnWorkerEvent("failed")` when retries are exhausted or on unexpected `UnrecoverableError` (ignoring user domain errors such as `LetterboxdCsvValidationError` or `USER_INACTIVE`), attaching `jobName`, `jobId`, and optional `userId` tag without raw payload text. Missing `SENTRY_DSN` runs as a clean no op.
- **AC-7**: `apps/web` serves three public SSR legal pages at `/privacy`, `/terms`, and `/cookies`, styled with Warm Cinema Editorial tokens (`design.md`), reading operator name, contact email, jurisdiction, and effective date from `apps/web/src/lib/legal.ts` (backed by optional `NEXT_PUBLIC_LEGAL_*` env vars with Reel defaults). `/privacy` discloses EU hosting (Supabase Frankfurt, Vercel `fra1`, Railway EU West, Resend EU, PostHog EU), US processing transfers (Google Gemini API and TMDB API), account deletion and 30 day purge, and GDPR rights. `/cookies` lists strictly necessary auth and theme storage separately from optional PostHog analytics cookies and includes an inline button to open Cookie preferences. All three routes are recovery exempt in `AppShell`, allowed in `robots.txt`, and included in `sitemap.xml` with canonical metadata.
- **AC-8**: `AppShell` renders a compact accessible footer at the bottom of the main scroll area on desktop and mobile (with bottom clearance above the sticky mobile tab bar) containing links to `/privacy`, `/terms`, and `/cookies`, a **Cookie preferences** trigger, the required TMDB notice (*"This product uses the TMDB API but is not endorsed or certified by TMDB."*), and JustWatch attribution for regional streaming availability. `/sign-up` displays a passive legal notice below the form and Google OAuth button linking to `/terms` and `/privacy`, and `/account` includes a Privacy and analytics section displaying and toggling `analyticsConsent`.

## Decision

**Chosen option**: Option 2: Strict opt in PostHog EU (web plus consent gated workers), Sentry 10 percent tracing across web and API, and env configured SSR legal pages

Store `analytics_consent` on `public.users` to gate both browser and background worker PostHog EU events, wire `@sentry/nextjs` and `@sentry/nestjs` with 10 percent tracing and strict PII scrubbing, and publish `/privacy`, `/terms`, and `/cookies` with a global attribution footer and passive sign up notice.

**Implementation skills**: `sentry-nextjs-sdk` (`getsentry/sentry-agent-skills`, `.agents/skills/sentry-nextjs-sdk/`) · `nestjs-best-practices` (`Kadajett/agent-nestjs-skills`, `.agents/skills/nestjs-best-practices/`) · `vercel-react-best-practices` (`vercel-labs/agent-skills`, `.agents/skills/vercel-react-best-practices/`) · `supabase-postgres-best-practices` (`supabase/agent-skills`, `.agents/skills/supabase-postgres-best-practices/`)

## Rationale

Reasoning, context, and options considered: see [rationale.md](rationale.md).

## Feature design

**Data model sketch**:
One existing table is extended (`packages/db/src/schema/users.ts`); no new tables are added, and `users` keeps `.enableRLS()` with zero PostgREST policies.

| Table | Column | Type | Nullability | Default | Notes |
|---|---|---|---|---|---|
| `public.users` | `analytics_consent` | `boolean` | NOT NULL | `false` | Authoritative opt in flag for signed in users; read by web and BullMQ workers |
| `public.users` | `analytics_consent_updated_at` | `timestamp with time zone` | NULL | `null` | Set to UTC `now()` whenever `analytics_consent` is explicitly saved; `null` indicates no account choice recorded yet |

**State transitions**:
Cookie consent state per browser session:
`undecided` (banner visible, PostHog not initialized) → `accepted` (banner hidden, PostHog EU initialized, events enabled) or `declined` (banner hidden, PostHog never initialized or opted out and cleared).
Users may transition freely between `accepted` and `declined` at any time via the footer **Cookie preferences** dialog or the `/account` Privacy toggle.

Sign in reconciliation rule:
- `CookieConsentProvider` runs its own `useMeQuery(user?.id, Boolean(user))` on all routes (so reconciliation runs even on recovery exempt pages like `/movies/*`, `/vibes/*`, or `/privacy`).
- Skip `PATCH /v1/me` reconciliation if `me.deletedAt !== null` (soft deleted accounts cannot mutate `/v1/me`).
- If server `analyticsConsentUpdatedAt === null` and a persisted `localStorage["reel_cookie_consent_v1"]` value (`"accepted"` or `"declined"`) exists, send `PATCH /v1/me` once with that boolean (in memory fallback state when `localStorage` is blocked is never synced up).
- If server `analyticsConsentUpdatedAt !== null`, mirror `analyticsConsent` into local state and `localStorage` so account preferences stay consistent across devices.
- Defer post sign in `posthog.identify(user.id)` and `auth_signed_in` until `GET /v1/me` resolves so a locally accepted browser signing into an opted out account never leaks a pre reconciliation event.
- When transitioning from `declined` back to `accepted`, explicitly call `posthog.opt_in_capturing()` after init; if `/account` `PATCH /v1/me` fails, roll back local consent state and show an error toast.
- On sign out, call `posthog.reset()` while keeping the device's `reel_cookie_consent_v1` choice intact so the visitor is not re prompted on the same browser.

**API surface**:
No new HTTP endpoints are added; existing `/v1/me` endpoints are extended and regenerated into `packages/api-client`.

| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `/v1/me` | `GET` | None | Existing `MeResponseDto` fields plus `analyticsConsent: boolean`, `analyticsConsentUpdatedAt: string \| null` | Bearer (`SupabaseJwtGuard`, `ActiveUserGuard`, `@AllowSoftDeleted()`) | `401` unauthorized |
| `/v1/me` | `PATCH` | Existing `UpdateMeDto` fields plus optional `analyticsConsent?: boolean` (`@ValidateIf((_, v) => v !== undefined) @IsBoolean()`) | Updated `MeResponseDto` | Bearer (`SupabaseJwtGuard`, `ActiveUserGuard`) | `400` invalid or null boolean, `401` unauthorized, `403` soft deleted |

**Event taxonomy (explicit named events only, zero PII)**:

| Event name | Emitted from | Trigger and key properties (bounded, non PII) |
|---|---|---|
| `auth_signed_up` | `apps/web` | Email `signUp()` success with `(data.user?.identities?.length ?? 0) > 0`, or Google OAuth callback consuming one time `sessionStorage` `"sign_up"` intent flag; `method: "email" \| "google"` |
| `auth_signed_in` | `apps/web` | Email `signInWithPassword()` success, or Google OAuth callback consuming one time `sessionStorage` `"sign_in"` intent flag (never on page reload or `INITIAL_SESSION`, emitted after `GET /v1/me` consent check); `method: "email" \| "google"` |
| `onboarding_completed` | `apps/web` (`swipe`) and `apps/api` worker (`letterboxd`) | Swipe deck completion (`source: "swipe"`, `swipeCount: nonSkipCount`) or `LetterboxdImportProcessor` when `onboarding_completed_at` transitions from `NULL` (`source: "letterboxd"`) |
| `movie_library_updated` | `apps/web` | `useMovieLibraryMutation` `onSuccess` (skipping Undo toast reversals); `action: "watchlist" \| "watched" \| "dismissed" \| "removed"`, `surface: "feed" \| "detail" \| "vibe" \| "watchlist"` |
| `vibe_search_submitted` | `apps/web` | `VibeSearchView` `onSuccess`; `usedStarterChip: boolean` (`true` only on direct starter chip click), `excludeSeen: boolean`, `resultCount: number` |
| `share_link_created` | `apps/web` | `ShareLinkDialog` `onSuccess`; `type: "watchlist" \| "vibe"` (mapped from API `targetType: "vibe_search"`) |
| `curated_vibe_cta_clicked` | `apps/web` | `CuratedVibeCta` click on *"Try this vibe in Vibe search"* or *"Create free account"* (not secondary *"Sign in"*); `slug: string` |
| `letterboxd_import_completed` | `apps/api` (worker) | `LetterboxdImportProcessor` on completion; `matchedCount: number`, `unmatchedCount: number`, `skippedCount: number` |
| `recommendation_refresh_completed` | `apps/api` (worker) | `RecommendationRefreshProcessor` on completion; `trigger: "onboarding" \| "import" \| "manual"` (passed in `RecommendationRefreshJobData`), `recommendationCount: number` |

**Value sourcing**:

| Action | Value produced or displayed | Source |
|---|---|---|
| Cookie banner initial state (signed out) | `consentStatus` (`undecided` / `accepted` / `declined`) | `localStorage["reel_cookie_consent_v1"]` wrapped in `try/catch` (falls back to in memory `undecided` when storage is blocked, never synced up on sign in) |
| Account privacy toggle and post sign in consent | `analyticsConsent`, `analyticsConsentUpdatedAt` | `public.users.analytics_consent` and `public.users.analytics_consent_updated_at` returned by `GET /v1/me` |
| Server side worker analytics gate | `shouldCapture` boolean | Fresh read of `public.users.analytics_consent` by `userId` in Postgres right before calling `posthog-node` |
| Recommendation refresh `trigger` property | `"onboarding" \| "import" \| "manual"` | Explicit `trigger` field on `RecommendationRefreshJobData` passed by `OnboardingService` (`"onboarding"`), `LetterboxdImportProcessor` (`"import"`), and `RecommendationsService` (`"manual"` default) |
| OAuth sign up vs sign in distinction | `auth_signed_up` vs `auth_signed_in`, `method: "google"` | One time `sessionStorage` intent flag set before `signInWithOAuth()` on `/sign-up` or `/sign-in` and cleared on consumption after `/auth/callback` |
| PostHog distinct user identifier | `distinctId` | Opaque `user.id` UUID from Supabase Auth (web) or job `userId` (worker); never email or display name |
| Manual pageview path | `$current_url` / pathname | Next.js `usePathname()` only (query strings stripped to avoid leaking auth codes or vibe prompt params) |
| Legal page operator identity | Operator name, contact email, governing jurisdiction, effective date | `apps/web/src/lib/legal.ts` reading `NEXT_PUBLIC_LEGAL_OPERATOR_NAME`, `NEXT_PUBLIC_LEGAL_CONTACT_EMAIL`, `NEXT_PUBLIC_LEGAL_JURISDICTION`, `NEXT_PUBLIC_LEGAL_EFFECTIVE_DATE` with defaults (`Reel`, `privacy@reel.app`, `European Union`, `2026-12-15`) |
| Legal page subprocessor and residency list | Hosted regions and US transfer disclosures | Fixed copy derived from spec `0001` (EU: Supabase Frankfurt, Vercel `fra1`, Railway EU West, Resend EU, PostHog EU; US: Google Gemini API, TMDB API) |
| Footer attribution copy | TMDB legal disclaimer and JustWatch attribution | Static constant in `AppShell` footer and `/terms` matching TMDB API terms (*"This product uses the TMDB API but is not endorsed or certified by TMDB."*) |
| Sentry event environment, release, and DSN | `environment`, `release`, `dsn` | `NEXT_PUBLIC_SENTRY_DSN` across all `apps/web` runtimes plus `VERCEL_ENV` / `NODE_ENV` and `VERCEL_GIT_COMMIT_SHA`; `SENTRY_DSN` plus `RAILWAY_ENVIRONMENT` / `NODE_ENV` and `RAILWAY_GIT_COMMIT_SHA` in `apps/api` |

**Key invariants**:
- Zero PostHog network calls or PostHog cookies exist before explicit `accepted` consent.
- Revoking consent immediately disables PostHog capture (`posthog.opt_out_capturing()` and `posthog.reset()`), persists `analytics_consent = false` if signed in, and stops subsequent worker events.
- Neither PostHog nor Sentry ever receives raw emails, `Authorization` headers, `Cookie` headers, Supabase tokens, Letterboxd CSV bodies, or raw user vibe search prompt strings.
- Analytics and Sentry failures never throw unhandled errors into user flows or fail BullMQ jobs; missing env keys degrade cleanly to no ops in local dev and CI.
- `apps/api/src/openapi.ts` never imports or initializes Sentry or PostHog so OpenAPI generation and CI drift checks stay hermetic.
- All three legal routes (`/privacy`, `/terms`, `/cookies`) remain reachable even when a signed in user is in the 30 day soft delete recovery state (`RECOVERY_EXEMPT_PREFIXES`).

**Security model**:
- **Compliance scope**: EU GDPR and ePrivacy Directive (strict opt in before non essential analytics cookies, equal prominence Accept and Decline controls, easy withdrawal of consent, accurate EU residency and US subprocessor transfer disclosures, and audit logging of account consent mutations).
- **Authorization**: Only the authenticated owner may read or update their own `analyticsConsent` via `GET /v1/me` and `PATCH /v1/me` (guarded by `SupabaseJwtGuard`, `UserThrottlerGuard`, and `ActiveUserGuard`). Soft deleted users cannot mutate consent until restored.
- **Audit logging**: `AccountService.updateProfile()` writes a structured `AuditLoggerService.log()` entry (`event: "account.analytics_consent_updated"`, `userId`, `ip`, `userAgent`, plus `analyticsConsent` metadata) whenever `analyticsConsent` is explicitly provided in `PATCH /v1/me` (extending `SecurityAuditEvent` in `apps/api/src/common/audit/audit-logger.service.ts`).
- **Public surfaces**: `/privacy`, `/terms`, and `/cookies` are public read only SSR routes with zero user data.

**Configuration required**:
- `apps/web`:
  - `NEXT_PUBLIC_POSTHOG_KEY`: PostHog EU project API key (optional; unset disables web analytics)
  - `NEXT_PUBLIC_POSTHOG_HOST`: PostHog EU ingest host (optional; defaults to `https://eu.i.posthog.com`)
  - `NEXT_PUBLIC_SENTRY_DSN`: Sentry DSN for `apps/web` (optional; unset disables web Sentry)
  - `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT`: build time only on Vercel/CI for uploading source maps (optional; unset skips upload cleanly)
  - `NEXT_PUBLIC_LEGAL_OPERATOR_NAME`, `NEXT_PUBLIC_LEGAL_CONTACT_EMAIL`, `NEXT_PUBLIC_LEGAL_JURISDICTION`, `NEXT_PUBLIC_LEGAL_EFFECTIVE_DATE`: optional launch overrides for legal page metadata
- `apps/api` (both `api` and `worker` services on Railway):
  - `SENTRY_DSN`: Sentry DSN for `apps/api` and worker (optional; unset disables backend Sentry)
  - `POSTHOG_API_KEY`: PostHog EU project API key for server side worker events (optional; unset disables worker analytics)
  - `POSTHOG_HOST`: PostHog EU ingest host (optional; defaults to `https://eu.i.posthog.com`)
- Prerequisite before production launch: create the Sentry projects (Next.js and NestJS) and the PostHog EU project, then add the keys to Vercel and Railway env settings. Declare any new build time env vars in `turbo.json` `passThroughEnv` / `env` as needed.

**Critical test scenarios**:
- Happy path (consent and web analytics): first visit shows the cookie banner with zero PostHog requests; clicking **Accept analytics** stores `accepted`, initializes PostHog EU, identifies signed in user by UUID only, and captures `movie_library_updated` without email or prompt text; verifies **AC-2**, **AC-3**.
- Consent reconciliation and withdrawal: signing in after accepting on the banner syncs `analyticsConsent: true` to `PATCH /v1/me` when `analyticsConsentUpdatedAt` is `null`, writes an audit log, and toggling off on `/account` or via footer **Cookie preferences** calls `opt_out_capturing()` and sets `analytics_consent = false`; verifies **AC-1**, **AC-2**, **AC-8**.
- Server side worker consent gate and failure safety: `LetterboxdImportProcessor` and `RecommendationRefreshProcessor` emit events with aggregate counts when `analytics_consent = true`, emit zero events when `analytics_consent = false`, and still mark the job completed if PostHog throws a network error; verifies **AC-4**.
- Sentry filtering and PII scrubbing: `GlobalHttpExceptionFilter` ignores `400`/`401`/`404`/`429` errors and reports `500` errors to Sentry with `Authorization`, `Cookie`, emails, and vibe prompts scrubbed; terminal BullMQ failure reports `jobName` and `userId` without raw payload; `apps/web` `error.tsx` captures render crash and renders Retry/Home UI; verifies **AC-5**, **AC-6**.
- Legal pages, attribution, and SEO: `/privacy`, `/terms`, and `/cookies` return HTTP 200 with Warm Cinema Editorial styling, configured operator details, and canonical metadata; `sitemap.xml` includes all three; `AppShell` footer renders TMDB and JustWatch attribution plus **Cookie preferences** on desktop and mobile; `/sign-up` displays the passive Terms and Privacy notice; verifies **AC-7**, **AC-8**.
- Auth and permission: unauthenticated `PATCH /v1/me` returns `401`, invalid non boolean `analyticsConsent` returns `400`, and soft deleted account attempting `PATCH /v1/me` returns `403`; verifies **AC-1**.

## Build plan

Ordered in four Tracer Bullet vertical slices (each slice works end to end across its layers before moving to the next):

1. Add `analytics_consent` and `analytics_consent_updated_at` to `packages/db/src/schema/users.ts`, generate and apply the Drizzle migration (verifying `check:rls`), extend `GET /v1/me` and `PATCH /v1/me` in `apps/api/src/account/` with DTO validation and audit logging, and regenerate `packages/api-client`, satisfies **AC-1**
2. Create `apps/web/src/lib/legal.ts` and the public SSR pages `/privacy`, `/terms`, and `/cookies`, update `robots.txt`, `sitemap.xml`, and `AppShell` (`RECOVERY_EXEMPT_PREFIXES` plus desktop and mobile attribution footer), and add the passive legal notice to `/sign-up`, satisfies **AC-7**, **AC-8**
3. Build `CookieConsentProvider`, the accessible cookie banner and **Cookie preferences** dialog, the `/account` Privacy and analytics toggle, `apps/web/src/lib/analytics.ts` (`posthog-js` EU strict opt in) wired to the 7 web funnel events, and `apps/api/src/common/analytics/` (`posthog-node`) wired into `LetterboxdImportProcessor` and `RecommendationRefreshProcessor` gated on `analytics_consent`, satisfies **AC-2**, **AC-3**, **AC-4**, **AC-8**
4. Wire `@sentry/nextjs` (`instrumentation.ts`, `instrumentation-client.ts`, server/edge configs, `beforeSend`, `error.tsx`, `global-error.tsx`, optional `withSentryConfig` source maps) in `apps/web` and `@sentry/nestjs` (bootstrap in `main.ts` and `worker.ts`, shared `beforeSend`, 5xx filter in `GlobalHttpExceptionFilter`, terminal BullMQ failure reporting, hermetic `openapi.ts`) in `apps/api`, plus `.env.example` and `turbo.json` env declarations, satisfies **AC-5**, **AC-6**

## Consequences

**Positive**:
- Real funnel visibility across onboarding, imports, feed refreshes, watchlist saves, vibe search, and sharing while keeping EU GDPR compliance clean from day one.
- Account level consent persistence ensures background workers honor user preferences and signed in users do not see repeated banners across devices.
- Production crashes across Next.js, NestJS HTTP, and BullMQ workers surface automatically in Sentry with readable source mapped stack traces and scrubbed PII.
- Public legal pages, TMDB/JustWatch attributions, and sign up notices satisfy launch and TMDB API requirements without hardcoding mutable operator contact details.

**Negative / tradeoffs**:
- Strict opt in consent and direct ingest mean visitors who decline cookies or use ad blockers will not appear in PostHog funnels, so reported metrics represent opted in usage rather than 100 percent of traffic.
- Adding `posthog-js`, `posthog-node`, `@sentry/nextjs`, and `@sentry/nestjs` increases bundle and dependency footprint slightly and adds a small Postgres migration on `public.users`.
- Static legal copy gives a solid launch baseline for a consumer movie app, but still requires a quick human review of the final operator name, contact email, and jurisdiction before public announcement.

**Neutral**:
- Local development and CI run with zero external telemetry accounts required because missing PostHog and Sentry keys degrade cleanly to no ops.

## Follow-up

- [ ] Consider installing `PostHog/skills` later if you expand into PostHog feature flags or experiments; `posthog-js` also ships a bundled skill inside `node_modules/posthog-js/skills/` once installed.
- [ ] Connect the optional Sentry MCP server (or the Antigravity Marketplace Sentry plugin) and optionally PostHog MCP (`https://mcp.posthog.com/mcp`) once production projects are created.
- [ ] Before public launch, set `NEXT_PUBLIC_LEGAL_OPERATOR_NAME`, `NEXT_PUBLIC_LEGAL_CONTACT_EMAIL`, `NEXT_PUBLIC_LEGAL_JURISDICTION`, and `NEXT_PUBLIC_LEGAL_EFFECTIVE_DATE` in Vercel production env vars alongside the Sentry and PostHog EU keys.
