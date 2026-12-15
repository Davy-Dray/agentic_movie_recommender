# Rationale: 0012. Public SEO movie and curated vibe pages

## Context

Reel currently has a working authenticated recommendation loop, movie detail pages at `/movies/[slug]`, natural language vibe search at `/vibe`, and private share links at `/s/[slug]`. However, a movie fan discovering Reel through Google or social links faces three gaps: the root landing page (`/`) renders its preview content only on the client, `/movies/[slug]` lacks canonical URLs, Open Graph cards, and Schema.org structured data, and there are no public curated vibe collection pages, `robots.txt`, or `sitemap.xml`.

The database schema from Spec 0002 already includes `curated_vibes` and `curated_vibe_movies` with RLS enabled and published slug indexes, and `apps/web` runs Next.js 15 App Router on Vercel (`fra1`) next to the NestJS API on Railway. The goal is to ship fast, search indexable public discovery pages without introducing new infrastructure, new database migrations, or an editorial CMS before the product has real organic traffic.

## Options considered

### Option 1: Server rendered public SEO routes backed by public NestJS curated vibe and sitemap endpoints plus a versioned CLI seed script

Expose read only public endpoints (`GET /v1/vibes/curated`, `GET /v1/vibes/curated/:slug`, and `GET /v1/movies/sitemap`) in the existing `VibesController` and `MoviesController`, seed 8 curated collections into `curated_vibes` and `curated_vibe_movies` via an idempotent CLI script (`seed:vibes`) matching `seed:catalog`, and render `/`, `/vibes`, `/vibes/[slug]`, `/movies/[slug]`, `robots.ts`, and `sitemap.ts` through Next.js 15 App Router with ISR caching, Schema.org JSON LD, and hybrid dynamic Satori plus TMDB Open Graph images.

**Pros**:
- Zero database migrations and zero new npm packages or external services to operate.
- Reuses `CatalogService` during seeding so every curated film is guaranteed to exist in `movies` with full metadata and regional watch providers.
- Search crawlers receive real server rendered HTML, canonical tags, JSON LD, and social cards on every public route, while signed in users keep the existing personalized feed on `/`.

**Cons**:
- Updating curated collections requires a code change to `curated-vibes.manifest.ts` and running `seed:vibes` rather than editing in a web admin panel.
- 1 hour ISR caching introduces up to 60 minutes of delay before newly seeded collections appear on public pages.

### Option 2: Static Markdown or JSON curated collections baked directly into `apps/web`

Store curated vibe collections as static files inside `apps/web` and fetch movie details individually from `GET /v1/movies/:slug` during Next.js build or revalidation, skipping `curated_vibes` and `curated_vibe_movies` in Postgres.

**Pros**:
- Zero new NestJS endpoints for curated vibes.
- Instant edits in `apps/web` deploys without running a database seed script.

**Cons**:
- Leaves the existing `curated_vibes` and `curated_vibe_movies` tables unused and splits editorial data away from the relational catalog.
- Triggers 8 to 10 separate HTTP calls per curated vibe page to hydrate movies, increasing latency and failure surface compared to one batched API response.

### Option 3: Full admin CRUD API and web CMS for curated vibes plus dedicated `/v1/seo/*` module

Build role based admin endpoints (`POST`, `PATCH`, `DELETE /v1/admin/curated-vibes`) and an admin UI alongside public SEO routes so non engineers can publish and edit collections from the browser.

**Pros**:
- Editorial updates happen live in the browser without running a CLI command or redeploying.

**Cons**:
- Requires designing and securing an admin role and authorization flow that does not exist yet in Spec 0004.
- Adds significant scope and maintenance overhead before organic search traffic validates which curated collections perform best.

## Rationale

Option 1 fits Reel's current stage and existing architecture best. Spec 0002 already provisioned `curated_vibes` and `curated_vibe_movies` with the exact columns and indexes needed, and Spec 0005 established the standalone `seed:catalog` CLI pattern for idempotent catalog seeding. Reusing that pattern for `seed:vibes` keeps operational overhead near zero while guaranteeing referential integrity between curated collections and cached TMDB movies.

Keeping `/` as a single URL that server renders the signed out editorial landing content (starter preview plus featured curated vibes) and hands off seamlessly to `HomeFeed` for signed in users avoids splitting the root URL with middleware redirects while giving search engines rich HTML immediately. Pairing Next.js Satori `opengraph-image.tsx` cards for editorial routes (`/`, `/vibes`, `/vibes/[slug]`) with TMDB `w1280` backdrops (falling back to `w780` posters and a branded fallback card) for `/movies/[slug]` maximizes visual quality while avoiding unnecessary image generation on thousands of movie pages. Finally, excluding `/s/` in `robots.txt` and emitting explicit `noindex, nofollow` on `/s/[slug]` ensures personal shared watchlists remain accessible by link without leaking into search results.
