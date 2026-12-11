# Web App (`apps/web`)

## Overview

Next.js 15 App Router web frontend deployed to Vercel (`fra1`). Handles public SEO pages, signed in recommendation feeds, Supabase SSR auth callbacks, and typed API requests through `@movie-app/api-client`.

## Key files

| File | Owns |
|---|---|
| `next.config.ts` | Next.js config (`images: { unoptimized: true }` for TMDB CDN paths) |
| `src/middleware.ts` | Refreshes Supabase SSR auth cookies via `supabase.auth.getUser()` |
| `src/app/auth/callback/route.ts` | OAuth code exchange (`exchangeCodeForSession`) with validated `next` redirect |
| `src/app/auth/confirm/route.ts` | Email OTP verification (`verifyOtp`) with validated `next` redirect |
| `src/lib/auth/safe-redirect.ts` | Same origin redirect validation blocking open redirects |
| `src/lib/api.ts` | Public and authenticated `@movie-app/api-client` helpers |

## Commands

```bash
pnpm --filter @movie-app/web dev
pnpm --filter @movie-app/web build
pnpm --filter @movie-app/web typecheck
```

## Conventions

- Inherits root `AGENTS.md` rules (Clean Architecture boundaries, folder by feature, named exports except where Next.js requires default exports, WCAG AA accessibility).
- Use `@supabase/ssr` only for auth sessions and cookies; never query application tables directly from the web app.
- Use `createPublicClient()` for cached public SEO pages and `createAuthedClient()` with TanStack Query for signed in flows.
- Never place `SUPABASE_SERVICE_ROLE_KEY` or other server secrets in `apps/web`.

## Gotchas

- `vercel.json` pins serverless functions to `fra1` (Frankfurt) next to Supabase Postgres.
- Vercel builds `apps/web` from the committed `packages/api-client/src/schema.d.ts` without running `api#openapi`.

## Agent skills

- [vercel-react-best-practices](../../.agents/skills/vercel-react-best-practices/): `vercel-labs/agent-skills`, React and Next.js performance and App Router patterns
- [tanstack-query](../../.agents/skills/tanstack-query/): `tanstack-skills/tanstack-skills`, TanStack Query caching, mutations, and server state
- [sentry-nextjs-sdk](../../.agents/skills/sentry-nextjs-sdk/): `getsentry/sentry-agent-skills`, Next.js error monitoring and tracing (wired in feature 14)

## Related specs

- [0001. Stack and architecture](../../docs/specs/0001-stack-architecture/index.md)

_Drafted by /audit from the repo, worth a quick human pass. Edit freely: once a line stops matching this draft, later runs treat it as curated and will flag rather than overwrite it._
