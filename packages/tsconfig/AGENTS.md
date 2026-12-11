# TypeScript Configs (`packages/tsconfig`)

## Overview

Shared strict TypeScript base configurations extended by every app and package in the monorepo.

## Key files

| File | Owns |
|---|---|
| `base.json` | Shared strict compiler flags (`strict: true`, `noUncheckedIndexedAccess: true`) |
| `library.json` | Settings for shared packages (`packages/db`, `packages/api-client`) |
| `nestjs.json` | CommonJS and decorator metadata settings for `apps/api` |
| `nextjs.json` | Next.js App Router and JSX settings for `apps/web` |

## Conventions

- Keep strictness flags centralized in `base.json`; avoid weakening strict flags in individual workspace `tsconfig.json` files.

## Related specs

- [0001. Stack and architecture](../../docs/specs/0001-stack-architecture/index.md)

_Drafted by /audit from the repo, worth a quick human pass. Edit freely: once a line stops matching this draft, later runs treat it as curated and will flag rather than overwrite it._
