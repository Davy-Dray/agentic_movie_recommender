# Verify: data model · spec 0002 · updated 2026-12-11
_Steps derived from spec 0002 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

## Commands
- [x] `pnpm --filter @movie-app/db migrate` → applies `0000_enable_pgvector.sql` and `0001_initial_data_model.sql` cleanly on Postgres with `pgvector` in `extensions` → AC-1, AC-5
- [x] `pnpm --filter @movie-app/db check:rls` → reports 15 `public` tables with `relrowsecurity = true`, 0 PostgREST policies, and 0 unindexed FK columns → AC-2, AC-3
- [x] Insert invalid `users.region` (`'usa'`), `deleted_at` without `purge_after`, out of step `user_taste_signals.rating` (`5.5`, `1.3`), `swipe` without `sentiment`, `share_links` `vibe_search` without `vibe_search_id`, and cross user `share_links` → Postgres rejects every invalid write → AC-4
- [x] Insert a 768 dimension vector into `movie_embeddings` with `content_hash` and confirm `movie_embeddings_embedding_hnsw_idx` exists in `pg_indexes` → AC-5
- [x] Soft delete a user (`deleted_at`, `purge_after`), confirm active `share_links` join returns 0 rows, clear both timestamps to confirm recovery returns 1 row, then hard delete the user and confirm 0 leftover rows across all 7 user owned tables (`user_movies`, `user_taste_signals`, `user_recommendations`, `vibe_searches`, `vibe_search_results`, `share_links`, `background_jobs`) → AC-6
- [x] `pnpm check && pnpm -r typecheck && pnpm -r build` → passes with 0 errors and exports ESM/CJS/DTS from `@movie-app/db` root `"."` with `date` as `YYYY-MM-DD` string and `numeric` as `number` → AC-7

## Acceptance-criteria coverage
- AC-1 covered by migrate step · AC-2 covered by `check:rls` step · AC-3 covered by `check:rls` step · AC-4 covered by constraint rejection step · AC-5 covered by migrate and vector insert steps · AC-6 covered by soft delete and cascade purge step · AC-7 covered by lint, typecheck, and build step
