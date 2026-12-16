# Verify: Product analytics, error monitoring, and legal pages · spec 0013 · updated 2026-12-16
_Steps derived from spec 0013 acceptance criteria and Value sourcing table. `/check verify` runs these; `/test` locks the durable ones._

## UI / manual
- [ ] Open `/` in a fresh browser profile → cookie consent banner appears with equal **Accept analytics** and **Decline** buttons, and zero PostHog network requests fire before acceptance → AC-2
- [ ] Click **Accept analytics** → banner hides, `localStorage["reel_cookie_consent_v1"]` stores `"accepted"`, and navigating between routes sends `$pageview` with pathname only (no query string tokens) → AC-2, AC-3
- [ ] Sign in to an account whose `analyticsConsentUpdatedAt` is `null` after accepting on the banner → `PATCH /v1/me` syncs `analyticsConsent: true`, and `posthog.identify(user.id)` uses only the opaque UUID (never email) → AC-1, AC-2, AC-3
- [ ] Open `/account` and toggle **Privacy and analytics** off (or open **Cookie preferences** from the footer and click **Decline**) → PostHog stops capturing immediately without a reload and `public.users.analytics_consent` updates to `false` → AC-1, AC-2, AC-8
- [ ] Sign out → `posthog.reset()` runs while `reel_cookie_consent_v1` stays persisted so the banner does not re appear on the same browser → AC-2
- [ ] Trigger `movie_library_updated` on `/`, `/movies/[slug]`, `/vibe`, and `/watchlist`, submit a vibe search from a starter chip and manually, create a share link, and click a curated vibe CTA → events emit with bounded non PII properties (no email, raw prompt text, or CSV contents), and Undo toast reversals do not emit a duplicate library event → AC-3
- [ ] Visit `/privacy`, `/terms`, and `/cookies` while signed out and while signed in (including soft deleted recovery state) → all three return HTTP 200 with Warm Cinema Editorial styling, env configured operator details (`NEXT_PUBLIC_LEGAL_*` defaults), EU hosting and US transfer disclosures, and inline Cookie preferences trigger on `/cookies` → AC-7
- [ ] Inspect desktop and mobile viewports across `/` and `/sign-up` → compact footer renders above the mobile bottom tab bar with `/privacy`, `/terms`, `/cookies`, **Cookie preferences**, TMDB required disclaimer, and JustWatch attribution; `/sign-up` shows the passive Terms and Privacy notice → AC-8

## Commands
- [ ] `pnpm --filter @movie-app/db migrate && pnpm --filter @movie-app/db check:rls` → migration `0002_add_user_analytics_consent.sql` applied cleanly and all 15 public tables pass RLS verification → AC-1
- [ ] `PATCH /v1/me` with `{ "analyticsConsent": null }` (authenticated) → returns `400`; unauthenticated `PATCH /v1/me` returns `401`; soft deleted user `PATCH /v1/me` returns `403` → AC-1
- [ ] Run `LetterboxdImportProcessor` and `RecommendationRefreshProcessor` for an opted in user (`analytics_consent = true`) and an opted out user (`analytics_consent = false`) → events emit only for opted in user with aggregate counts and `trigger` source, and jobs still succeed if PostHog fails → AC-4
- [ ] Verify Sentry scrubbers (`scrubWebSentryErrorEvent`, `scrubWebSentrySpan`, `scrubApiSentryErrorEvent`, `scrubApiSentrySpan`) and `GlobalHttpExceptionFilter` → 4xx errors ignored, unexpected 5xx errors reported, auth headers/cookies/emails/query params/prompts/CSV bodies stripped, and terminal BullMQ failures reported without raw payload text → AC-5, AC-6
- [ ] `pnpm check && pnpm typecheck && pnpm openapi:check && pnpm build` → zero lint/format errors, zero type errors, zero OpenAPI drift (hermetic `openapi.ts`), and clean production builds without `SENTRY_AUTH_TOKEN` → AC-1, AC-5, AC-6, AC-7

## Acceptance-criteria coverage
- AC-1 covered by schema migration, `/v1/me` validation, and consent sync steps · AC-2 covered by banner, reconciliation, `/account` toggle, and sign out steps · AC-3 covered by web PostHog event and pathname pageview steps · AC-4 covered by BullMQ worker consent gate and failure safety step · AC-5 covered by web Sentry scrubbers, error boundaries, and build step · AC-6 covered by API/worker Sentry filter, scrubbers, and hermetic OpenAPI step · AC-7 covered by `/privacy`, `/terms`, `/cookies`, and SEO checks · AC-8 covered by global footer attribution, `/sign-up` notice, and `/account` toggle checks
