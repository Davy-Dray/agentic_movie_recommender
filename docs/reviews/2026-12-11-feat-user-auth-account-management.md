# Code Review: feat/user-auth-account-management, 2026-12-11

**Reviewed by**: fresh model reviewer (`pro`)
**Scope**: 45 non-generated files, branch (`feat/user-auth-account-management` vs `main` at `b70a926`)
**Verdict**: Changes requested

## Summary

This change implements end-to-end Supabase `ES256` JWT authentication, global active-user enforcement, `/v1/me` profile and soft-delete APIs with Redis rate limits and audit logging, a daily BullMQ GDPR purge worker, and Warm Cinema Editorial auth, settings, and recovery pages in `apps/web`. The overall architecture, security boundaries (`SUPABASE_SERVICE_ROLE_KEY` isolated to `apps/api`, offline-safe OpenAPI generation, open-redirect hardening, and WCAG AA tokens/Radix primitives) are well structured and clean. However, there are five major issues to address before merge: unreachable `/sign-in` auth-error handling because callback/confirm routes still redirect to `/?authError=...`, an unhandled `500` when `PATCH /v1/me` receives `region: null`, a daily purge scan capped at 100 total users instead of looping through batches, and double DB round-trips plus a purged-account resurrection edge case in `ActiveUserGuard`.

## Major

### 🟠 Callback and confirm error redirects bypass the `/sign-in` `authError` banner, `apps/web/src/app/auth/callback/route.ts:18`

**Problem**: `apps/web/src/app/auth/callback/route.ts:18` and `apps/web/src/app/auth/confirm/route.ts:23` still redirect failures to `/?authError=callback` and `/?authError=confirm`, while `apps/web/src/app/page.tsx` does not read or render `authError`. Meanwhile, `SignInForm` (`apps/web/src/app/sign-in/sign-in-form.tsx:23-27`) specifically implements the `authError === "callback" || authError === "confirm"` banner required by Spec 0004 AC-7.
**Why it matters**: When Google OAuth fails/is cancelled or a password reset link (`/forgot-password` directs to `/auth/callback?next=/reset-password`) expires or is opened in another browser without the PKCE verifier cookie, users land silently on `/` with no error feedback and the `/sign-in` `authError` banner is unreachable.
**Suggested fix**: Update the error redirects in `apps/web/src/app/auth/callback/route.ts:18` and `apps/web/src/app/auth/confirm/route.ts:23` to target `${origin}/sign-in?authError=callback` and `${origin}/sign-in?authError=confirm` (optionally preserving a validated `next` query param).

### 🟠 `PATCH /v1/me` crashes with `500` on `{"region": null}`, `apps/api/src/account/account.dto.ts:46-55`

**Problem**: `UpdateMeDto.region` uses `@IsOptional()` alongside `@Matches(/^[A-Z]{2}$/)`. In `class-validator`, `@IsOptional()` skips all remaining validators when the property value is `null` or `undefined`. In `apps/api/src/account/account.service.ts:40-54`, `dto.region !== undefined` evaluates to `true` for `null`, passing `region: null` to Drizzle against Postgres `NOT NULL` column `public.users.region`.
**Why it matters**: Any client sending `{"region": null}` passes validation, triggers an unhandled Postgres `23502` constraint violation, and receives `500 Internal Server Error` instead of `400 Bad Request`.
**Suggested fix**: Replace `@IsOptional()` on `UpdateMeDto.region` with `@ValidateIf((_object: unknown, value: unknown) => value !== undefined)` and `@IsString()` before `@Matches(/^[A-Z]{2}$/)` so `undefined` omits the field while `null` is rejected with `400`.

### 🟠 Purge scanner caps daily erasure at 100 accounts instead of iterating batches, `apps/api/src/account/account-purge.processor.ts:62-87`

**Problem**: `AccountPurgeProcessor.scanExpiredAccounts()` executes a single `SELECT ... LIMIT 100` with no `ORDER BY` and no pagination loop, enqueueing at most 100 expired accounts per daily 03:00 UTC run.
**Why it matters**: Spec 0004 AC-5 requires scanning expired users in batches of 100 and enqueueing per-user purge jobs. If more than 100 accounts expire on a day (or accumulate after downtime), accounts beyond the first 100 silently miss their 30-day GDPR deletion window and can accumulate an unbounded backlog.
**Suggested fix**: Paginate through all expired accounts in batches of 100 using deterministic keyset ordering (`orderBy(asc(schema.users.id))` with an `id > lastId` cursor until a batch returns fewer than `SCAN_BATCH_LIMIT` rows) and enqueue with `queue.addBulk` per batch.

### 🟠 `ActiveUserGuard` runs two sequential DB round-trips on every authenticated request, `apps/api/src/auth/active-user.guard.ts:68-90`

**Problem**: On every non-`@Public()` request, `ActiveUserGuard` executes `INSERT INTO public.users ... ON CONFLICT (id) DO NOTHING RETURNING id` followed sequentially by `SELECT * FROM public.users WHERE id = $1 LIMIT 1`.
**Why it matters**: Per `apps/api/AGENTS.md` and Spec 0004, Railway sits ~8 to 15ms from Frankfurt Supabase and every authenticated request is expected to pay one indexed PK lookup. Firing an unconditional `INSERT` before `SELECT` doubles baseline DB guard latency (~16 to 30ms) on every API request in the application and triggers unnecessary WAL/conflict probes on read traffic.
**Suggested fix**: Query `SELECT * FROM public.users WHERE id = $1 LIMIT 1` first; only when no row exists, execute `INSERT ... ON CONFLICT (id) DO NOTHING RETURNING *` (falling back to a `SELECT` only if a concurrent first request inserted the row first).

### 🟠 Fail-open Redis tombstone lookup enables purged-account resurrection, `apps/api/src/auth/active-user.guard.ts:50-75`

**Problem**: When `redisCache.get("purged_user:<userId>")` throws a transient Redis error, `ActiveUserGuard` logs a warning and continues straight into `INSERT INTO public.users ... ON CONFLICT DO NOTHING`.
**Why it matters**: If a user is permanently purged (`auth.users` and `public.users` deleted) and replays an in-flight (<=10 min) JWT during a brief Redis timeout or restart, `ActiveUserGuard` lazily inserts a fresh active `public.users` row (`deleted_at = NULL`), resurrecting an account whose Auth credentials and owned data were just GDPR-purged.
**Suggested fix**: Track whether the Redis tombstone lookup failed; allow already-existing active users found via `SELECT` to proceed during a Redis blip, but refuse to lazy-insert a new `public.users` row (`503 Service Unavailable` or `401`) if the tombstone check failed and no row exists in Postgres.

## Minor

### 🟡 Uncaught `supabase.auth.getUser()` error in middleware crashes public routes, `apps/web/src/middleware.ts:62-64`

**Problem**: `await supabase.auth.getUser()` runs without a `try/catch`.
**Why it matters**: While Supabase normally returns `{ error }`, a thrown network/runtime exception in Next.js middleware returns HTTP 500 across both private routes and public routes (`/`, `/movies/*`, `/sign-in`) instead of failing closed on private routes and serving public routes.
**Suggested fix**: Wrap `supabase.auth.getUser()` in `try/catch`, treating a thrown error as `user = null` so private routes redirect to `/sign-in` and public routes continue serving.

### 🟡 `AppShell` does not react to `403 ACCOUNT_SCHEDULED_FOR_DELETION` on stale `["me"]` cache, `apps/web/src/components/layout/app-shell.tsx:51-54`

**Problem**: `AppShell` mounts `AccountScheduledForDeletion` only from `meQuery.data?.deletedAt`, while `Providers` (`apps/web/src/components/providers.tsx:26-49`) sets `staleTime: 60_000` with no `QueryCache`/`MutationCache` error handler for `403 ACCOUNT_SCHEDULED_FOR_DELETION` (and `AccountSettings.updateMutation` at `apps/web/src/app/account/account-settings.tsx:70-76` discards `error.code`).
**Why it matters**: If a user soft-deletes their account in another tab while the current tab holds a fresh `<60s` `["me"]` cache, other API calls returning `403 ACCOUNT_SCHEDULED_FOR_DELETION` will fail with generic errors rather than immediately triggering the recovery gate per Spec 0004 AC-8.
**Suggested fix**: Propagate `error.code` consistently on API errors and add `QueryCache`/`MutationCache` `onError` handlers in `Providers` to invalidate `ME_QUERY_KEY` when `code === "ACCOUNT_SCHEDULED_FOR_DELETION"` (and invalidate `ME_QUERY_KEY` in `AccountScheduledForDeletion` on `409 ACCOUNT_ALREADY_ACTIVE`).

### 🟡 Session cache key is not scoped by `userId` and `useSupabaseUser()` duplicates `getUser()` calls, `apps/web/src/components/auth/use-auth-session.ts:9`

**Problem**: `ME_QUERY_KEY` is static `["me"]` and `onAuthStateChange` only calls `queryClient.clear()` on `SIGNED_OUT`. In addition, each call to `useSupabaseUser()` runs an independent `supabase.auth.getUser()` request (`AppShell` and `AccountSettings` both call it on `/account`).
**Why it matters**: If a session switches without a `SIGNED_OUT` event (e.g., signing in via another tab or after expiry), stale cached `["me"]` data from a previous user can display for up to `staleTime` (60s), and `/account` makes two redundant Supabase `auth/v1/user` round-trips on mount.
**Suggested fix**: Scope `ME_QUERY_KEY` by `userId` (`["me", userId]`), clear/invalidate `["me"]` on `SIGNED_IN`/`USER_UPDATED`, and share auth user state via a single React context or TanStack Query entry in `Providers`.

### 🟡 Concurrent soft-delete race in `updateProfile` and `scheduleSoftDelete`, `apps/api/src/account/account.service.ts:46-64`

**Problem**: `updateProfile` runs `UPDATE ... WHERE id = $1 AND deleted_at IS NULL` and falls back to `const row = updated[0] ?? user;`, still logging `user.profile_updated`. Similarly, `scheduleSoftDelete` at lines `82-109` falls back to `deletedAt`/`purgeAfter` constructed in memory and logs `user.soft_deleted` even if `updated[0]` is empty due to a concurrent `DELETE /v1/me`.
**Why it matters**: If `DELETE /v1/me` races between `ActiveUserGuard` and `AccountService`, `PATCH /v1/me` silently returns `200` with unpersisted/stale data and emits a false audit log, while two concurrent `DELETE /v1/me` requests can emit duplicate `user.soft_deleted` logs and slightly divergent timestamps.
**Suggested fix**: Throw `ForbiddenException({ code: "ACCOUNT_SCHEDULED_FOR_DELETION" })` in `updateProfile` when `updated[0]` is empty, and re-read the persisted row in `scheduleSoftDelete` without re-logging when `updated[0]` is empty.

### 🟡 `purgeUser` deletes Supabase Auth before checking Postgres eligibility, `apps/api/src/account/account-purge.processor.ts:95-110`

**Problem**: `AccountPurgeProcessor.purgeUser(userId)` calls `supabaseAdmin.deleteAuthUser(userId)` and sets the Redis tombstone before verifying `deleted_at IS NOT NULL AND purge_after <= now()` in Postgres.
**Why it matters**: While `scanExpiredAccounts()` currently filters eligible rows, any direct or future caller invoking `purgeUser(userId)` for an active or non-expired account would permanently destroy the user's `auth.users` login and block them via Redis even though `DELETE FROM public.users` refuses to delete the row.
**Suggested fix**: Check Postgres eligibility (`SELECT id FROM public.users WHERE id = $1 AND deleted_at IS NOT NULL AND purge_after <= now()`) before invoking `supabaseAdmin.deleteAuthUser(userId)`.

### 🟡 Account settings form resets on background refetch, limits region dropdown to 16 codes, and skips `try/catch` on sign out, `apps/web/src/app/account/account-settings.tsx:54-59`

**Problem**: (1) `useEffect` resets `displayName` and `region` whenever `meQuery.data` reference updates, overwriting unsaved edits if TanStack Query refetches on window focus after 60s; (2) `REGION_OPTIONS` only lists 16 ISO codes while the API accepts `^[A-Z]{2}$`, so a stored region outside that list causes `<select>` to visually display `"US"`; (3) `handleSignOut` in `account-settings.tsx:120-124` and `account-scheduled-deletion.tsx:70-74` awaits `signOutLocal()` without `try/catch`.
**Why it matters**: Users editing their profile after alt-tabbing lose input changes; users with other valid ISO regions see the wrong country selected; and a storage/Supabase error on sign out triggers an unhandled promise rejection instead of toast feedback.
**Suggested fix**: Sync initial form values only once or when `meQuery.dataUpdatedAt` changes while clean (`!isDirty`), include the current `meQuery.data.region` fallback option (or full ISO-3166-1 alpha-2 options), and wrap `handleSignOut` in `try/catch` with error toast feedback.

## Nits

- ⚪ `apps/api/src/account/account-purge.processor.ts:79`, `jobId: \`purge:${row.id}:${todayUtc}\`` uses colons; hyphens (`purge-${row.id}-${todayUtc}`) avoid future BullMQ v6 breakage.
- ⚪ `supabase/config.toml:51`, `signing_keys_path = "./signing_keys.json"` was re-commented in the working tree (avoiding local boot errors when the gitignored file is absent).
- ⚪ `apps/web/src/app/sign-in/sign-in-form.tsx:44-48`, the `email_not_confirmed` message differs slightly from Spec 0004's generic `"Invalid email or password."` invariant.
- ⚪ `apps/api/src/auth/user-throttler.guard.ts:19-27`, `error instanceof ThrottlerException` is simpler and clearer than duck-typing `getStatus() === 429`.

## Strengths

- Clean global guard composition (`SupabaseJwtGuard` -> `UserThrottlerGuard` -> `ActiveUserGuard`) with pinned `ES256` JWKS verification, explicit `@Public()` / `@AllowSoftDeleted()` opt-outs, and privacy-safe `AuditLoggerService` events (`userId`, `ip`, `userAgent` only, no emails or tokens).
- `apps/api/src/openapi.ts` (`OpenApiModule`) keeps Swagger generation decoupled from Postgres, Redis, JWKS network calls, and `SUPABASE_SERVICE_ROLE_KEY`, keeping CI `openapi:check` completely offline-safe.
- Strict boundary hygiene: `SUPABASE_SERVICE_ROLE_KEY` is isolated strictly to `SupabaseAdminService`, `getSafeRedirectPath()` blocks backslashes and control chars, `middleware.ts` preserves refreshed cookies on redirect responses, and all new web UI follows `design.md` tokens, Radix `Dialog` focus/ARIA semantics, and `>= 44px` touch targets.

## Test coverage

`TESTS = none-by-design` (gated on `biome check`, `tsc --noEmit`, and `/check verify`). Note three runtime paths that `docs/specs/0004-user-auth-account-management/verify.md` did not exercise and `/check verify` should cover after fixes:
1. OAuth/recovery failure paths hitting `/auth/callback` and `/auth/confirm` to prove the `/sign-in?authError=...` banner renders.
2. `PATCH /v1/me` with `{"region": null}` returning `400` rather than `500`.
3. `AccountPurgeProcessor.scanExpiredAccounts()` (not just `purgeUser()` directly) with `> 100` expired rows.
