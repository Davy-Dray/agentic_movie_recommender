# 0010. Rationale: Natural language vibe search

## Context

Users can now seed their taste, browse a personalized feed on `/`, manage lists on `/watchlist`, and inspect full movie details on `/movies/[slug]`, while the `Vibe` navigation tab in `AppShell` has no page yet. The goal of Feature 11 is to let users describe a specific mood, setting, or feeling in natural language and get ranked movie recommendations with tailored reasons while keeping per query AI costs predictable.

Spec 0002 already provisioned `vibe_searches`, `vibe_search_results`, and `movie_embeddings`. Our local Postgres catalog currently holds roughly 450 seeded movies (with no embeddings populated yet), while `CatalogService.resolveMovieByTitleAndYear` can resolve any real film from TMDB on demand and cache it locally.

## Options considered

### Option 1: Synchronous Gemini Flash vibe generation with 24h Redis candidate caching and per user filtering

Call `@google/genai` `interactions.create` (`gemini-3.8-flash` with `gemini-3.5-flash-lite` fallback) synchronously on `POST /v1/vibes/search` to generate 16 ranked candidates with tailored reasons, resolve them in parallel batches of 5 against local Postgres then TMDB, cache the resolved pool in Redis for 24 hours by normalized prompt, filter out each caller's watched/dismissed movies per request, and enforce a 10 per day UTC quota on non cached AI calls.

**Pros**:
- Searches all of cinema immediately rather than being restricted to the 450 locally seeded films.
- Zero database migrations, zero embedding backfill jobs, and fast ~2 to 5 second synchronous UX (~20 ms on Redis cache hits).
- Keeps AI costs tightly bounded via 24 hour normalized prompt caching, 300 char prompt cap, `maxRetries: 0`, and a 10 per day UTC quota.

**Cons**:
- Cold uncached queries wait synchronously for Gemini plus any uncached TMDB lookups (2 to 5 seconds).
- Leaves `movie_embeddings` unused in the initial release.

### Option 2: Hybrid `pgvector` cosine retrieval over local `movie_embeddings` + Gemini reranking

Backfill `768` dimension `gemini-embedding-001` vectors for all local movies in `movie_embeddings`, embed the user's vibe query, fetch the top 25 nearest neighbors via HNSW cosine distance, and ask Gemini to rerank and explain them.

**Pros**:
- Exercises `pgvector` HNSW indexing directly and limits Gemini input to local catalog candidates.

**Cons**:
- Restricted to the ~450 seeded movies unless we first build a multi thousand film catalog + embedding backfill pipeline, causing niche mood queries to return poor matches.

### Option 3: Asynchronous BullMQ worker + polling (like recommendation refreshes)

Enqueue every vibe search onto a new BullMQ queue and poll `GET /v1/jobs/:jobId` from `/vibe`.

**Pros**:
- Decouples HTTP workers from 3 to 5 second external LLM calls.

**Cons**:
- Requires a database enum migration on `background_job_type`, adds polling latency and extra UI complexity for an interactive search box that already completes in a few seconds.

## Rationale

Option 1 gives users dramatically better movie matches on day one because Gemini can draw from all of cinema instead of only 450 seeded titles, while `CatalogService` automatically caches every newly discovered film into Postgres for future instant lookups. Pairing synchronous execution with 24 hour Redis caching of resolved candidate pools and a 10 per day UTC quota on non cached AI calls keeps costs predictable and makes starter vibe chips and repeat queries instant without adding a new queue or schema migration.
