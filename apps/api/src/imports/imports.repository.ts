import {
  and,
  type BackgroundJob,
  type BackgroundJobResultSummary,
  type DbConnection,
  desc,
  eq,
  schema,
  sql,
} from "@movie-app/db";
import { Inject, Injectable } from "@nestjs/common";
import { DB_CONNECTION } from "../infrastructure/database/database.module";
import {
  DAILY_IMPORT_LIMIT,
  MIN_MATCHED_FOR_AUTO_ONBOARDING,
  SAFE_IMPORT_ERRORS,
  STALE_IMPORT_TIMEOUT_MINUTES,
} from "./imports.constants";

export interface TriggerImportOutcome {
  status: "ok" | "reused" | "user_inactive" | "quota_exceeded";
  job?: BackgroundJob;
  importsRemainingToday: number;
}

export interface ImportedMovieSignalInput {
  movieId: string;
  rating: number;
  watchedOn: string | null;
}

@Injectable()
export class ImportsRepository {
  constructor(@Inject(DB_CONNECTION) private readonly dbConn: DbConnection) {}

  async triggerLetterboxdImport(userId: string): Promise<TriggerImportOutcome> {
    return this.dbConn.db.transaction(async (tx) => {
      const lockedUsers = await tx.execute<{ id: string }>(
        sql`SELECT id FROM public.users WHERE id = ${userId} AND deleted_at IS NULL FOR UPDATE`,
      );
      if (!lockedUsers[0]) {
        return { status: "user_inactive", importsRemainingToday: 0 };
      }

      const now = new Date();
      const staleCutoff = new Date(now.getTime() - STALE_IMPORT_TIMEOUT_MINUTES * 60 * 1000);

      await tx
        .update(schema.backgroundJobs)
        .set({
          status: "failed",
          errorMessage: SAFE_IMPORT_ERRORS.STALE_TIMEOUT,
          completedAt: now,
          updatedAt: now,
        })
        .where(
          sql`${schema.backgroundJobs.userId} = ${userId}
              AND ${schema.backgroundJobs.type} = 'letterboxd_import'
              AND ${schema.backgroundJobs.status} IN ('queued', 'running')
              AND ${schema.backgroundJobs.updatedAt} < ${staleCutoff.toISOString()}::timestamptz`,
        );

      const [quotaRow] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(schema.backgroundJobs)
        .where(
          sql`${schema.backgroundJobs.userId} = ${userId}
              AND ${schema.backgroundJobs.type} = 'letterboxd_import'
              AND ${schema.backgroundJobs.status} <> 'failed'
              AND ${schema.backgroundJobs.createdAt} >= date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'`,
        );
      const usedToday = quotaRow?.count ?? 0;

      const [activeJob] = await tx
        .select()
        .from(schema.backgroundJobs)
        .where(
          sql`${schema.backgroundJobs.userId} = ${userId}
              AND ${schema.backgroundJobs.type} = 'letterboxd_import'
              AND ${schema.backgroundJobs.status} IN ('queued', 'running')`,
        )
        .orderBy(desc(schema.backgroundJobs.createdAt))
        .limit(1);

      if (activeJob) {
        return {
          status: "reused",
          job: activeJob,
          importsRemainingToday: Math.max(0, DAILY_IMPORT_LIMIT - usedToday),
        };
      }

      if (usedToday >= DAILY_IMPORT_LIMIT) {
        return { status: "quota_exceeded", importsRemainingToday: 0 };
      }

      const [newJob] = await tx
        .insert(schema.backgroundJobs)
        .values({
          userId,
          type: "letterboxd_import",
          status: "queued",
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      if (!newJob) {
        throw new Error("Failed to insert letterboxd_import background job");
      }

      return {
        status: "ok",
        job: newJob,
        importsRemainingToday: Math.max(0, DAILY_IMPORT_LIMIT - (usedToday + 1)),
      };
    });
  }

  async getLatestImportState(userId: string): Promise<{
    job: BackgroundJob | null;
    importsRemainingToday: number;
  }> {
    const now = new Date();
    const staleCutoff = new Date(now.getTime() - STALE_IMPORT_TIMEOUT_MINUTES * 60 * 1000);

    // Auto-fail stale jobs here too so UI never gets stuck in zombie polling after a worker crash
    await this.dbConn.db
      .update(schema.backgroundJobs)
      .set({
        status: "failed",
        errorMessage: SAFE_IMPORT_ERRORS.STALE_TIMEOUT,
        completedAt: now,
        updatedAt: now,
      })
      .where(
        sql`${schema.backgroundJobs.userId} = ${userId}
            AND ${schema.backgroundJobs.type} = 'letterboxd_import'
            AND ${schema.backgroundJobs.status} IN ('queued', 'running')
            AND ${schema.backgroundJobs.updatedAt} < ${staleCutoff.toISOString()}::timestamptz`,
      );

    const [latestRows, quotaRows] = await Promise.all([
      this.dbConn.db
        .select()
        .from(schema.backgroundJobs)
        .where(
          and(
            eq(schema.backgroundJobs.userId, userId),
            eq(schema.backgroundJobs.type, "letterboxd_import"),
          ),
        )
        .orderBy(desc(schema.backgroundJobs.createdAt))
        .limit(1),
      this.dbConn.db
        .select({ count: sql<number>`count(*)::int` })
        .from(schema.backgroundJobs)
        .where(
          sql`${schema.backgroundJobs.userId} = ${userId}
              AND ${schema.backgroundJobs.type} = 'letterboxd_import'
              AND ${schema.backgroundJobs.status} <> 'failed'
              AND ${schema.backgroundJobs.createdAt} >= date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'`,
        ),
    ]);

    const usedToday = quotaRows[0]?.count ?? 0;
    return {
      job: latestRows[0] ?? null,
      importsRemainingToday: Math.max(0, DAILY_IMPORT_LIMIT - usedToday),
    };
  }

  async attachBullmqJobId(jobId: string, bullmqJobId: string): Promise<void> {
    await this.dbConn.db
      .update(schema.backgroundJobs)
      .set({ bullmqJobId, updatedAt: new Date() })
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
      })
      .where(and(eq(schema.backgroundJobs.id, jobId), eq(schema.backgroundJobs.status, "queued")))
      .returning();
    return claimed ?? null;
  }

  async getActiveUserRegion(userId: string): Promise<string | null> {
    const [row] = await this.dbConn.db
      .select({ region: schema.users.region })
      .from(schema.users)
      .where(sql`${schema.users.id} = ${userId} AND ${schema.users.deletedAt} IS NULL`)
      .limit(1);
    return row?.region ?? null;
  }

  async updateImportProgress(
    jobId: string,
    processedRows: number,
    totalRows: number,
  ): Promise<void> {
    await this.dbConn.db
      .update(schema.backgroundJobs)
      .set({
        progress: { type: "letterboxd_import", processedRows, totalRows },
        updatedAt: new Date(),
      })
      .where(eq(schema.backgroundJobs.id, jobId));
  }

  async upsertImportedBatch(userId: string, items: ImportedMovieSignalInput[]): Promise<void> {
    if (items.length === 0) {
      return;
    }

    const now = new Date();
    await this.dbConn.db.transaction(async (tx) => {
      await tx
        .insert(schema.userTasteSignals)
        .values(
          items.map((item) => ({
            userId,
            movieId: item.movieId,
            source: "letterboxd" as const,
            sentiment: null,
            rating: item.rating,
            watchedOn: item.watchedOn,
            createdAt: now,
            updatedAt: now,
          })),
        )
        .onConflictDoUpdate({
          target: [
            schema.userTasteSignals.userId,
            schema.userTasteSignals.movieId,
            schema.userTasteSignals.source,
          ],
          set: {
            sentiment: null,
            rating: sql`excluded.rating`,
            watchedOn: sql`excluded.watched_on`,
            updatedAt: now,
          },
        });

      await tx
        .insert(schema.userMovies)
        .values(
          items.map((item) => ({
            userId,
            movieId: item.movieId,
            status: "watched" as const,
            createdAt: now,
            updatedAt: now,
          })),
        )
        .onConflictDoUpdate({
          target: [schema.userMovies.userId, schema.userMovies.movieId],
          set: {
            status: sql`CASE WHEN ${schema.userMovies.status} = 'dismissed' THEN ${schema.userMovies.status} ELSE 'watched'::user_movie_status END`,
            updatedAt: now,
          },
        });
    });
  }

  async completeImportJob(
    jobId: string,
    userId: string,
    totalRows: number,
    summary: Extract<BackgroundJobResultSummary, { type: "letterboxd_import" }>,
  ): Promise<{ onboardingCompletedNow: boolean }> {
    const now = new Date();
    let onboardingCompletedNow = false;
    await this.dbConn.db.transaction(async (tx) => {
      if (summary.matchedCount >= MIN_MATCHED_FOR_AUTO_ONBOARDING) {
        const updatedUsers = await tx
          .update(schema.users)
          .set({
            onboardingCompletedAt: now,
            updatedAt: now,
          })
          .where(
            sql`${schema.users.id} = ${userId} AND ${schema.users.onboardingCompletedAt} IS NULL`,
          )
          .returning({ id: schema.users.id });
        onboardingCompletedNow = updatedUsers.length > 0;
      }

      await tx
        .update(schema.backgroundJobs)
        .set({
          status: "completed",
          progress: { type: "letterboxd_import", processedRows: totalRows, totalRows },
          resultSummary: summary,
          errorMessage: null,
          completedAt: now,
          updatedAt: now,
        })
        .where(eq(schema.backgroundJobs.id, jobId));
    });
    return { onboardingCompletedNow };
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
}
