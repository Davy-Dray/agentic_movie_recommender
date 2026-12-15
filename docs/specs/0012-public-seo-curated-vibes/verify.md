# Verify: Public SEO movie and curated vibe pages · spec 0012 · updated 2026-12-15
_Steps derived from spec 0012 acceptance criteria and Value sourcing table. `/check verify` runs these; `/test` locks the durable ones._

## UI / manual
- [ ] Visit `/` while signed out (or inspect raw SSR HTML with `curl -s http://localhost:3000/`) → expect full editorial hero, up to 4 featured curated vibe cards, "Browse all curated vibes" link to `/vibes`, starter deck posters linking to `/movies/[slug]`, `<link rel="canonical">`, Open Graph + Twitter tags, and `<script type="application/ld+json">` `WebSite` schema (with no `SearchAction`) → AC-4, AC-8
- [ ] Visit `/vibes` → expect all 8 published curated vibe collections with 4 poster collages, film counts, links to `/vibes/[slug]`, canonical URL, Open Graph + Twitter metadata, `/vibes/opengraph-image` returning PNG, and `CollectionPage` + `ItemList` JSON LD → AC-7
- [ ] Visit `/vibes/rainy-night-neo-noir-tokyo` while signed out → expect editorial header, film count badge, read only `MovieCard` grid linking to `/movies/[slug]` with curated reasons, "Create free account" CTA linking to `/sign-up?next=%2Fvibes%2Frainy-night-neo-noir-tokyo`, `/vibes/rainy-night-neo-noir-tokyo/opengraph-image` returning PNG, and `CollectionPage` + `ItemList` JSON LD → AC-7
- [ ] Visit `/vibes/rainy-night-neo-noir-tokyo` while signed in and click "Try this vibe in Vibe search" → expect navigation to `/vibe?prompt=...` with the prompt input prefilled and zero automatic `POST /v1/vibes/search` request fired → AC-7
- [ ] Visit `/vibes/does-not-exist` → expect HTTP 404 rendered by `not-found.tsx` with links back to `/vibes` and `/` → AC-7
- [ ] Visit `/movies/[slug]` (for a cached movie) → expect `<link rel="canonical" href=".../movies/{slug}">`, `og:type="video.movie"`, TMDB `w1280` backdrop (or `w780` poster) mirrored in `twitter:image`, valid `Movie` JSON LD with `bestRating: 10`, `worstRating: 1`, `PT{runtime}M` duration, and "Explore curated movie vibes" link in footer → AC-6
- [ ] Visit `/s/[slug]` (for an active or missing share slug) → expect `<meta name="robots" content="noindex, nofollow">` in HTML head on both valid and error/missing paths → AC-5
- [ ] Visit `/` while signed in as an onboarded user → expect seamless transition to the personalized recommendation feed → AC-8

## Commands
- [ ] `pnpm --filter @movie-app/api seed:vibes && pnpm --filter @movie-app/api seed:vibes` → succeeds idempotently twice, seeding 8 published collections (8 to 10 films each) with sequential ranks `1..N` and zero duplicate rows → AC-3
- [ ] `curl -s http://localhost:3001/v1/vibes/curated` → returns HTTP 200 with 8 published collections, `movieCount`, up to 4 `previewPosters`, and `imageBaseUrl` (never returns `is_published = false` rows) → AC-1
- [ ] `curl -s -o /dev/null -w "%{http_code}" http://localhost:3001/v1/vibes/curated/BAD_SLUG!` → returns HTTP 400; `curl -s http://localhost:3001/v1/vibes/curated/missing-slug` → returns HTTP 404 `CURATED_VIBE_NOT_FOUND` → AC-1
- [ ] `curl -s http://localhost:3001/v1/movies/sitemap` → returns HTTP 200 with `{ items: [{ slug, updatedAt }] }` ordered by popularity descending (nulls last) and capped at 5000 → AC-2
- [ ] `curl -s http://localhost:3000/robots.txt` → returns `Allow: /`, `Allow: /vibes`, `Disallow: /vibe`, `Disallow: /s/`, private route disallows, and `Sitemap: .../sitemap.xml` → AC-4, AC-5
- [ ] `curl -s http://localhost:3000/sitemap.xml` → returns valid XML containing `/`, `/vibes`, all published `/vibes/[slug]`, and `/movies/[slug]` entries with `<lastmod>` (and degrades cleanly to `/` + `/vibes` if the API is unreachable) → AC-5
- [ ] `pnpm openapi:generate && git diff --exit-code apps/api/openapi.json packages/api-client/src/schema.d.ts` → exits 0 with zero OpenAPI drift → AC-8
- [ ] `pnpm check && pnpm typecheck && pnpm build` → all pass with zero errors → AC-1..AC-8

## Acceptance-criteria coverage
- AC-1 covered by curated vibes API curl checks · AC-2 covered by movie sitemap API curl check · AC-3 covered by double `seed:vibes` idempotency run · AC-4 covered by `/`, `robots.txt`, and JSON LD escaping checks · AC-5 covered by `robots.txt`, `sitemap.xml`, and `/s/[slug]` `noindex` checks · AC-6 covered by `/movies/[slug]` metadata, OG image, and `Movie` JSON LD check · AC-7 covered by `/vibes`, `/vibes/[slug]`, `not-found`, OG images, and `/vibe?prompt=` prefill checks · AC-8 covered by `/` SSR HTML, `WebSite` JSON LD, signed in feed transition, and OpenAPI drift checks
