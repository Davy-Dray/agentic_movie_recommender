# Verify: user authentication and account management · spec 0004 · updated 2026-12-11
_Steps derived from spec 0004 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

## UI / manual
- [x] Visit `/account` while signed out → redirects to `/sign-in?next=%2Faccount`; test `/sign-in?next=/\evil.com` → redirects safely to `/` after sign in → AC-6
- [x] Sign up on `/sign-up` with email and password (`>= 8` chars) → immediate sign in, stays signed in across reload, and redirects away from `/sign-in` and `/sign-up` while authenticated → AC-6, AC-7
- [x] Open `/account` → update `displayName` and `region` (`DE`), reload to confirm persistence; test Sign out clears session and cache and redirects to `/sign-in` → AC-3, AC-7
- [x] Trigger typed `"DELETE"` confirmation dialog on `/account` → schedules 30 day deletion and signs out; sign back in → `AccountScheduledForDeletion` screen blocks app routes, shows formatted `purgeAfter` date, and `Restore my account` restores full access → AC-7, AC-8
- [x] Submit `/forgot-password` → shows neutral confirmation copy; open recovery link from local Mailpit (`:54324`) via `/auth/callback?next=/reset-password` → updates password cleanly → AC-7

## Commands
- [x] `GET /v1/health` without token returns `200`; `GET /v1/me` without token or with invalid JWT returns `401` → AC-1
- [x] `GET /v1/me` with valid Supabase `ES256` JWT lazily inserts `public.users` (`region: "US"`), returns `200`, and logs `user.created` (`audit: true`) → AC-1, AC-2, AC-4
- [x] `PATCH /v1/me` updates `displayName` (empty string -> `null`) and `region`, rejecting invalid region (`"usa"`) with `400` → AC-3
- [x] `DELETE /v1/me` (`{ confirmation: "DELETE" }`) is idempotent without extending `purgeAfter`, blocks `PATCH /v1/me` with `403 ACCOUNT_SCHEDULED_FOR_DELETION`, and `POST /v1/me/restore` returns `200` (`409 ACCOUNT_ALREADY_ACTIVE` on repeat) → AC-2, AC-3, AC-4
- [x] Run `AccountPurgeProcessor.purgeUser(userId)` for an expired user (`purge_after <= now()`) → deletes `auth.users`, writes 15 minute Redis `purged_user:<id>` tombstone (`ActiveUserGuard` returns `401`), cascades `public.users`, and logs `user.purged` → AC-4, AC-5
- [x] `pnpm check && pnpm openapi:check && pnpm -r typecheck && pnpm -r build` → passes with 0 errors → AC-3, AC-7

## Acceptance-criteria coverage
- AC-1 covered by JWT guard step · AC-2 covered by lazy upsert & soft delete block steps · AC-3 covered by `/v1/me` CRUD & OpenAPI steps · AC-4 covered by audit log steps · AC-5 covered by purge worker step · AC-6 covered by middleware & redirect step · AC-7 covered by auth & `/account` UI steps · AC-8 covered by `AccountScheduledForDeletion` recovery step
