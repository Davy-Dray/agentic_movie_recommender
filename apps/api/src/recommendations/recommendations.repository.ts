import {
  and,
  asc,
  type BackgroundJob,
  type BackgroundJobResultSummary,
  type DbConnection,
  desc,
  eq,
  type Genre,
  inArray,
  type Movie,
  schema,
  sql,
} from "@movie-app/db";
import { Inject, Injectable } from "@nestjs/common";
import { DB_CONNECTION } from "../infrastructure/database/database.module";
import {
  DAILY_REFRESH_LIMIT,
  MAX_TASTE_SIGNALS_IN_PROMPT,
  MIN_ONBOARDING_NON_SKIP_SWIPES,
  RECENT_FAILED_JOB_HOURS,
  SAFE_JOB_ERRORS,
  STALE_JOB_TIMEOUT_MINUTES,
} from "./recommendations.constants";

export type SwipeSentiment = "like" | "dislike" | "skip";

export interface LastSwipedMovieRow {
  movieId: string;
  title: string;
  posterPath: string | null;
  sentiment: SwipeSentiment;
}

export interface UserSwipeSummary {
  swipedMovieIds: Set<string>;
  nonSkipCount: number;
  totalSwiped: number;
  skippedCount: number;
  lastSwipedMovie: LastSwipedMovieRow | null;
}

export interface TriggerRefreshOutcome {
  status:
    | "ok"
    | "reused"
    | "user_inactive"
    | "min_swipes_not_met"
    | "no_taste_signals"
    | "quota_exceeded";
  job?: BackgroundJob;
  onboardingCompletedAt?: Date | null;
  refreshesRemainingToday?: number;
}

export interface HydratedRecommendationRow {
  id: string;
  rank: number;
  reason: string;
  generatedAt: Date;
  movie: Movie;
  genres: Genre[];
  libraryStatus: "watchlist" | null;
}

export interface UserTastePromptItem {
  title: string;
  releaseYear: number | null;
  genres: string[];
  directors: string[];
  ratingLabel?: string;
}

export interface WorkerTasteContext {
  region: string;
  liked: UserTastePromptItem[];
  disliked: UserTastePromptItem[];
  dismissed: UserTastePromptItem[];
  excludedMovieIds: Set<string>;
  excludedTitles: string[];
}

@Injectable()
export class RecommendationsRepository {
  constructor(@Inject(DB_CONNECTION) private readonly dbConn: DbConnection) {}

  async getUserOnboardingTimestamp(userId: string): Promise<Date | null> {
    const [row] = await this.dbConn.db
      .select({ onboardingCompletedAt: schema.users.onboardingCompletedAt })
      .from(schema.users)
      .where(eq(schema.users.id, userId))
      .limit(1);
    return row?.onboardingCompletedAt ?? null;
  }

  async getUserSwipeSummary(userId: string): Promise<UserSwipeSummary> {
    const rows = await this.dbConn.db
      .select({
        movieId: schema.userTasteSignals.movieId,
        sentiment: schema.userTasteSignals.sentiment,
        updatedAt: schema.userTasteSignals.updatedAt,
        title: schema.movies.title,
        posterPath: schema.movies.posterPath,
      })
      .from(schema.userTasteSignals)
      .innerJoin(schema.movies, eq(schema.userTasteSignals.movieId, schema.movies.id))
      .where(
        and(
          eq(schema.userTasteSignals.userId, userId),
          eq(schema.userTasteSignals.source, "swipe"),
        ),
      )
      .orderBy(desc(schema.userTasteSignals.updatedAt));

    const swipedMovieIds = new Set<string>();
    let nonSkipCount = 0;
    let skippedCount = 0;

    for (const row of rows) {
      swipedMovieIds.add(row.movieId);
      if (row.sentiment === "like" || row.sentiment === "dislike") {
        nonSkipCount += 1;
      } else if (row.sentiment === "skip") {
        skippedCount += 1;
      }
    }

    const latest = rows[0];
    const lastSwipedMovie: LastSwipedMovieRow | null = latest?.sentiment
      ? {
          movieId: latest.movieId,
          title: latest.title,
          posterPath: latest.posterPath,
          sentiment: latest.sentiment,
        }
      : null;

    return {
      swipedMovieIds,
      nonSkipCount,
      totalSwiped: rows.length,
      skippedCount,
      lastSwipedMovie,
    };
  }

  async upsertSwipe(userId: string, movieId: string, sentiment: SwipeSentiment): Promise<boolean> {
    const [movie] = await this.dbConn.db
      .select({ id: schema.movies.id })
      .from(schema.movies)
      .where(eq(schema.movies.id, movieId))
      .limit(1);
    if (!movie) {
      return false;
    }

    const now = new Date();
    await this.dbConn.db
      .insert(schema.userTasteSignals)
      .values({
        userId,
        movieId,
        source: "swipe",
        sentiment,
        rating: null,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [
          schema.userTasteSignals.userId,
          schema.userTasteSignals.movieId,
          schema.userTasteSignals.source,
        ],
        set: {
          sentiment,
          rating: null,
          updatedAt: now,
        },
      });

    return true;
  }

  async deleteSwipe(userId: string, movieId: string): Promise<boolean> {
    const deleted = await this.dbConn.db
      .delete(schema.userTasteSignals)
      .where(
        and(
          eq(schema.userTasteSignals.userId, userId),
          eq(schema.userTasteSignals.movieId, movieId),
          eq(schema.userTasteSignals.source, "swipe"),
        ),
      )
      .returning({ id: schema.userTasteSignals.id });
    return deleted.length > 0;
  }

  async resetSkippedSwipes(userId: string): Promise<number> {
    const deleted = await this.dbConn.db
      .delete(schema.userTasteSignals)
      .where(
        and(
          eq(schema.userTasteSignals.userId, userId),
          eq(schema.userTasteSignals.source, "swipe"),
          eq(schema.userTasteSignals.sentiment, "skip"),
        ),
      )
      .returning({ id: schema.userTasteSignals.id });
    return deleted.length;
  }

  async triggerRecommendationRefresh(
    userId: string,
    mode: "onboarding" | "refresh",
  ): Promise<TriggerRefreshOutcome> {
    return this.dbConn.db.transaction(async (tx) => {
      // Lock the user row to serialize concurrent onboarding/refresh triggers per user
      const lockedUsers = await tx.execute<{
        id: string;
        onboarding_completed_at: Date | string | null;
      }>(
        sql`SELECT id, onboarding_completed_at FROM public.users WHERE id = ${userId} AND deleted_at IS NULL FOR UPDATE`,
      );
      const lockedUser = lockedUsers[0];
      if (!lockedUser) {
        return { status: "user_inactive" };
      }

      const now = new Date();
      const staleCutoff = new Date(now.getTime() - STALE_JOB_TIMEOUT_MINUTES * 60 * 1000);

      // Auto-fail stale queued/running jobs older than 5 minutes so users are never locked out
      await tx
        .update(schema.backgroundJobs)
        .set({
          status: "failed",
          errorMessage: SAFE_JOB_ERRORS.STALE_TIMEOUT,
          completedAt: now,
          updatedAt: now,
        })
        .where(
          sql`${schema.backgroundJobs.userId} = ${userId}
              AND ${schema.backgroundJobs.type} = 'recommendation_refresh'
              AND ${schema.backgroundJobs.status} IN ('queued', 'running')
              AND ${schema.backgroundJobs.updatedAt} < ${staleCutoff.toISOString()}::timestamptz`,
        );

      // Verify minimum taste signals
      if (mode === "onboarding") {
        const [counts] = await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(schema.userTasteSignals)
          .where(
            sql`${schema.userTasteSignals.userId} = ${userId}
                AND ${schema.userTasteSignals.source} = 'swipe'
                AND ${schema.userTasteSignals.sentiment} IN ('like', 'dislike')`,
          );
        if ((counts?.count ?? 0) < MIN_ONBOARDING_NON_SKIP_SWIPES) {
          return { status: "min_swipes_not_met" };
        }
      } else {
        const [counts] = await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(schema.userTasteSignals)
          .where(
            sql`${schema.userTasteSignals.userId} = ${userId}
                AND (${schema.userTasteSignals.sentiment} IN ('like', 'dislike') OR ${schema.userTasteSignals.rating} IS NOT NULL)`,
          );
        if ((counts?.count ?? 0) < 1) {
          return { status: "no_taste_signals" };
        }
      }

      // Count today's non-failed refreshes (UTC day)
      const [quotaRow] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(schema.backgroundJobs)
        .where(
          sql`${schema.backgroundJobs.userId} = ${userId}
              AND ${schema.backgroundJobs.type} = 'recommendation_refresh'
              AND ${schema.backgroundJobs.status} <> 'failed'
              AND ${schema.backgroundJobs.createdAt} >= date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'`,
        );
      const usedToday = quotaRow?.count ?? 0;

      // Deduplicate against an already queued/running job before checking quota
      const [activeJob] = await tx
        .select()
        .from(schema.backgroundJobs)
        .where(
          sql`${schema.backgroundJobs.userId} = ${userId}
              AND ${schema.backgroundJobs.type} = 'recommendation_refresh'
              AND ${schema.backgroundJobs.status} IN ('queued', 'running')`,
        )
        .orderBy(desc(schema.backgroundJobs.createdAt))
        .limit(1);

      let onboardingCompletedAt: Date | null = lockedUser.onboarding_completed_at
        ? new Date(lockedUser.onboarding_completed_at)
        : null;

      if (activeJob) {
        if (mode === "onboarding" && !onboardingCompletedAt) {
          onboardingCompletedAt = now;
          await tx
            .update(schema.users)
            .set({ onboardingCompletedAt: now, updatedAt: now })
            .where(eq(schema.users.id, userId));
        }
        return {
          status: "reused",
          job: activeJob,
          onboardingCompletedAt,
          refreshesRemainingToday: Math.max(0, DAILY_REFRESH_LIMIT - usedToday),
        };
      }

      if (usedToday >= DAILY_REFRESH_LIMIT) {
        return { status: "quota_exceeded", refreshesRemainingToday: 0 };
      }

      if (mode === "onboarding" && !onboardingCompletedAt) {
        onboardingCompletedAt = now;
        await tx
          .update(schema.users)
          .set({ onboardingCompletedAt: now, updatedAt: now })
          .where(eq(schema.users.id, userId));
      }

      const [newJob] = await tx
        .insert(schema.backgroundJobs)
        .values({
          userId,
          type: "recommendation_refresh",
          status: "queued",
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      if (!newJob) {
        throw new Error("Failed to insert recommendation_refresh background job");
      }

      return {
        status: "ok",
        job: newJob,
        onboardingCompletedAt,
        refreshesRemainingToday: Math.max(0, DAILY_REFRESH_LIMIT - (usedToday + 1)),
      };
    });
  }

  async attachBullmqJobId(jobId: string, bullmqJobId: string): Promise<void> {
    await this.dbConn.db
      .update(schema.backgroundJobs)
      .set({ bullmqJobId, updatedAt: new Date() })
      .where(eq(schema.backgroundJobs.id, jobId));
  }

  async markJobFailed(jobId: string, errorMessage: string): Promise<void> {
    const now = new Date();
    await this.dbConn.db
      .update(schema.backgroundJobs)
      .set({
        status: "failed",
        errorMessage,
        completedAt: now,
        updatedAt: now,
      })
      .where(eq(schema.backgroundJobs.id, jobId));
  }

  async claimQueuedJob(jobId: string): Promise<BackgroundJob | null> {
    const now = new Date();
    const [claimed] = await this.dbConn.db
      .update(schema.backgroundJobs)
      .set({
        status: "running",
        startedAt: now,
        updatedAt: now,
        progress: { type: "recommendation_refresh", stage: "profiling" },
      })
      .where(and(eq(schema.backgroundJobs.id, jobId), eq(schema.backgroundJobs.status, "queued")))
      .returning();
    return claimed ?? null;
  }

  async updateJobStage(
    jobId: string,
    stage: "profiling" | "generating" | "resolving" | "saving",
  ): Promise<void> {
    await this.dbConn.db
      .update(schema.backgroundJobs)
      .set({
        progress: { type: "recommendation_refresh", stage },
        updatedAt: new Date(),
      })
      .where(eq(schema.backgroundJobs.id, jobId));
  }

  async completeJobAndReplaceRecommendations(
    jobId: string,
    userId: string,
    picks: Array<{ movieId: string; rank: number; reason: string; model: string }>,
    summary: Extract<BackgroundJobResultSummary, { type: "recommendation_refresh" }>,
  ): Promise<void> {
    const now = new Date();
    await this.dbConn.db.transaction(async (tx) => {
      await tx
        .delete(schema.userRecommendations)
        .where(eq(schema.userRecommendations.userId, userId));

      if (picks.length > 0) {
        await tx.insert(schema.userRecommendations).values(
          picks.map((pick) => ({
            userId,
            movieId: pick.movieId,
            rank: pick.rank,
            reason: pick.reason,
            model: pick.model,
            generatedAt: now,
            updatedAt: now,
          })),
        );
      }

      await tx
        .update(schema.backgroundJobs)
        .set({
          status: "completed",
          resultSummary: summary,
          errorMessage: null,
          completedAt: now,
          updatedAt: now,
        })
        .where(eq(schema.backgroundJobs.id, jobId));
    });
  }

  async getOwnedJob(userId: string, jobId: string): Promise<BackgroundJob | null> {
    const [job] = await this.dbConn.db
      .select()
      .from(schema.backgroundJobs)
      .where(and(eq(schema.backgroundJobs.id, jobId), eq(schema.backgroundJobs.userId, userId)))
      .limit(1);
    return job ?? null;
  }

  async getFeedState(userId: string): Promise<{
    items: HydratedRecommendationRow[];
    totalGeneratedCount: number;
    activeJob: BackgroundJob | null;
    latestFailedJob: BackgroundJob | null;
    refreshesRemainingToday: number;
  }> {
    const now = new Date();
    const staleCutoff = new Date(now.getTime() - STALE_JOB_TIMEOUT_MINUTES * 60 * 1000);
    const recentFailCutoff = new Date(now.getTime() - RECENT_FAILED_JOB_HOURS * 60 * 60 * 1000);

    const [recRows, recentJobs, quotaRow] = await Promise.all([
      this.dbConn.db
        .select({
          rec: schema.userRecommendations,
          movie: schema.movies,
          libraryStatus: schema.userMovies.status,
        })
        .from(schema.userRecommendations)
        .innerJoin(schema.movies, eq(schema.userRecommendations.movieId, schema.movies.id))
        .leftJoin(
          schema.userMovies,
          and(
            eq(schema.userMovies.userId, userId),
            eq(schema.userMovies.movieId, schema.userRecommendations.movieId),
          ),
        )
        .where(eq(schema.userRecommendations.userId, userId))
        .orderBy(asc(schema.userRecommendations.rank)),
      this.dbConn.db
        .select()
        .from(schema.backgroundJobs)
        .where(
          and(
            eq(schema.backgroundJobs.userId, userId),
            eq(schema.backgroundJobs.type, "recommendation_refresh"),
          ),
        )
        .orderBy(desc(schema.backgroundJobs.createdAt))
        .limit(5),
      this.dbConn.db
        .select({ count: sql<number>`count(*)::int` })
        .from(schema.backgroundJobs)
        .where(
          sql`${schema.backgroundJobs.userId} = ${userId}
              AND ${schema.backgroundJobs.type} = 'recommendation_refresh'
              AND ${schema.backgroundJobs.status} <> 'failed'
              AND ${schema.backgroundJobs.createdAt} >= date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'`,
        ),
    ]);

    const totalGeneratedCount = recRows.length;
    const visibleRecRows = recRows.filter(
      (row) => row.libraryStatus !== "watched" && row.libraryStatus !== "dismissed",
    );

    let genresByMovieId = new Map<string, Genre[]>();
    if (visibleRecRows.length > 0) {
      const movieIds = visibleRecRows.map((r) => r.movie.id);
      const joinRows = await this.dbConn.db
        .select({
          movieId: schema.movieGenres.movieId,
          genre: schema.genres,
        })
        .from(schema.movieGenres)
        .innerJoin(schema.genres, eq(schema.movieGenres.genreId, schema.genres.id))
        .where(inArray(schema.movieGenres.movieId, movieIds))
        .orderBy(asc(schema.genres.name));

      genresByMovieId = new Map<string, Genre[]>();
      for (const row of joinRows) {
        const list = genresByMovieId.get(row.movieId);
        if (list) {
          list.push(row.genre);
        } else {
          genresByMovieId.set(row.movieId, [row.genre]);
        }
      }
    }

    const items: HydratedRecommendationRow[] = visibleRecRows.map((row) => ({
      id: row.rec.id,
      rank: row.rec.rank,
      reason: row.rec.reason,
      generatedAt: row.rec.generatedAt,
      movie: row.movie,
      genres: genresByMovieId.get(row.movie.id) ?? [],
      libraryStatus: row.libraryStatus === "watchlist" ? "watchlist" : null,
    }));

    const activeJob =
      recentJobs.find(
        (j) =>
          (j.status === "queued" || j.status === "running") &&
          j.updatedAt.getTime() >= staleCutoff.getTime(),
      ) ?? null;

    const latestJob = recentJobs[0] ?? null;
    const latestFailedJob =
      totalGeneratedCount === 0 &&
      !activeJob &&
      latestJob &&
      latestJob.status === "failed" &&
      latestJob.createdAt.getTime() >= recentFailCutoff.getTime()
        ? latestJob
        : null;

    const usedToday = quotaRow[0]?.count ?? 0;

    return {
      items,
      totalGeneratedCount,
      activeJob,
      latestFailedJob,
      refreshesRemainingToday: Math.max(0, DAILY_REFRESH_LIMIT - usedToday),
    };
  }

  async getUserTasteContextForWorker(userId: string): Promise<WorkerTasteContext | null> {
    const [user] = await this.dbConn.db
      .select({ region: schema.users.region })
      .from(schema.users)
      .where(sql`${schema.users.id} = ${userId} AND ${schema.users.deletedAt} IS NULL`)
      .limit(1);
    if (!user) {
      return null;
    }

    const [signals, libraryRows] = await Promise.all([
      this.dbConn.db
        .select({
          movieId: schema.userTasteSignals.movieId,
          source: schema.userTasteSignals.source,
          sentiment: schema.userTasteSignals.sentiment,
          rating: schema.userTasteSignals.rating,
          updatedAt: schema.userTasteSignals.updatedAt,
          title: schema.movies.title,
          releaseYear: schema.movies.releaseYear,
          credits: schema.movies.credits,
        })
        .from(schema.userTasteSignals)
        .innerJoin(schema.movies, eq(schema.userTasteSignals.movieId, schema.movies.id))
        .where(eq(schema.userTasteSignals.userId, userId))
        .orderBy(desc(schema.userTasteSignals.updatedAt)),
      this.dbConn.db
        .select({
          movieId: schema.userMovies.movieId,
          status: schema.userMovies.status,
          updatedAt: schema.userMovies.updatedAt,
          title: schema.movies.title,
          releaseYear: schema.movies.releaseYear,
          credits: schema.movies.credits,
        })
        .from(schema.userMovies)
        .innerJoin(schema.movies, eq(schema.userMovies.movieId, schema.movies.id))
        .where(
          sql`${schema.userMovies.userId} = ${userId} AND ${schema.userMovies.status} IN ('watched', 'dismissed')`,
        )
        .orderBy(desc(schema.userMovies.updatedAt)),
    ]);

    const excludedMovieIds = new Set<string>();
    const excludedTitleSet = new Set<string>();
    const dismissedMovieIds = new Set<string>();
    const dismissedRows: typeof libraryRows = [];

    // Prioritize libraryRows (dismissed + recent watched) ahead of older taste signals
    // so large imports never truncate dismissed films from the 120 title exclusion slice.
    for (const row of libraryRows) {
      excludedMovieIds.add(row.movieId);
      excludedTitleSet.add(row.releaseYear ? `${row.title} (${row.releaseYear})` : row.title);
      if (row.status === "dismissed") {
        dismissedMovieIds.add(row.movieId);
        if (dismissedRows.length < 15) {
          dismissedRows.push(row);
        }
      }
    }
    for (const row of signals) {
      excludedMovieIds.add(row.movieId);
      excludedTitleSet.add(row.releaseYear ? `${row.title} (${row.releaseYear})` : row.title);
    }

    // Deduplicate signals per movie_id: explicit rating (manual/letterboxd) overrides swipe
    const dedupedByMovie = new Map<string, (typeof signals)[number]>();
    for (const sig of signals) {
      const existing = dedupedByMovie.get(sig.movieId);
      if (!existing) {
        dedupedByMovie.set(sig.movieId, sig);
      } else if (existing.source === "swipe" && sig.source !== "swipe") {
        dedupedByMovie.set(sig.movieId, sig);
      }
    }

    const activeSignals = [...dedupedByMovie.values()]
      .filter((s) => s.sentiment === "like" || s.sentiment === "dislike" || s.rating !== null)
      .slice(0, MAX_TASTE_SIGNALS_IN_PROMPT);

    const movieIdsToHydrate = [
      ...new Set([...activeSignals.map((s) => s.movieId), ...dismissedRows.map((d) => d.movieId)]),
    ];
    const genreMap = new Map<string, string[]>();
    if (movieIdsToHydrate.length > 0) {
      const genreRows = await this.dbConn.db
        .select({
          movieId: schema.movieGenres.movieId,
          name: schema.genres.name,
        })
        .from(schema.movieGenres)
        .innerJoin(schema.genres, eq(schema.movieGenres.genreId, schema.genres.id))
        .where(inArray(schema.movieGenres.movieId, movieIdsToHydrate));
      for (const row of genreRows) {
        const list = genreMap.get(row.movieId);
        if (list) {
          list.push(row.name);
        } else {
          genreMap.set(row.movieId, [row.name]);
        }
      }
    }

    const liked: UserTastePromptItem[] = [];
    const disliked: UserTastePromptItem[] = [];

    for (const sig of activeSignals) {
      const item: UserTastePromptItem = {
        title: sig.title,
        releaseYear: sig.releaseYear,
        genres: genreMap.get(sig.movieId) ?? [],
        directors: (sig.credits?.directors ?? []).map((d) => d.name),
      };

      if (sig.rating !== null) {
        item.ratingLabel = `${sig.rating}/5`;
        if (sig.rating >= 3.5) {
          if (!dismissedMovieIds.has(sig.movieId)) {
            liked.push(item);
          }
        } else if (sig.rating <= 2.5) {
          disliked.push(item);
        }
      } else if (sig.sentiment === "like") {
        if (!dismissedMovieIds.has(sig.movieId)) {
          liked.push(item);
        }
      } else if (sig.sentiment === "dislike") {
        disliked.push(item);
      }
    }

    const dismissed: UserTastePromptItem[] = dismissedRows.map((row) => ({
      title: row.title,
      releaseYear: row.releaseYear,
      genres: genreMap.get(row.movieId) ?? [],
      directors: (row.credits?.directors ?? []).map((d) => d.name),
    }));

    return {
      region: user.region,
      liked,
      disliked,
      dismissed,
      excludedMovieIds,
      excludedTitles: [...excludedTitleSet].slice(0, 120),
    };
  }
}
