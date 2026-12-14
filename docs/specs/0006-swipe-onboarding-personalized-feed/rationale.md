# Rationale: 0006. Build swipe onboarding and personalized AI recommendation feed

## Context

Feature 7 is the first full end to end product loop in Reel: turning a new signed in user's movie tastes into a ranked, explained recommendation feed. Foundations 1 through 6 already provide the Warm Cinema Editorial design system (`MovieCard`, `PosterImage`, `EmptyState`, `ErrorState`), Supabase `ES256` authentication, the full Postgres schema (`users`, `user_taste_signals`, `user_recommendations`, `background_jobs`, `movies`), and a seeded 450 film TMDB catalog with `CatalogService.getStarterDeck()` and `CatalogService.resolveMovieByTitleAndYear()`.

Key forces shaping this design:
- **Latency and external reliability:** Calling Gemini for 25 structured recommendations and resolving them against TMDB takes several seconds and can occasionally time out or rate limit. HTTP requests on Railway and Vercel should stay fast and never block on LLM plus TMDB fan out.
- **Hallucination guardrail:** LLMs can invent movie titles or misstate release years. Every pick must resolve against TMDB before reaching the user, and unresolved candidates must be dropped rather than shown.
- **Cost predictability:** AI calls cost money per refresh; free users need a clear daily cap (5 refreshes per UTC day) and deduplication against double clicks or rapid retries.
- **Accessibility and mobile feel:** Swipe onboarding is the first interactive moment after sign up; it needs playful touch drag on mobile while remaining 100 percent operable by click, keyboard, and screen reader without heavy animation dependencies.
- **SDK currency:** The installed `gemini-api-dev` skill specifies that `gemini-2.5-*` models are legacy and deprecated, and `@google/genai` `interactions.create` with `gemini-3.8-flash` is the current balanced Flash path.

## Options considered

### Option 1: Synchronous HTTP Gemini call on `/` with client side retry

Call Gemini and resolve TMDB titles directly inside `POST /v1/onboarding/complete` and `POST /v1/recommendations/refresh`, holding the HTTP request open until `user_recommendations` is written.

**Pros**:
- No BullMQ queue, worker processor, or `GET /v1/jobs/:jobId` polling endpoint needed.

**Cons**:
- Requests routinely take 6 to 15 seconds, risking proxy timeouts, duplicate clicks, and poor perceived speed with no stage feedback.
- Violates Spec 0001's rule that slow LLM batches run in `WorkerModule` and persist user facing job status in Postgres.

### Option 2: Background BullMQ Gemini recommendation pipeline (`gemini-3.8-flash` via `@google/genai` Interactions API) with Postgres job status, 2 second TanStack Query polling, and native Pointer Events swipe UI

Persist every swipe immediately in `user_taste_signals`, unlock feed generation at 5 non skip swipes, run Gemini structured JSON generation plus TMDB resolution in `WorkerModule` on the `recommendation-refresh` queue while updating `background_jobs` stages, poll `GET /v1/jobs/:jobId` every 2 seconds in `apps/web`, enforce the 5 per UTC day quota in Postgres (excluding failed jobs), and implement the `/onboarding` card with native Pointer Events plus accessible buttons and keyboard shortcuts.

**Pros**:
- Matches Spec 0001 and Spec 0002 cleanly with zero database migrations and zero extra frontend packages.
- Live stage feedback (`profiling` → `generating` → `resolving` → `saving`) makes the 5 to 15 second AI build feel responsive and transparent.
- Atomic transactional replacement of `user_recommendations` guarantees a failed refresh never wipes a user's existing feed.
- Postgres backed quotas and job status survive Redis restarts cleanly.

**Cons**:
- Requires `WorkerModule` running alongside `ApiModule` in local dev and Railway.
- 2 second polling adds minor request overhead compared to SSE, though refreshes are brief and infrequent.

### Option 3: SSE streaming job progress with Framer Motion swipe deck

Use Server Sent Events (`/v1/jobs/:jobId/stream`) for real time stage updates and install `motion` (Framer Motion) for physics driven swipe animations.

**Pros**:
- Instant stage transitions without polling and richer spring animations on mobile.

**Cons**:
- Long lived SSE streams add proxy buffering and reconnect edge cases across Vercel and Railway for a short 10 second job.
- Adds a ~30KB client animation dependency when native Pointer Events and CSS transforms already meet the interaction and `prefers-reduced-motion` requirements.

## Rationale

Option 2 delivers the complete Slice 1 Tracer Bullet loop while reusing every piece of infrastructure already built in Features 1 through 6. Running Gemini generation and TMDB resolution in `WorkerModule` keeps HTTP handlers fast, avoids proxy timeouts, and makes the existing `background_jobs` table (`progress.stage` and `result_summary`) do real work right away.

Requesting 25 candidates from `gemini-3.8-flash` (substituting for legacy `gemini-2.5-flash` per `gemini-api-dev`, while staying configurable via `GEMINI_MODEL`) gives enough headroom to drop already seen films, duplicates, and unresolvable titles while reliably landing 15 to 20 verified picks. Refusing to pad shortfalls with generic popular movies and preserving prior `user_recommendations` on failure keeps feed quality high and honest. Finally, building the swipe deck with native Pointer Events, visible WCAG AA buttons, and keyboard shortcuts keeps `apps/web` fast and accessible on every device.
