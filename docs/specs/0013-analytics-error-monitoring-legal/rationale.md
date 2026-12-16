# 0013. Rationale: Product analytics, error monitoring, and legal pages

## Context

Reel is ready for its final launch readiness slice (Feature 14). Every core user journey already works: authentication and 30 day account deletion, swipe onboarding, Letterboxd CSV import, personalized AI feed, watchlist actions, movie detail pages, natural language vibe search, shareable links, and public SEO pages.

Before opening Reel to real users in the EU, three launch blockers remain. First, there is no product analytics to measure whether new users finish onboarding, save films, or run vibe searches. Second, runtime errors in Next.js, NestJS HTTP handlers, or BullMQ background workers are only visible by manually inspecting logs. Third, the app lacks a Privacy Policy, Terms of Use, Cookie Notice, cookie consent controls, and the required TMDB and JustWatch attributions.

Spec `0001` already selected PostHog EU for product analytics and Sentry for error monitoring, and pinned core infrastructure to the EU (Supabase Frankfurt, Vercel `fra1`, Railway EU West, Resend EU) while noting that Google Gemini API and TMDB API process requests in the US. The main design tension is balancing accurate funnel measurement (including asynchronous BullMQ imports and feed refreshes) with strict EU GDPR and ePrivacy compliance, zero PII leakage, and minimal operational overhead for a solo builder.

## Options considered

### Option 1: Web client analytics only, notice banner, and errors only Sentry

Run `posthog-js` in the browser with a notice only banner (or cookieless mode), skip `posthog-node` in `apps/api`, configure Sentry for uncaught errors without performance traces, and publish two static legal pages (`/privacy` and `/terms`).

**Pros**:
- Zero database migration and zero analytics dependencies in `apps/api`.
- Smallest initial build footprint and lowest Sentry quota usage.

**Cons**:
- Misses asynchronous background completions (Letterboxd CSV imports and feed refreshes that finish after a user navigates away).
- A notice only banner does not meet EU ePrivacy strict opt in expectations for analytics cookies.
- Dropping performance tracing hides slow SSR routes and API bottlenecks during launch.

### Option 2: Strict opt in PostHog EU (web plus consent gated workers), Sentry 10 percent tracing across web and API, and env configured SSR legal pages

Add `analytics_consent` and `analytics_consent_updated_at` to `public.users` (synced via `PATCH /v1/me`), block all PostHog requests until explicit acceptance via an equal prominence cookie banner, emit explicit non PII funnel events from web and BullMQ workers, wire `@sentry/nextjs` and `@sentry/nestjs` with 10 percent performance tracing and `beforeSend` PII scrubbing, and serve `/privacy`, `/terms`, and `/cookies` from `apps/web` with env driven operator details and a global attribution footer.

**Pros**:
- Clean EU GDPR and ePrivacy posture: zero analytics requests before consent, equal Accept and Decline controls, audit logged consent changes, and cross device consistency.
- Accurate end to end funnel metrics across both browser interactions and background BullMQ jobs without leaking emails, prompts, or CSV data.
- Catches production crashes and latency regressions across all three runtimes (web, API, worker) within Sentry's free tier, with zero impact on local dev or CI when keys are absent.

**Cons**:
- Adds a small Drizzle migration on `public.users` and `posthog-node` in `apps/api`.
- Opted out visitors and ad blocker users are excluded from PostHog funnels, so counts reflect opted in users rather than total traffic.

### Option 3: Proxy all telemetry through Next.js rewrites and add required sign up legal checkboxes

Route PostHog through `/ingest` and Sentry through `/monitoring` in Next.js to bypass ad blockers, enable Sentry session replay on error, and add a required terms acceptance checkbox with a database timestamp on `/sign-up`.

**Pros**:
- Captures a higher percentage of events from users running ad blockers and gives visual replay on client crashes.
- Stores an explicit per user Terms acceptance timestamp in Postgres.

**Cons**:
- Proxying analytics and error traffic consumes Vercel serverless bandwidth and function invocations and creates friction with privacy conscious EU users.
- Session replay risks recording sensitive screen content and adds extra consent complexity.
- A mandatory sign up checkbox adds friction to OAuth and email onboarding beyond what a free consumer movie recommendation app requires.

## Rationale

Option 2 directly resolves the tension between EU privacy compliance and accurate product visibility. Storing `analytics_consent` on `public.users` is a tiny, low risk migration (two columns on an existing table with RLS already enabled) that solves two real problems at once: it lets `LetterboxdImportProcessor` and `RecommendationRefreshProcessor` respect user opt outs before calling `posthog-node`, and it keeps consent synced across desktop and mobile devices for signed in users.

Direct ingest to PostHog EU and Sentry avoids burning Vercel serverless quota on telemetry proxies and stays honest with visitors who run ad blockers. Sampling Sentry performance traces at 10 percent while turning session replay off catches real regressions across Next.js, NestJS, and BullMQ inside the free tier without introducing replay privacy risks. Finally, serving `/privacy`, `/terms`, and `/cookies` as SSR routes backed by optional `NEXT_PUBLIC_LEGAL_*` env vars keeps legal pages fast, indexable, and easy to finalize at launch without a database CMS or another code deploy.
