# 0004. Rationale: user authentication and account management

## Context

Feature 5 is the first Slice 1 feature and carries the **`GA`** workflow tier because authentication, session handling, and GDPR account deletion are security critical and directly govern user privacy. Spec 0001 already fixed Supabase Auth (`ES256` asymmetric JWTs, email plus password and Google OAuth, Resend EU SMTP, `/auth/callback` and `/auth/confirm` Route Handlers, and `middleware.ts` cookie refresh), Spec 0002 fixed `public.users` with a 30 day soft delete window (`deleted_at`, `purge_after`) and indexed `ON DELETE CASCADE` across all 7 user owned tables, and Spec 0003 fixed the Warm Cinema Editorial design system (`design.md`).

Three forces govern this design:
1. **Stateless JWT revocation window**: Supabase access tokens live for 10 minutes (`jwt_expiry = 600`). When a user soft deletes their account, a stateless JWT check alone would continue allowing API writes for up to 10 minutes unless the API verifies `public.users.deleted_at IS NULL`.
2. **Two system GDPR erasure**: User data lives in `public.users` (plus 7 cascading child tables) AND in Supabase `auth.users`. Permanent deletion after 30 days must reliably remove both even if one call transiently fails.
3. **Consumer onboarding friction vs security**: You chose immediate sign in after sign up with a dismissible verification banner, full self service password reset and profile management, and an explicit 30 day recovery screen on sign back in so users never lose data accidentally.

## Options considered

### Option 1: Per controller auth and `deleted_at` checks with minimal auth UI

Use a global `SupabaseJwtGuard` only, check `users.deleted_at` manually inside each service method, defer password reset and profile editing, and run a simple single query cron loop for account purging.

**Pros**:
- Fewer NestJS providers and smaller initial Feature 5 diff.
- Avoids a DB lookup on read only authenticated routes that opt not to check `deleted_at`.

**Cons**:
- Easy for any future Slice 1 through 6 endpoint to forget the `deleted_at` check, leaking access to soft deleted accounts.
- A single batch loop purging multiple users fails partway if `auth.admin.deleteUser()` errors on one user after `public.users` was already deleted.
- Leaves users with no password reset or region setting on `/account`.

### Option 2: Global `SupabaseJwtGuard` plus `ActiveUserGuard`, `/v1/me` REST API with Redis throttling and `nestjs-pino` audit logs, daily BullMQ purge worker, and SSR middleware protected auth and account UI

Install a two stage global NestJS guard (`SupabaseJwtGuard` via `jose` JWKS -> `ActiveUserGuard` lazily upserting `public.users` and rejecting soft deleted accounts with `403 ACCOUNT_SCHEDULED_FOR_DELETION` except `@AllowSoftDeleted()`), expose `GET/PATCH/DELETE /v1/me` and `POST /v1/me/restore` with Redis backed `@nestjs/throttler` limits and `nestjs-pino` security audit logs, run a daily BullMQ `account-purge` scheduler enqueueing one retryable job per expired `userId`, and build full Warm Cinema Editorial auth, profile, and 30 day recovery screens in `apps/web` with `middleware.ts` route protection.

**Pros**:
- Impossible for future Slice 1 through 6 endpoints to forget JWT verification or soft delete enforcement; opt outs (`@Public()`, `@AllowSoftDeleted()`) are explicit and auditable.
- Per user BullMQ purge jobs survive transient Supabase Admin API errors and retry cleanly with backoff, guaranteeing complete GDPR erasure.
- Zero extra database migrations required (`public.users` and `users_purge_after_idx` from Spec 0002 already cover every query).

**Cons**:
- Adds one indexed primary key lookup on `public.users` per authenticated API request (~8 to 15ms across Railway to Frankfurt).
- Immediate sign in on sign up (`enable_confirmations = false`) means unverified email accounts can hit the app right away, making Redis rate limits essential.

### Option 3: Dedicated Postgres `auth_audit_logs` table plus instant permanent delete alongside 30 day soft delete

Build Option 2 plus a new `auth_audit_logs` table in `packages/db` and a second "Delete permanently right now" path in the delete dialog.

**Pros**:
- SQL queryable audit history independent of Railway log retention.
- Gives impatient users instant erasure without waiting 30 days.

**Cons**:
- Adds a new schema migration and a second immediate `auth.admin.deleteUser()` HTTP code path (widening the surface that holds `SUPABASE_SERVICE_ROLE_KEY` in HTTP handlers rather than isolating admin deletion inside the worker).

## Rationale

Option 2 delivers GA grade security and GDPR reliability while keeping the architecture tight and aligned with Specs 0001 through 0003:

- **Two stage global guards (`SupabaseJwtGuard` + `ActiveUserGuard`)**: Separating cryptographic JWT validation from database account status ensures every future endpoint is protected by default while letting `GET /v1/me` and `POST /v1/me/restore` opt in via `@AllowSoftDeleted()` so the recovery screen works cleanly.
- **Per user BullMQ purge jobs**: Isolating `auth.admin.deleteUser()` in the worker (and enqueueing one child job per expired `userId`) means HTTP handlers never call Supabase Admin deletion synchronously and transient network errors retry automatically without losing the `userId` after `public.users` is deleted.
- **`nestjs-pino` structured security audit logs + Redis `@nestjs/throttler`**: Satisfies GA auditability and mutation rate limiting using infrastructure already running from Spec 0001 with zero schema churn.
- **SSR `middleware.ts` route protection + dedicated `AccountScheduledForDeletion` screen**: Prevents unauthenticated UI flashes on private routes, preserves public SEO/share pages, and makes 30 day account recovery explicit and unmistakable.
