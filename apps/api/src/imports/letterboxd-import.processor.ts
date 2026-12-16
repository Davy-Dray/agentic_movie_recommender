import { OnWorkerEvent, Processor, WorkerHost } from "@nestjs/bullmq";
import { Injectable, Logger } from "@nestjs/common";
import { type Job, UnrecoverableError } from "bullmq";
import { CatalogService } from "../catalog/catalog.service";
import { TmdbNotFoundError, TmdbUnavailableError } from "../catalog/tmdb/tmdb.types";
import { TmdbRateLimiterService } from "../catalog/tmdb/tmdb-rate-limiter.service";
import { AnalyticsService } from "../common/analytics/analytics.service";
import { reportTerminalWorkerFailure } from "../common/sentry/sentry.bootstrap";
import { RecommendationsService } from "../recommendations/recommendations.service";
import {
  IMPORT_LOCK_DURATION_MS,
  IMPORT_RESOLVE_BATCH_SIZE,
  LETTERBOXD_IMPORT_QUEUE,
  MIN_MATCHED_FOR_AUTO_ONBOARDING,
  SAFE_IMPORT_ERRORS,
} from "./imports.constants";
import { type ImportedMovieSignalInput, ImportsRepository } from "./imports.repository";
import type { LetterboxdImportJobData } from "./imports.service";
import { LetterboxdCsvValidationError, parseLetterboxdCsv } from "./letterboxd-csv.parser";

@Injectable()
@Processor(LETTERBOXD_IMPORT_QUEUE, {
  lockDuration: IMPORT_LOCK_DURATION_MS,
})
export class LetterboxdImportProcessor extends WorkerHost {
  private readonly logger = new Logger(LetterboxdImportProcessor.name);

  constructor(
    private readonly repo: ImportsRepository,
    private readonly catalogService: CatalogService,
    private readonly rateLimiter: TmdbRateLimiterService,
    private readonly recommendationsService: RecommendationsService,
    private readonly analytics: AnalyticsService,
  ) {
    super();
  }

  async process(job: Job<LetterboxdImportJobData>): Promise<void> {
    const { backgroundJobId, userId, csvText } = job.data;

    if (job.attemptsMade === 0) {
      const claimed = await this.repo.claimQueuedJob(backgroundJobId);
      if (!claimed) {
        this.logger.warn(
          `Skipping letterboxd_import job ${backgroundJobId}: already claimed, failed, or missing`,
        );
        return;
      }
    }

    try {
      const userRegion = await this.repo.getActiveUserRegion(userId);
      if (!userRegion) {
        await this.repo.markJobFailed(backgroundJobId, SAFE_IMPORT_ERRORS.USER_INACTIVE);
        throw new UnrecoverableError(SAFE_IMPORT_ERRORS.USER_INACTIVE);
      }

      // Parse & validate CSV (headers, half-star ratings, deduplication, 1..500 row cap)
      const parsed = parseLetterboxdCsv(csvText);
      const totalRows = parsed.rows.length;
      let skippedCount = parsed.skippedCount;
      let matchedCount = 0;
      let unmatchedCount = 0;
      let processedRows = 0;

      // Initialize progress immediately so UI switches from indeterminate to real progress bar
      await this.repo.updateImportProgress(backgroundJobId, 0, totalRows);

      const seenMovieIds = new Set<string>();

      for (let i = 0; i < totalRows; i += IMPORT_RESOLVE_BATCH_SIZE) {
        const chunk = parsed.rows.slice(i, i + IMPORT_RESOLVE_BATCH_SIZE);

        const settled = await Promise.all(
          chunk.map(async (row) => {
            try {
              const resolved = await this.catalogService.resolveMovieByTitleAndYear(
                row.title,
                row.year,
                userRegion,
                { mode: "worker" },
              );
              return { row, resolved, error: null as unknown };
            } catch (error) {
              return { row, resolved: null, error };
            }
          }),
        );

        const batchToUpsert: ImportedMovieSignalInput[] = [];
        for (const item of settled) {
          if (item.error) {
            if (item.error instanceof TmdbNotFoundError) {
              unmatchedCount += 1;
              continue;
            }
            if (item.error instanceof TmdbUnavailableError) {
              throw item.error;
            }
            this.logger.warn(
              `Unmatched Letterboxd row "${item.row.title}": ${item.error instanceof Error ? item.error.message : String(item.error)}`,
            );
            unmatchedCount += 1;
            continue;
          }

          if (!item.resolved) {
            unmatchedCount += 1;
            continue;
          }

          if (seenMovieIds.has(item.resolved.id)) {
            // Different title/year variants resolved to the same movie — avoid PG 21000 & double count
            skippedCount += 1;
            continue;
          }

          seenMovieIds.add(item.resolved.id);
          matchedCount += 1;
          batchToUpsert.push({
            movieId: item.resolved.id,
            rating: item.row.rating,
            watchedOn: item.row.watchedOn,
          });
        }

        if (batchToUpsert.length > 0) {
          await this.repo.upsertImportedBatch(userId, batchToUpsert);
        }

        processedRows = Math.min(totalRows, i + chunk.length);
        await this.repo.updateImportProgress(backgroundJobId, processedRows, totalRows);
      }

      // Commit completed import + onboarding_completed_at BEFORE triggering feed refresh
      const { onboardingCompletedNow } = await this.repo.completeImportJob(
        backgroundJobId,
        userId,
        totalRows,
        {
          type: "letterboxd_import",
          matchedCount,
          unmatchedCount,
          skippedCount,
        },
      );

      this.logger.log(
        `Completed letterboxd_import ${backgroundJobId} for user ${userId}: ${matchedCount} matched, ${unmatchedCount} unmatched, ${skippedCount} skipped`,
      );

      await this.analytics.captureForConsentedUser(userId, "letterboxd_import_completed", {
        matchedCount,
        unmatchedCount,
        skippedCount,
      });

      if (onboardingCompletedNow) {
        await this.analytics.captureForConsentedUser(userId, "onboarding_completed", {
          source: "letterboxd",
        });
      }

      // Best-effort automatic recommendation refresh when >= 5 films matched
      if (matchedCount >= MIN_MATCHED_FOR_AUTO_ONBOARDING) {
        try {
          await this.recommendationsService.triggerRefresh(userId, "import");
        } catch (refreshError) {
          this.logger.warn(
            `Post-import recommendation refresh skipped for user ${userId}: ${refreshError instanceof Error ? refreshError.message : String(refreshError)}`,
          );
        }
      }
    } catch (error) {
      if (error instanceof UnrecoverableError) {
        throw error;
      }

      if (error instanceof LetterboxdCsvValidationError) {
        await this.repo.markJobFailed(backgroundJobId, error.message);
        throw new UnrecoverableError(error.message);
      }

      const maxAttempts = job.opts.attempts ?? 1;
      const isFinalAttempt = job.attemptsMade + 1 >= maxAttempts;

      if (error instanceof TmdbUnavailableError) {
        if (!error.retryable || isFinalAttempt) {
          await this.rateLimiter.tripCircuit(error.message);
          await this.repo.markJobFailed(backgroundJobId, SAFE_IMPORT_ERRORS.CATALOG_UNAVAILABLE);
        }
        if (!error.retryable) {
          throw new UnrecoverableError(error.message);
        }
        throw error;
      }

      if (isFinalAttempt) {
        await this.repo.markJobFailed(backgroundJobId, SAFE_IMPORT_ERRORS.INVALID_CSV_SYNTAX);
      }
      throw error;
    }
  }

  @OnWorkerEvent("failed")
  onFailed(job: Job<LetterboxdImportJobData> | undefined, error: Error): void {
    reportTerminalWorkerFailure(job, error, {
      ignoredErrorNames: [LetterboxdCsvValidationError.name],
      ignoredMessages: [
        SAFE_IMPORT_ERRORS.USER_INACTIVE,
        SAFE_IMPORT_ERRORS.MISSING_HEADERS,
        SAFE_IMPORT_ERRORS.INVALID_CSV_SYNTAX,
        SAFE_IMPORT_ERRORS.NO_RATED_ROWS,
        SAFE_IMPORT_ERRORS.TOO_MANY_ROWS,
      ],
    });
  }
}
