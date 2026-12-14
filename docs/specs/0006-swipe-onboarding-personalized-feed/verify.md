# Verification plan: 0006. Build swipe onboarding and personalized AI recommendation feed

Run these live checks against local Postgres (`:54322`), local Redis (`:6379`), local Supabase (`:54321`), `apps/api` (`:3001`), `apps/api` worker (`dev:worker` with valid `GEMINI_API_KEY` and `TMDB_API_TOKEN`), and `apps/web` (`:3000`):

1. **Signed out `/` editorial preview (`AC-1`, `AC-8`)**:
   - Visit `http://localhost:3000/` signed out: confirm editorial welcome hero, 8 starter deck movie posters from `GET /v1/onboarding/preview`, and "Sign in to personalize" CTA (`/sign-in`) render cleanly in both dark and light mode with no flash of wrong state.

2. **Onboarding redirect, swiping, Undo, skip reset, and reload resume (`AC-1`, `AC-2`, `AC-3`, `AC-7`)**:
   - Sign in as a new user (`onboarding_completed_at IS NULL`) and visit `/`: confirm redirect to `/onboarding`.
   - Swipe 4 films (mix of Like via button/drag, Dislike via `ArrowLeft`, Skip via `ArrowDown`): confirm "Build my feed" stays disabled and calling `POST /v1/onboarding/complete` returns `400 ONBOARDING_MIN_SWIPES_NOT_MET`.
   - Click Undo (`Backspace` or Undo button): confirm `DELETE /v1/onboarding/swipes/:movieId` removes the signal and restores the card.
   - Verify `POST /v1/onboarding/swipes/reset-skips` clears only `skip` signals.
   - Reload `/onboarding`: confirm progress and remaining unswiped deck resume from Postgres.

3. **Feed generation, cache handoff, live polling, and TMDB grounding (`AC-3`, `AC-4`, `AC-6`, `AC-8`)**:
   - Reach 5+ non skip swipes and click "Build my feed": confirm `POST /v1/onboarding/complete` returns `202` with `jobId` and navigates to `/` without redirecting back to `/onboarding`.
   - Confirm `/` polls `GET /v1/jobs/:jobId` and displays live stage progress until `completed`, then renders 15 to 20 ranked `MovieCard` picks with 2 line AI reasons (no dead watchlist/dismiss footer buttons or `/movies/:slug` links).
   - Confirm in Postgres that every `user_recommendations.movie_id` exists in `movies`, `model` is populated, none overlap `user_taste_signals`, and `background_jobs.result_summary` records `type: "recommendation_refresh"`, `generatedCount`, `resolvedCount`, and `droppedCount`.

4. **Concurrency deduplication, quota, failure preservation, and job ownership (`AC-5`, `AC-6`)**:
   - Trigger two concurrent `POST /v1/recommendations/refresh` calls: both return `202` with the exact same `jobId` (serialized via `FOR UPDATE`).
   - Verify a second user calling `GET /v1/jobs/:jobId` receives `404 JOB_NOT_FOUND`, and an invalid UUID receives `400`.
   - Verify 5 non failed refreshes on the same UTC day succeed and the 6th returns `429 REFRESH_QUOTA_EXCEEDED`, while a failed job (e.g. simulated Gemini failure) does not wipe existing `user_recommendations` or consume quota.

5. **Offline OpenAPI contract (`AC-9`)**:
   - Run `pnpm openapi:generate` without live DB, Redis, TMDB, or `GEMINI_API_KEY`, and confirm `packages/api-client` builds cleanly with zero drift.
