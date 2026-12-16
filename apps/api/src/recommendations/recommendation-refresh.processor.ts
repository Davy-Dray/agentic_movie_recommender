import { OnWorkerEvent, Processor, WorkerHost } from "@nestjs/bullmq";
import { Injectable, Logger } from "@nestjs/common";
import { type Job, UnrecoverableError } from "bullmq";
import { CatalogService } from "../catalog/catalog.service";
import { TmdbNotFoundError, TmdbUnavailableError } from "../catalog/tmdb/tmdb.types";
import { TmdbRateLimiterService } from "../catalog/tmdb/tmdb-rate-limiter.service";
import { AnalyticsService } from "../common/analytics/analytics.service";
import { reportTerminalWorkerFailure } from "../common/sentry/sentry.bootstrap";
import { GeminiConfigError, GeminiRecommendationsService } from "./gemini-recommendations.service";
import {
  MAX_SAVED_RECOMMENDATIONS,
  MIN_RESOLVED_RECOMMENDATIONS,
  RECOMMENDATION_LOCK_DURATION_MS,
  RECOMMENDATION_REFRESH_QUEUE,
  SAFE_JOB_ERRORS,
} from "./recommendations.constants";
import { RecommendationsRepository } from "./recommendations.repository";
import type { RecommendationRefreshJobData } from "./recommendations.service";

@Injectable()
@Processor(RECOMMENDATION_REFRESH_QUEUE, {
  lockDuration: RECOMMENDATION_LOCK_DURATION_MS,
})
export class RecommendationRefreshProcessor extends WorkerHost {
  private readonly logger = new Logger(RecommendationRefreshProcessor.name);

  constructor(
    private readonly repo: RecommendationsRepository,
    private readonly geminiService: GeminiRecommendationsService,
    private readonly catalogService: CatalogService,
    private readonly rateLimiter: TmdbRateLimiterService,
    private readonly analytics: AnalyticsService,
  ) {
    super();
  }

  async process(job: Job<RecommendationRefreshJobData>): Promise<void> {
    const { backgroundJobId, userId } = job.data;

    // On retry (attempt > 1), the job may already be in `running`; claim only on first attempt
    if (job.attemptsMade === 0) {
      const claimed = await this.repo.claimQueuedJob(backgroundJobId);
      if (!claimed) {
        this.logger.warn(
          `Skipping recommendation refresh job ${backgroundJobId}: already claimed, failed, or missing`,
        );
        return;
      }
    } else {
      await this.repo.updateJobStage(backgroundJobId, "profiling");
    }

    try {
      // Stage 1: profiling
      const taste = await this.repo.getUserTasteContextForWorker(userId);
      if (!taste) {
        await this.repo.markJobFailed(backgroundJobId, SAFE_JOB_ERRORS.USER_INACTIVE);
        throw new UnrecoverableError(SAFE_JOB_ERRORS.USER_INACTIVE);
      }

      // Stage 2: generating
      await this.repo.updateJobStage(backgroundJobId, "generating");
      const batch = await this.geminiService.generateCandidates(taste);
      const generatedCount = batch.candidates.length;

      if (generatedCount < MIN_RESOLVED_RECOMMENDATIONS) {
        await this.repo.markJobFailed(backgroundJobId, SAFE_JOB_ERRORS.TOO_FEW_MATCHES);
        throw new UnrecoverableError(
          `Gemini returned only ${generatedCount} candidates (min ${MIN_RESOLVED_RECOMMENDATIONS})`,
        );
      }

      // Stage 3: resolving against local Postgres cache and TMDB in parallel batches of 5
      await this.repo.updateJobStage(backgroundJobId, "resolving");
      const seenMovieIds = new Set<string>(taste.excludedMovieIds);
      const resolvedPicks: Array<{ movieId: string; rank: number; reason: string; model: string }> =
        [];

      const resolveBatchSize = 5;
      for (let i = 0; i < batch.candidates.length; i += resolveBatchSize) {
        if (resolvedPicks.length >= MAX_SAVED_RECOMMENDATIONS) {
          break;
        }
        const chunk = batch.candidates.slice(i, i + resolveBatchSize);
        const settled = await Promise.all(
          chunk.map(async (candidate) => {
            try {
              const resolved = await this.catalogService.resolveMovieByTitleAndYear(
                candidate.title,
                candidate.releaseYear ?? undefined,
                taste.region,
                { mode: "worker" },
              );
              return { candidate, resolved, error: null as unknown };
            } catch (error) {
              return { candidate, resolved: null, error };
            }
          }),
        );

        for (const item of settled) {
          if (resolvedPicks.length >= MAX_SAVED_RECOMMENDATIONS) {
            break;
          }
          if (item.error) {
            if (item.error instanceof TmdbNotFoundError) {
              continue;
            }
            if (item.error instanceof TmdbUnavailableError) {
              throw item.error;
            }
            this.logger.warn(
              `Dropping candidate "${item.candidate.title}": ${item.error instanceof Error ? item.error.message : String(item.error)}`,
            );
            continue;
          }
          if (!item.resolved || seenMovieIds.has(item.resolved.id)) {
            continue;
          }
          seenMovieIds.add(item.resolved.id);
          resolvedPicks.push({
            movieId: item.resolved.id,
            rank: resolvedPicks.length + 1,
            reason: item.candidate.reason,
            model: batch.model,
          });
        }
      }

      if (resolvedPicks.length < MIN_RESOLVED_RECOMMENDATIONS) {
        await this.repo.markJobFailed(backgroundJobId, SAFE_JOB_ERRORS.TOO_FEW_MATCHES);
        throw new UnrecoverableError(
          `Only ${resolvedPicks.length} of ${generatedCount} candidates resolved (min ${MIN_RESOLVED_RECOMMENDATIONS})`,
        );
      }

      // Stage 4: saving atomically
      await this.repo.updateJobStage(backgroundJobId, "saving");
      await this.repo.completeJobAndReplaceRecommendations(backgroundJobId, userId, resolvedPicks, {
        type: "recommendation_refresh",
        generatedCount,
        resolvedCount: resolvedPicks.length,
        droppedCount: Math.max(0, generatedCount - resolvedPicks.length),
      });

      this.logger.log(
        `Completed recommendation_refresh ${backgroundJobId} for user ${userId}: ${resolvedPicks.length}/${generatedCount} picks saved`,
      );

      await this.analytics.captureForConsentedUser(userId, "recommendation_refresh_completed", {
        trigger: job.data.trigger ?? "manual",
        recommendationCount: resolvedPicks.length,
      });
    } catch (error) {
      if (error instanceof UnrecoverableError) {
        throw error;
      }
      if (error instanceof GeminiConfigError) {
        await this.repo.markJobFailed(backgroundJobId, SAFE_JOB_ERRORS.GEMINI_FAILED);
        throw new UnrecoverableError(error.message);
      }

      const maxAttempts = job.opts.attempts ?? 1;
      const isFinalAttempt = job.attemptsMade + 1 >= maxAttempts;

      if (error instanceof TmdbUnavailableError) {
        if (!error.retryable || isFinalAttempt) {
          await this.rateLimiter.tripCircuit(error.message);
          await this.repo.markJobFailed(backgroundJobId, SAFE_JOB_ERRORS.CATALOG_UNAVAILABLE);
        }
        if (!error.retryable) {
          throw new UnrecoverableError(error.message);
        }
        throw error;
      }

      if (isFinalAttempt) {
        await this.repo.markJobFailed(backgroundJobId, SAFE_JOB_ERRORS.GEMINI_FAILED);
      }
      throw error;
    }
  }

  @OnWorkerEvent("failed")
  onFailed(job: Job<RecommendationRefreshJobData> | undefined, error: Error): void {
    reportTerminalWorkerFailure(job, error, {
      ignoredMessages: [SAFE_JOB_ERRORS.USER_INACTIVE],
    });
  }
}
