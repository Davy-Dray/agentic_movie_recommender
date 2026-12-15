# 0011. Rationale: Shareable vibe and watchlist links

## Context

Users can now curate a personal watchlist at `/watchlist` and run natural language vibe searches at `/vibe`. Feature 12 lets signed in users generate read only public URLs for either their watchlist or a saved vibe search so friends can view recommendations without signing in, and revoking a link disables access immediately.

Spec 0002 already provisioned `public.share_links` with `slug` (unique), `owner_user_id`, `target_type` (`watchlist` | `vibe_search`), composite FK `(vibe_search_id, owner_user_id)` → `vibe_searches`, `title`, and `revoked_at`.

## Options considered

### Option 1: Dedicated `SharesModule` (`/v1/shares*`) with idempotent active link reuse and public SSR `/s/[slug]`

Reuse an existing active (`revoked_at IS NULL`) link when sharing the same watchlist or vibe search, generate a 10 character URL safe slug when none is active, serve `/s/[slug]` via a public Next.js Server Component with `opengraph-image.tsx`, and provide `ShareLinkDialog` on `/watchlist` and `/vibe` plus a management list on `/account`.

**Pros**:
- Zero database migrations and zero extra dependencies.
- Prevents duplicate clutter links when a user clicks Share twice on the same watchlist or vibe search, while still allowing fresh slugs after revocation.
- Public SSR + `opengraph-image.tsx` guarantees rich link previews in iMessage, Slack, Discord, and X.

**Cons**:
- Live watchlist links mean recipients see updates if the owner later adds or removes watchlist items.

### Option 2: Create a new slug on every Share click and copy static watchlist snapshots

Generate a new row every time Share is clicked and copy watchlist items into a new snapshot table.

**Pros**:
- Frozen point in time watchlist shares.

**Cons**:
- Requires a new database migration and clutters the user's shared links list with duplicates.

## Rationale

Option 1 leverages `share_links` cleanly with zero migrations, keeps sharing frictionless by reusing active links, and delivers clean social preview cards via Next.js App Router SSR and `opengraph-image.tsx`.
