# 0004. Implement user authentication and account management

**Date**: 2026-12-11
**Status**: In Progress

## Summary

This spec defines real user sign up, sign in (email plus password and Google OAuth), password reset, session persistence, profile settings, and 30 day soft delete with automated GDPR purge across `apps/web`, `apps/api`, and the BullMQ worker. `apps/web` handles Supabase Auth SSR cookies, middleware route protection, auth screens (`/sign-in`, `/sign-up`, `/forgot-password`, `/reset-password`), `/account` settings, and a dedicated recovery screen for soft deleted accounts. `apps/api` enforces a global `ES256` JWKS JWT guard plus an `ActiveUserGuard` (closing the stateless JWT window after soft delete), exposes `/v1/me` endpoints with Redis rate limits and `nestjs-pino` security audit logs, and runs a daily BullMQ purge job that hard deletes expired `public.users` rows before calling `auth.admin.deleteUser()`.

## Requirements

**User stories**:
- As a new visitor, I want to sign up with email and password or Google and start using the app immediately, with a dismissible email verification banner if my email is unconfirmed.
- As a returning user, I want to sign in, stay signed in across page reloads, reset a forgotten password, and sign out cleanly from any device.
- As a signed in user, I want to update my display name and streaming region (`US`, `DE`, and other two letter country codes) on `/account`.
- As a user who wants to leave, I want a clear typed confirmation dialog to schedule account deletion for 30 days (hiding my account and share links immediately), a dedicated recovery screen if I sign back in within 30 days, and automatic permanent deletion of all my data after 30 days.

**Acceptance criteria**:
- **AC-1**: `apps/api` enforces a global `SupabaseJwtGuard` verifying `Authorization: Bearer` tokens via `jose` v4 (`^4.15.9`, CJS+ESM safe for NestJS CommonJS) against `${SUPABASE_URL}/auth/v1/.well-known/jwks.json` with pinned `algorithms: ["ES256"]`, `issuer: ${SUPABASE_URL}/auth/v1`, `audience: "authenticated"`, UUID validation on `sub`, and required `email` claim, allowing `@Public()` routes (`GET /v1/health`) to bypass auth and rejecting missing, expired, or invalid tokens with `401`.
- **AC-2**: `apps/api` enforces a global `ActiveUserGuard` (after `SupabaseJwtGuard` on non `@Public()` routes) that rejects purged users (`purged_user:<userId>` Redis tombstone) with `401`, lazily inserts `public.users` via `INSERT ... ON CONFLICT (id) DO NOTHING RETURNING id` (never clearing `deleted_at`; syncing `email` only on mismatch when active), and rejects soft deleted users (`deleted_at IS NOT NULL`) with `403` and `code: "ACCOUNT_SCHEDULED_FOR_DELETION"` (via `code?: string` added to `ErrorResponseDto` and preserved by `GlobalHttpExceptionFilter`) on every route except `@AllowSoftDeleted()` (`GET /v1/me`, `DELETE /v1/me`, and `POST /v1/me/restore`).
- **AC-3**: `apps/api` exposes `@ApiBearerAuth()` OpenAPI endpoints `GET /v1/me`, `PATCH /v1/me` (`displayName` trimmed with `""` normalized to `null`, `region` matching `^[A-Z]{2}$`, explicit `updatedAt`), `DELETE /v1/me` (`@AllowSoftDeleted()`, exact `"DELETE"` confirmation, idempotent returning existing `DeleteMeResponseDto` `{ deletedAt, purgeAfter }` if already soft deleted without extending `purge_after`), and `POST /v1/me/restore` (`@HttpCode(200)`, atomic `UPDATE ... WHERE deleted_at IS NOT NULL AND purge_after > now() RETURNING *`, `409` with `ACCOUNT_ALREADY_ACTIVE` or `ACCOUNT_PURGE_EXPIRED`), with Redis backed `@nestjs/throttler` (registered after `SupabaseJwtGuard`, `@SkipThrottle()` on `/v1/health`, fail open with warning on Redis error) and regenerated `packages/api-client` types.
- **AC-4**: `apps/api` emits structured `nestjs-pino` security audit logs (`audit: true`, `event`, `userId`, `ip: string | null`, `userAgent: string | null`) for `user.created` (only when `INSERT ... RETURNING id` inserted a row), `user.profile_updated`, `user.soft_deleted`, `user.restored`, and `user.purged` (`ip: null`, `userAgent: null` in worker) without ever logging raw JWTs, passwords, or full email addresses.
- **AC-5**: The BullMQ `WorkerModule` registers a repeatable daily UTC `"0 3 * * *"` scheduler on queue `"account-purge"` via `upsertJobScheduler` in `onModuleInit`, scans `public.users` (`deleted_at IS NOT NULL AND purge_after <= now()`) in batches of `100`, and enqueues per user jobs (`jobId: purge:${userId}:${YYYY-MM-DD}`, `attempts: 5`, exponential backoff) that: (1) call `supabaseAdmin.auth.admin.deleteUser(userId)` (`autoRefreshToken: false, persistSession: false`, checking `{ error }` and treating `user_not_found` / `404` as success), (2) set Redis tombstone `purged_user:${userId}` (15 minute TTL, exceeding the 10 minute JWT TTL) to prevent account resurrection, and (3) atomically execute `DELETE FROM public.users WHERE id = $1 AND deleted_at IS NOT NULL AND purge_after <= now()` (cascading all 7 user owned tables).
- **AC-6**: `apps/web/src/middleware.ts` refreshes SSR auth cookies via `supabase.auth.getUser()`, copies all mutated cookies onto any redirect response, fails closed on private routes (`/account`, `/watchlist`, `/vibe`, `/onboarding`) when Supabase env vars are missing or signed out by redirecting to `/sign-in?next=<encoded-path>` (with `getSafeRedirectPath` hardened against backslashes `/\evil.com` and control chars), keeps `/`, public SEO/share routes, and auth routes public, and redirects signed in users away from `/sign-in` and `/sign-up` to `next` (or `/`).
- **AC-7**: `apps/web` implements Warm Cinema Editorial (`design.md`) pages for `/sign-in` (email plus password, Google OAuth, `authError` banner), `/sign-up` (immediate session via `enable_confirmations = false`, `minimum_password_length = 8`, and local `signing_keys_path` in `supabase/config.toml`; dismissible `EmailVerificationBanner` gated on `!user.email_confirmed_at` with `userId` scoped `sessionStorage` key), `/forgot-password` (PKCE `redirectTo: ${origin}/auth/callback?next=/reset-password`), `/reset-password` (with signed out / expired recovery fallback), and `/account` (profile editor for `displayName` and styled native `region` select, Sign out calling `supabase.auth.signOut({ scope: "local" })` + `queryClient.clear()`, and typed `"DELETE"` dialog), plus `getAuthedApiClient()` in `apps/web/src/lib/api.ts` and no TanStack Query retries on `401`/`403`/`429`.
- **AC-8**: `AppShell` mounts the `AccountScheduledForDeletion` recovery gate for signed in users whenever `GET /v1/me` returns `deletedAt !== null` (or API returns `403 ACCOUNT_SCHEDULED_FOR_DELETION`), exempting auth routes (`/sign-in`, `/sign-up`, `/forgot-password`, `/reset-password`) and public SEO/share routes (`/movies/*`, `/vibes/*`, `/share/*`), showing the formatted `purgeAfter` date, `Restore my account` (`POST /v1/me/restore`, handling `409 ACCOUNT_PURGE_EXPIRED`), and `Sign out` actions.

## Decision

**Chosen option**: Option 2: Global `SupabaseJwtGuard` plus `ActiveUserGuard`, `/v1/me` REST API with Redis throttling and `nestjs-pino` audit logs, daily BullMQ purge worker, and SSR middleware protected auth and account UI

Build the complete GA auth and account lifecycle on Supabase Auth (`ES256` JWKS) and `public.users`: global NestJS JWT + active user guards, four `/v1/me` endpoints with generated OpenAPI client, daily BullMQ purge processor using `SUPABASE_SERVICE_ROLE_KEY` exclusively in `apps/api`, middleware route protection, and Warm Cinema Editorial auth, settings, and 30 day recovery screens in `apps/web`.

**Implementation skills**: `supabase` (`supabase/agent-skills`, `.agents/skills/supabase/`) · `nestjs-best-practices` (`Kadajett/agent-nestjs-skills`, `.agents/skills/nestjs-best-practices/`) · `vercel-react-best-practices` (`vercel-labs/agent-skills`, `.agents/skills/vercel-react-best-practices/`) · `tanstack-query` (`tanstack-skills/tanstack-skills`, `.agents/skills/tanstack-query/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

### Data model usage (no schema migration required)

Uses the existing `public.users` table from Spec 0002 (`id`, `email`, `display_name`, `region`, `onboarding_completed_at`, `deleted_at`, `purge_after`, `created_at`, `updated_at`) and its partial index `users_purge_after_idx` (`WHERE deleted_at IS NOT NULL`) plus indexed `ON DELETE CASCADE` foreign keys across all 7 user owned tables. No new tables or migrations are needed.

### State transitions

- **Account lifecycle (`public.users`)**:
  - `uninitialized` -> `active` (lazy insert on first authenticated API call targeting `users.id`)
  - `active` (`deleted_at IS NULL`) -> `soft_deleted` (`DELETE /v1/me` sets `deleted_at = now()`, `purge_after = now() + interval '30 days'`)
  - `soft_deleted` -> `active` (`POST /v1/me/restore` clears `deleted_at` and `purge_after` while `now() < purge_after`)
  - `soft_deleted` -> `purged` (daily BullMQ `account-purge` job runs after `purge_after <= now()`: deletes `auth.users` via `auth.admin.deleteUser(userId)`, writes 15 minute Redis tombstone `purged_user:<userId>`, then atomically deletes `public.users` cascading all 7 owned tables)

### API surface (`apps/api`, prefix `/v1`)

All endpoints below require `Authorization: Bearer <supabase-jwt>` verified by global `SupabaseJwtGuard` -> `ThrottlerGuard` -> `ActiveUserGuard`. Every DTO is decorated with `@nestjs/swagger` (including `@ApiBearerAuth()` and explicit `@ApiProperty({ type: String, nullable: true })` for nullable unions) and validated with `class-validator`, then regenerated into `packages/api-client` via `pnpm openapi:generate`.

| Endpoint | Method | Key inputs | Key outputs | Auth & Guards | Rate limit & Key errors |
|---|---|---|---|---|---|
| `/v1/me` | `GET` | none | `MeResponseDto`: `{ id, email, displayName, region, onboardingCompletedAt, deletedAt, purgeAfter, createdAt }` | Bearer + `@AllowSoftDeleted()` | 120 req/min per user · `401` invalid JWT or purged tombstone |
| `/v1/me` | `PATCH` | `UpdateMeDto`: `{ displayName?: string \| null (trimmed, "" -> null, max 80), region?: string (regex ^[A-Z]{2}$) }` | `MeResponseDto` (`200`) | Bearer + active user only | 20 req/min per user · `400` validation, `401`, `403` `ACCOUNT_SCHEDULED_FOR_DELETION` |
| `/v1/me` | `DELETE` | `DeleteMeDto`: `{ confirmation: "DELETE" }` (exact `@Equals("DELETE")`) | `DeleteMeResponseDto`: `{ deletedAt, purgeAfter }` (`200`, idempotent without extending `purgeAfter`) | Bearer + `@AllowSoftDeleted()` | 5 req/hour per user · `400` bad confirmation, `401` |
| `/v1/me/restore` | `POST` | none | `MeResponseDto` (`200`, `@HttpCode(200)`) | Bearer + `@AllowSoftDeleted()` | 5 req/hour per user · `401`, `409` `ACCOUNT_ALREADY_ACTIVE` or `ACCOUNT_PURGE_EXPIRED` |

**Error code contract**: Add optional `code?: string` to `ErrorResponseDto` and preserve `record.code` inside `GlobalHttpExceptionFilter` so machine readable codes (`ACCOUNT_SCHEDULED_FOR_DELETION`, `ACCOUNT_ALREADY_ACTIVE`, `ACCOUNT_PURGE_EXPIRED`) flow cleanly into `@movie-app/api-client`.

### Web routes and UI surfaces (`apps/web`, built to `design.md`)

| Route | Auth requirement | Key UI & behavior |
|---|---|---|
| `/sign-in` | Public (redirects signed in users to `/`) | Centered Warm Cinema Editorial card: Google OAuth button (`signInWithOAuth` -> `/auth/callback`), divider, email + password form (`signInWithPassword`), link to `/forgot-password` and `/sign-up`, safe `next` redirect |
| `/sign-up` | Public (redirects signed in users to `/`) | Google OAuth + email/password (`min 8 chars`) sign up (`signUp`), immediate session sign in, redirects to `next` or `/` |
| `/forgot-password` | Public | Email input calling `resetPasswordForEmail` with `redirectTo: ${origin}/auth/callback?next=/reset-password` (PKCE code exchange); always shows neutral confirmation copy to prevent account enumeration |
| `/reset-password` | Authenticated (via recovery session from `/auth/callback`) | New password (`min 8 chars`) + confirm password form calling `supabase.auth.updateUser({ password })`, toast confirmation, redirect to `/`; shows helpful link back to `/forgot-password` if recovery session is missing or expired |
| `/account` | Private (middleware redirects signed out to `/sign-in?next=/account`) | Profile form (`displayName`, styled native `<select>` for `region` with ISO 2 letter country options) calling `PATCH /v1/me`, Sign out button (`supabase.auth.signOut({ scope: "local" })` + `queryClient.clear()` -> `/sign-in`), Danger zone card with `Dialog` requiring typed `"DELETE"` calling `DELETE /v1/me` then `signOut({ scope: "local" })` + `queryClient.clear()` |
| `AccountScheduledForDeletion` gate | Mounted in `AppShell` when signed in + `me.deletedAt !== null` (exempting `/sign-in`, `/sign-up`, `/forgot-password`, `/reset-password`, `/movies/*`, `/vibes/*`, `/share/*`) | Displays formatted `purgeAfter` date, `Restore my account` (`POST /v1/me/restore`, handling `409 ACCOUNT_PURGE_EXPIRED`), and `Sign out` |
| `EmailVerificationBanner` | Signed in + `!user.email_confirmed_at` | Dismissible banner inside `AppShell` (dismiss key scoped per `userId` in `sessionStorage`) with `Resend verification email` button (`supabase.auth.resend`) |

### Value sourcing

| Action | Value produced / displayed | Source |
|---|---|---|
| JWT identity (`userId`, `email`) | Authenticated actor on every API request | Verified Supabase `ES256` JWT `sub` and `email` claims checked against `${SUPABASE_URL}/auth/v1/.well-known/jwks.json` |
| Lazy `public.users` upsert | `users.id`, `users.email`, default `region` (`'US'`) | JWT `sub` + `email` on first API call; `region` defaults from Postgres column default `'US'` |
| Post auth redirect destination | `next` path after sign in or OAuth callback | Query param `next` validated through existing `getSafeRedirectPath()` (defaults to `"/"`) |
| Soft delete grace deadline | `users.purge_after` | Computed server side in `apps/api` as `deletedAt + 30 days` (UTC `timestamptz`) |
| Recovery screen expiry display | Formatted deletion date on `AccountScheduledForDeletion` | `me.purgeAfter` from `GET /v1/me`, formatted in the browser's locale (`Intl.DateTimeFormat`) |
| Email verification banner visibility | Whether to show banner | Supabase session `user.email_confirmed_at === null` plus client dismiss state in `sessionStorage` |
| Security audit metadata | `ip`, `userAgent`, `userId`, `event` | Express request `req.ip` (behind `trust proxy: 1` from Spec 0001), `req.headers["user-agent"]`, verified JWT `sub`, static event name |

### Key invariants

- `SUPABASE_SERVICE_ROLE_KEY` is never referenced or imported in `apps/web` and is used in `apps/api` strictly inside `SupabaseAdminService` for `auth.admin.deleteUser()`.
- Lazy `public.users` upsert targets `users.id` (`onConflictDoNothing` on insert) and never silently clears `deleted_at` or `purge_after`.
- `ActiveUserGuard` runs globally on all non `@Public()` routes, closing the 10 minute stateless JWT window immediately upon soft delete.
- `account-purge` worker deletes `auth.users` FIRST via `supabaseAdmin.auth.admin.deleteUser(userId)` (explicitly checking `{ error }`, treating `user_not_found` / `404` as idempotent success), sets a 15 minute Redis tombstone `purged_user:<userId>` (longer than the 10 minute JWT TTL) that `ActiveUserGuard` rejects with `401`, and then atomically runs `DELETE FROM public.users WHERE id = $1 AND deleted_at IS NOT NULL AND purge_after <= now()`. This prevents mid flight JWT resurrection and race conditions with `POST /v1/me/restore`.
- Forgot password and sign in errors never reveal whether an email address is registered (neutral copy on `/forgot-password`, generic `"Invalid email or password"` on `/sign-in`).
- `apps/api/src/openapi.ts` still boots without live DB, Redis, JWKS network access, or `SUPABASE_SERVICE_ROLE_KEY` so CI OpenAPI drift checks pass offline.
- `apps/web` clears `queryClient.clear()` on sign out, disables TanStack Query retries on `401`/`403`/`429`, hardens `getSafeRedirectPath()` against backslashes (`/\evil.com`) and control chars, and copies mutated cookies onto redirect responses in `middleware.ts`.

### Security and GDPR compliance model

- **Compliance scope**: GDPR applies (EU hosted Supabase Frankfurt + Railway EU West + Resend EU SMTP). Soft delete immediately removes the user's `share_links` from public reads and blocks all active endpoints; the daily BullMQ purge job guarantees permanent erasure of all database rows and Supabase Auth credentials after 30 days.
- **Audit logging**: Structured `nestjs-pino` audit entries (`audit: true`) record `user.created`, `user.profile_updated`, `user.soft_deleted`, `user.restored`, and `user.purged` with `userId`, `ip`, and `userAgent` (zero raw tokens, passwords, or full email addresses).
- **Rate limiting**: `@nestjs/throttler` backed by `REDIS_CACHE_CLIENT` (`@nest-lab/throttler-storage-redis`) throttles `PATCH /v1/me` (20/min), `DELETE /v1/me` (5/hr), and `POST /v1/me/restore` (5/hr) per authenticated `userId` (falling back to `req.ip`).
- **Session security**: `ES256` asymmetric JWT verification via JWKS (`jose` `createRemoteJWKSet` with built in caching), 10 minute access token TTL, refresh token rotation enabled in `supabase/config.toml`, HTTP only SSR cookies via `@supabase/ssr`, and same origin redirect validation via `getSafeRedirectPath()`.

### Configuration required

All env vars were declared in Spec 0001 (no net new secret names); verify these are set in local `.env` and production:
- `apps/web`: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_API_URL`
- `apps/api` (api and worker): `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (required by `api` / `worker` for `auth.admin.deleteUser()`), `DATABASE_URL`, `REDIS_URL`, `WEB_ORIGIN`
- `supabase/config.toml`: set `enable_confirmations = false`, `minimum_password_length = 8`, and uncomment `signing_keys_path = "./signing_keys.json"` (gitignored; generate locally via `supabase gen signing-key --algorithm ES256 > supabase/signing_keys.json`); enable `[auth.external.google]` when Google OAuth credentials are configured.

### Critical test scenarios

- Happy path (API auth & lazy upsert): Calling `GET /v1/me` with a valid Supabase `ES256` JWT lazily inserts `public.users` (`region: "US"`), returns `200`, and emits `user.created` audit log; invalid or missing Bearer token returns `401`, verifies **AC-1**, **AC-2**, **AC-4**.
- Profile update & validation: `PATCH /v1/me` with `{ displayName: "Ada", region: "DE" }` updates Postgres and returns `200`; invalid region (`"usa"`) returns `400`, verifies **AC-3**.
- Soft delete, guard block, and restore: `DELETE /v1/me` with `{ confirmation: "DELETE" }` sets `deleted_at` and `purge_after` (30 days); subsequent `PATCH /v1/me` returns `403 ACCOUNT_SCHEDULED_FOR_DELETION` while `GET /v1/me` still returns `200` with `deletedAt`; `POST /v1/me/restore` clears both timestamps and restores `PATCH /v1/me` to `200`, verifies **AC-2**, **AC-3**, **AC-4**.
- Daily purge worker: Running the `account-purge` processor with a user whose `purge_after <= now()` hard deletes `public.users` (cascading owned rows), calls `auth.admin.deleteUser(userId)`, and emits `user.purged`; a second run or `user_not_found` succeeds idempotently, verifies **AC-5**.
- Web auth & middleware redirects: Visiting `/account` while signed out redirects to `/sign-in?next=%2Faccount`; signing up on `/sign-up` signs in immediately, persists across reload, updates profile on `/account`, signs out cleanly, and shows the `AccountScheduledForDeletion` recovery screen when signing back in during the 30 day window, verifies **AC-6**, **AC-7**, **AC-8**.

## Build plan

Ordered for the project's **Tracer Bullet** approach (GA tier): stand up the NestJS JWT + active user guards and `/v1/me` endpoints first, regenerate the typed API client, wire the BullMQ daily purge worker, then build the SSR middleware protection and Warm Cinema Editorial auth, settings, and recovery UI in `apps/web`.

1. Install `jose@^4.15.9`, `@supabase/supabase-js`, `@nestjs/throttler`, and `@nest-lab/throttler-storage-redis` in `apps/api`; add `code?: string` to `ErrorResponseDto` + `GlobalHttpExceptionFilter`; implement global `SupabaseJwtGuard` (`ES256` JWKS, UUID `sub`, `@Public()`), `ThrottlerGuard` (`@SkipThrottle()` on health, fail open on Redis error), `ActiveUserGuard` (Redis `purged_user` tombstone check, lazy `INSERT ... ON CONFLICT DO NOTHING RETURNING id`, `@AllowSoftDeleted()`), and `AuditLoggerService` (`nestjs-pino`), satisfies **AC-1**, **AC-2**, **AC-4**.
2. Implement `AccountModule` (`GET /v1/me`, `PATCH /v1/me`, `@AllowSoftDeleted() DELETE /v1/me`, `@AllowSoftDeleted() @HttpCode(200) POST /v1/me/restore`, Swagger DTOs with `@ApiBearerAuth()` and nullable `@ApiProperty`), keep `src/openapi.ts` offline safe, and run `pnpm openapi:generate` to update `packages/api-client`, satisfies **AC-3**, **AC-4**.
3. Implement `SupabaseAdminService` (`SUPABASE_SERVICE_ROLE_KEY`, `autoRefreshToken: false, persistSession: false`) and the BullMQ `"account-purge"` queue (`upsertJobScheduler` daily UTC `"0 3 * * *"` in `WorkerModule.onModuleInit`, batch 100, per user jobs deleting `auth.users` first -> 15m Redis tombstone -> atomic `DELETE FROM public.users`), satisfies **AC-4**, **AC-5**.
4. Update `supabase/config.toml` (`enable_confirmations = false`, `minimum_password_length = 8`, `signing_keys_path = "./signing_keys.json"` + `.gitignore`), harden `getSafeRedirectPath()`, and update `apps/web/src/middleware.ts` (copy mutated cookies on redirect, fail closed on private routes, redirect signed in users from `/sign-in`/`/sign-up`), satisfies **AC-6**, **AC-7**.
5. Add `getAuthedApiClient()` in `apps/web/src/lib/api.ts`, configure TanStack Query no retry on `401`/`403`/`429`, build Warm Cinema Editorial `/sign-in` (with `authError` banner), `/sign-up`, `/forgot-password` (PKCE `/auth/callback?next=/reset-password`), `/reset-password`, `/account` (profile form + styled `region` select + `signOut({ scope: "local" })` + `queryClient.clear()` + typed `DELETE` dialog), and mount `AccountScheduledForDeletion` + `EmailVerificationBanner` in `AppShell`, satisfies **AC-7**, **AC-8**.

## Consequences

**Positive**:
- Global `SupabaseJwtGuard` + `ActiveUserGuard` protects every future Slice 1 through 6 endpoint automatically and closes the stateless JWT window immediately upon soft delete.
- Typed OpenAPI DTOs flow straight into `packages/api-client` and TanStack Query hooks in `apps/web`.
- Per user purge jobs in BullMQ guarantee retryable, idempotent GDPR erasure across both Postgres and Supabase Auth.

**Negative / tradeoffs**:
- Allowing immediate sign in on sign up (`enable_confirmations = false`) lowers first visit friction, at the cost of allowing unverified accounts to access the app until rate limits or later verification gates apply.
- Every authenticated API request does a fast indexed primary key lookup on `public.users` inside `ActiveUserGuard` (~8 to 15ms across Railway to Frankfurt).
- `GA` tier requires `/check verify`, `/test` (including real auth & guard tests), fresh model `/check review`, and `/document` before marking Feature 5 done.

**Neutral**:
- Local development uses Supabase CLI's built in `local_smtp` (`:54324`) for password reset emails; production configures Resend EU SMTP in the Supabase dashboard.

## Follow-up

- [ ] When setting up production Supabase, generate `ES256` signing keys, configure Resend EU SMTP credentials, and add Google OAuth client ID and secret.
- [ ] Consider introducing a real unit/integration test runner (Vitest or Jest) during Feature 5's `/test` phase (matching root `AGENTS.md`: "add a unit and integration test runner later when Slice 1 logic lands").
