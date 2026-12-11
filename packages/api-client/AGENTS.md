# API Client Package (`packages/api-client`)

## Overview

Typed REST client generated from `apps/api/openapi.json` using `openapi-typescript`, `openapi-fetch`, and `openapi-react-query`. Consumed by `apps/web` (and reusable by a future mobile client).

## Key files

| File | Owns |
|---|---|
| `src/schema.d.ts` | Generated OpenAPI TypeScript definitions (never edit by hand) |
| `src/index.ts` | `createPublicClient`, `createAuthedClient`, and `createApiQueryClient` factories |

## Commands

```bash
pnpm --filter @movie-app/api-client generate
pnpm --filter @movie-app/api-client build
pnpm --filter @movie-app/api-client typecheck
```

## Conventions

- Inherits root `AGENTS.md` rules (strict TypeScript, named exports only).
- Regenerate via `pnpm openapi:generate` from the repo root whenever `apps/api` routes or DTOs change, and commit the updated `src/schema.d.ts`.

## Gotchas

- `src/index.ts` builds against `ES2023` without DOM lib types; use `ClientOptions["fetch"]` from `openapi-fetch` rather than `typeof globalThis.fetch`.
- CI runs `pnpm openapi:check` and fails if `apps/api/openapi.json` or `src/schema.d.ts` has uncommitted drift.

## Related specs

- [0001. Stack and architecture](../../docs/specs/0001-stack-architecture/index.md)

_Drafted by /audit from the repo, worth a quick human pass. Edit freely: once a line stops matching this draft, later runs treat it as curated and will flag rather than overwrite it._
