# 0008. Rationale: Watchlist, watched, and dismiss actions

## Context

Signed in users can now complete swipe onboarding, import their Letterboxd ratings, and browse a personalized recommendation feed on `/`. However, the feed is currently read only: users cannot bookmark a pick for tonight, mark a film they have already seen, or hide a film they have no interest in, and the `/watchlist` navigation link in `AppShell` has no page yet.

Spec 0002 already provisioned `public.user_movies` (`user_id`, `movie_id`, `status` enum of `watchlist`, `watched`, `dismissed`, plus a unique index on `(user_id, movie_id)` and a composite index on `(user_id, status, updated_at DESC)`). Spec 0003 already built the three action buttons (`Bookmark`, `Check`, `X`) into `MovieCard`, and Spec 0006's worker already excludes `watched` and `dismissed` films from new refreshes. What remains undecided is the API route structure, how feed filtering interacts with Undo and Restore, how dismissed films influence future AI recommendations, and how the `/watchlist` page organizes all three library states.

## Options considered

### Option 1: Dedicated `/v1/library/movies` API with read time feed filtering and a three tab `/watchlist` view

Expose a single `LibraryModule` under `/v1/library/movies` (`GET` list with `status`, `sort`, `limit`, `offset`, and live tab counts; `PUT /:movieId`; `DELETE /:movieId`), keep `user_recommendations` rows intact while filtering out `watched` and `dismissed` via `LEFT JOIN` in `GET /v1/recommendations`, pass up to 15 recent `dismissed` titles as soft negative cues to Gemini without touching `user_taste_signals`, and ship `/watchlist` with Watchlist, Watched, and Dismissed tabs.

**Pros**:
- Undo on `/` and Restore on `/watchlist` immediately recover the movie with its original AI reason and rank because `user_recommendations` is never destructively deleted.
- Keeps `user_taste_signals` strictly reserved for explicit taste inputs (swipes and ratings) while still letting dismissals steer future AI picks away from unwanted vibes.
- Clean REST resource (`/v1/library/movies/:movieId`) that Feature 10 (Movie detail page) and Feature 11 (Vibe search) can call directly.

**Cons**:
- `GET /v1/recommendations` performs one extra `LEFT JOIN` against `user_movies` (cheap due to the `(user_id, movie_id)` unique index).
- Visible feed length shrinks as users clear picks until they trigger a refresh.

### Option 2: Destructive delete from `user_recommendations` on watched or dismissed, and Watchlist only page

Delete the row from `user_recommendations` when a user marks a pick `watched` or `dismissed`, and build `/watchlist` as a single Watchlist only list without Watched or Dismissed tabs.

**Pros**:
- Slightly simpler `GET /v1/recommendations` query (only needs `LEFT JOIN` for `watchlist` badge, not filtering).
- Smaller initial UI surface on `/watchlist`.

**Cons**:
- Clicking Undo after an accidental tap cannot restore the original AI reason or feed rank without adding extra client side re-insert endpoints.
- Users have no way to view or un-dismiss a film they dismissed by mistake, or to review films they marked watched.

### Option 3: Write a `swipe` `dislike` row into `user_taste_signals` on every dismiss

In addition to `user_movies.status = 'dismissed'`, insert a `source = 'swipe', sentiment = 'dislike'` row into `user_taste_signals` so the AI treats dismissed picks identically to disliked films.

**Pros**:
- Reuses the existing `disliked` prompt list with no worker query changes.

**Cons**:
- Conflates "not in the mood for this pick" with "I watched and disliked this film", polluting onboarding swipe counts and undo history.
- Restoring a dismissed film would require tricky cross table cleanup in `user_taste_signals`.

## Rationale

Option 1 best fits Reel's data model and user experience. Keeping `user_recommendations` intact and filtering through `user_movies` via the existing `(user_id, movie_id)` unique index adds negligible query cost on Postgres while making optimistic Undo and Restore completely lossless. Passing recent `dismissed` films as a separate soft negative section in the Gemini prompt gives users smarter future picks without corrupting `user_taste_signals` or onboarding swipe state. Finally, exposing Watchlist, Watched, and Dismissed tabs on `/watchlist` with deterministic sort and offset pagination completes the feedback loop so every action taken on a card is visible, reversible, and easy to manage on mobile and desktop.
