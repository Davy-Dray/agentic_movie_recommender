# 0011. Verification checklist

- [x] **AC-1**: `POST /v1/shares` sanitizes `title`, validates `targetType` vs `vibeSearchId` (`400`), checks ownership of `vibeSearchId` (`404 VIBE_SEARCH_NOT_FOUND`), reuses active links idempotently, enforces the 50 active link cap (`429 SHARE_LIMIT_EXCEEDED`), and inserts 10 char URL safe slugs via `ON CONFLICT DO NOTHING` retry.
- [x] **AC-2**: `GET /v1/shares` returns the caller's active (`revoked_at IS NULL`) share links ordered by `created_at DESC` with resolved `title` (`LEFT JOIN vibe_searches`).
- [x] **AC-3**: `DELETE /v1/shares/:id` validates UUID (`400`), enforces ownership (`404 SHARE_LINK_NOT_FOUND`), and revokes idempotently (`200 { id, revoked: true }`).
- [x] **AC-4**: `GET /v1/shares/public/:slug` works unauthenticated (`@Public()`), hides `ownerUserId`/`email`, returns `SharedMovieItemDto[]` (`movie`, `reason`, `rank`), and returns `404 SHARE_LINK_NOT_FOUND` for missing, revoked, or soft deleted links.
- [x] **AC-5**: `/s/[slug]` and `/s/[slug]/opengraph-image` compile cleanly in `pnpm --filter @movie-app/web build` (`biome.json` + `app-shell.tsx` `"/s"` exemption), serve with `no-store` for instant revocation, return `200` with `og:title` and `twitter:card` tags (and `404` on invalid/revoked/missing slugs), and render read only `MovieCard`s linking to `/movies/${slug}`.
- [x] **AC-6**: `ShareLinkDialog` mounts on `/watchlist` and `/vibe`, and `/account` lists active share links with Copy and Revoke controls.
- [x] **AC-7**: `pnpm openapi:generate` succeeds offline with zero drift and exposes `/v1/shares`, `/v1/shares/{id}`, and `/v1/shares/public/{slug}` in `packages/api-client/src/schema.d.ts`.
