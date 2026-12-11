# Code Review (second opinion): feat/user-auth-account-management, 2026-12-11

**Reviewed by**: second independent reviewer on Claude Sonnet 5.5 (author on a different model family)
**Scope**: about 45 files, branch vs `main` (`b70a926`) plus uncommitted working tree
**Verdict**: Changes requested
**First review**: [2026-12-11-feat-user-auth-account-management.md](2026-12-11-feat-user-auth-account-management.md)

## Summary

The change adds an `ES256` JWKS `SupabaseJwtGuard`, then a fail open Redis throttler, then `ActiveUserGuard`. It also adds the `/v1/me` endpoints, a daily BullMQ purge worker, SSR middleware, and the auth and account UI. The structure is sound, and the purge vs restore race is correctly closed in SQL. One runtime 500, one spec conformance break, and three issues in the purge and erasure path and the tombstone check are Major.

The findings were formed before reading the first review, then compared with it.

## Major

### 🟠 `PATCH /v1/me` with `{"region": null}` passes validation and hits a NOT NULL column, `apps/api/src/account/account.dto.ts:46-55`, `account.service.ts:40-54`
**Problem**: `@IsOptional()` skips all validators for `null`. `dto.region !== undefined` is then true, so `region: null` goes into the `UPDATE`.
**Why it matters**: `public.users.region` is `NOT NULL`. Postgres raises `23502`, and `GlobalHttpExceptionFilter` turns it into a 500 instead of a 400. This violates AC-3.
**Suggested fix**: Use `@ValidateIf(v => v !== undefined)` plus `@IsString()` and `@Matches` for `region`, so `null` is rejected with 400. Also guard against `null` in the service.

### 🟠 Callback and confirm failures land on `/?authError=…`, which nothing renders, `apps/web/src/app/auth/callback/route.ts:18`, `auth/confirm/route.ts:23`
**Problem**: The error redirects target `/`, but only `SignInForm` reads `authError`.
**Why it matters**: The AC-7 `authError` banner can never appear. A failed OAuth exchange or an expired or foreign browser reset link fails silently.
**Suggested fix**: Redirect to `${origin}/sign-in?authError=callback` and `${origin}/sign-in?authError=confirm`.

### 🟠 Purge scan handles only the first 100 expired accounts per day, `apps/api/src/account/account-purge.processor.ts:62-87`
**Problem**: One `SELECT ... LIMIT 100`, with no loop, no `ORDER BY` and no cursor. The scan job also has no `attempts`.
**Why it matters**: AC-5 says batches of 100. With more than 100 expirations, or a backlog after downtime, the surplus misses the GDPR deadline.
**Suggested fix**: Loop with a keyset cursor (`ORDER BY id`) until a batch returns fewer than 100 rows. Use `addBulk`. Give the scan job `attempts` and backoff.

### 🟠 Fail open tombstone check can resurrect a purged user, and the resurrected row is never purged, `apps/api/src/auth/active-user.guard.ts:50-75`
**Problem**: If the Redis `GET` for `purged_user:` throws or times out, the guard only logs a warning, then lazily inserts a `public.users` row for a user whose auth and data rows are already gone. A JWT stays valid for up to 600s.
**Why it matters**: This breaks GDPR erasure. The new row has `deleted_at = NULL`, so the purge scan never selects it. It is a permanent PII orphan.
**Suggested fix**: Remember when the tombstone check failed. Allow a request only when a `public.users` row already exists (SELECT first). Never lazily insert in that case; return 503.

### 🟠 Erasure order leaves partial state and the purge never re-verifies eligibility, `account-purge.processor.ts:95-120`
**Problem**: `deleteAuthUser`, then the tombstone, then the conditional DB delete, with no eligibility re-check first.
**Why it matters**: The irreversible auth delete is unguarded. It is safe only because the scanner currently filters correctly. Any other caller is dangerous.
**Suggested fix**: `SELECT ... WHERE deleted_at IS NOT NULL AND purge_after <= now()` first and skip if not eligible. Only then delete the auth user and set the tombstone.

## Minor

- 🟡 `ActiveUserGuard` runs `INSERT ... ON CONFLICT DO NOTHING` then `SELECT` on every request (two round trips). SELECT first, INSERT only when missing. Latency cost, not a correctness bug. (`active-user.guard.ts:68-90`)
- 🟡 `updateProfile` and `scheduleSoftDelete` return success and audit log even when the guarded UPDATE matched 0 rows. Throw 403 `ACCOUNT_SCHEDULED_FOR_DELETION` on 0 rows; re-read on the delete path and skip the log. (`account.service.ts:46-64, 82-109`)
- 🟡 Misconfiguration and JWKS outages are reported as 401. Return 503 or 500 for non verification failures. (`supabase-jwt.guard.ts:29-35, 88-96`)
- 🟡 A Redis outage adds up to about 6s per request (tombstone `GET` plus throttler storage, each hitting the 3s `commandTimeout`) before failing open. Consider a circuit breaker.
- 🟡 The recovery gate renders `children` while `/v1/me` loads, so children can fire API calls that return 403. The `["me"]` cache is not scoped by `userId`, and `getUser()` is called twice on `/account`. (`app-shell.tsx:51-54`)
- 🟡 The account form resets on every refetch, `REGION_OPTIONS` is about 17 codes while the API accepts any `^[A-Z]{2}$`, and sign out handlers lack `try/catch`. (`account-settings.tsx:54-59`)
- 🟡 `supabase.auth.getUser()` in middleware has no `try/catch`, so a throw returns 500 on every route. (`middleware.ts:62-64`)
- 🟡 Account deletion needs no recent re-authentication. The 30 day restore window mitigates it; note for the roadmap.
- 🟡 `supabase/config.toml` leaves `signing_keys_path` commented out, but AC-7 says to uncomment it. Likely a deliberate fix; amend the spec so `/check verify` does not flag it.

## Nits

- ⚪ Sign up error copy ("Try signing in if you already have one") aids email enumeration. The spec only forbids this for sign in and forgot password.
- ⚪ The `"Bearer "` prefix match is case sensitive (RFC 7235 says scheme names are case insensitive).
- ⚪ Use `instanceof ThrottlerException` instead of duck typing `getStatus() === 429`.
- ⚪ `jobId` contains colons; hyphens are safer for future BullMQ versions.
- ⚪ The `email_not_confirmed` message is distinct from the generic one, but it appears only after the password is verified, so there is no enumeration risk.
- ⚪ Form inputs lack `aria-invalid` and `aria-describedby`. Errors do use `role="alert"`.

## Strengths

- JWT pinning is correct: `algorithms: ["ES256"]`, issuer and audience checked, `sub` UUID validated, `email` required.
- The soft delete and purge SQL guards are complementary (restore needs `purge_after > now()`, purge needs `<= now()`, both use DB time), so restore and purge cannot interleave on one row.
- `getSafeRedirectPath` rejects `//`, backslashes and control characters, and the middleware copies cookies onto redirect responses.
- `SUPABASE_SERVICE_ROLE_KEY` is confined to `SupabaseAdminService`, audit logs carry no emails or tokens, and pino redacts `authorization` and `cookie`.
- Per handler throttling keeps the `DELETE` and `restore` hourly counters separate from the global 120 per minute.

## Test coverage

`TESTS = none-by-design`. `/check verify` should exercise:
1. `PATCH /v1/me` with `{"region": null}` and `{"region": "usa"}`.
2. The `/auth/callback` failure redirect.
3. The scan with more than 100 expired rows.
4. `ActiveUserGuard` with Redis unavailable and a purged user's JWT.

## Agreement with first review

**Confirmed independently**: callback and confirm redirects (Major), purge scan limited to 100 (Major), fail open tombstone resurrection (Major, and the resurrected row is permanent), `purgeAfter` eligibility re-check (rated Minor first, Major here), 0 row update success (Minor), `["me"]` not scoped by user (Minor), account form reset and partial region list (Minor), middleware `try/catch` (Minor).

**Disputed**: `ActiveUserGuard` double round trip is rated Major in the first review and Minor here (latency only). The first review's "AppShell does not react to 403" finding does not apply as written, because `GET /v1/me` is `@AllowSoftDeleted()` and never returns that 403; the real gap is up to 60s of cross tab staleness (Nit).

**New in this review**: JWKS and misconfiguration reported as 401, Redis outage latency, recovery gate rendering children while loading, no recent re-auth on delete, sign up enumeration copy, case sensitive Bearer match, missing `aria-invalid`.

The reviewer asked to check that the first report lists the `region: null` finding in its body. It does (see Major, third item of that file).
</Content>
<Overwrite>true</Overwrite>
</invoke>
