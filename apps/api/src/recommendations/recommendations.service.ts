import { InjectQueue } from "@nestjs/bullmq";
import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  Optional,
  ServiceUnavailableException,
} from "@nestjs/common";
import type { Queue } from "bullmq";
import { TMDB_IMAGE_BASE_URL } from "../catalog/catalog.constants";
import { toBackgroundJobDto } from "./jobs.service";
import {
  DAILY_REFRESH_LIMIT,
  RECOMMENDATION_ENQUEUE_TIMEOUT_MS,
  RECOMMENDATION_REFRESH_JOB,
  RECOMMENDATION_REFRESH_QUEUE,
  SAFE_JOB_ERRORS,
} from "./recommendations.constants";
import type {
  RecommendationsFeedResponseDto,
  RefreshRecommendationsResponseDto,
} from "./recommendations.dto";
import { RecommendationsRepository } from "./recommendations.repository";

export type RecommendationRefreshTrigger = "onboarding" | "import" | "manual";

export interface RecommendationRefreshJobData {
  backgroundJobId: string;
  userId: string;
  trigger?: RecommendationRefreshTrigger;
}

@Injectable()
export class RecommendationsService {
  private readonly logger = new Logger(RecommendationsService.name);

  constructor(
    private readonly repo: RecommendationsRepository,
    @Optional() @InjectQueue(RECOMMENDATION_REFRESH_QUEUE) private readonly refreshQueue?: Queue,
  ) {}

  async getFeed(userId: string): Promise<RecommendationsFeedResponseDto> {
    const state = await this.repo.getFeedState(userId);
    return {
      items: state.items.map((item) => ({
        id: item.id,
        rank: item.rank,
        reason: item.reason,
        generatedAt: item.generatedAt.toISOString(),
        movie: {
          id: item.movie.id,
          tmdbId: item.movie.tmdbId,
          slug: item.movie.slug,
          title: item.movie.title,
          releaseYear: item.movie.releaseYear,
          runtimeMinutes: item.movie.runtimeMinutes,
          posterPath: item.movie.posterPath,
          genres: item.genres,
        },
        libraryStatus: item.libraryStatus,
      })),
      totalGeneratedCount: state.totalGeneratedCount,
      activeJob: state.activeJob ? toBackgroundJobDto(state.activeJob) : null,
      latestFailedJob: state.latestFailedJob ? toBackgroundJobDto(state.latestFailedJob) : null,
      refreshesRemainingToday: state.refreshesRemainingToday,
      dailyRefreshLimit: DAILY_REFRESH_LIMIT,
      imageBaseUrl: TMDB_IMAGE_BASE_URL,
    };
  }

  async triggerRefresh(
    userId: string,
    trigger: RecommendationRefreshTrigger = "manual",
  ): Promise<RefreshRecommendationsResponseDto> {
    const outcome = await this.repo.triggerRecommendationRefresh(userId, "refresh");

    if (outcome.status === "no_taste_signals") {
      throw new BadRequestException({
        code: "NO_TASTE_SIGNALS",
        message: "Swipe at least a few movies before refreshing your recommendations",
      });
    }
    if (outcome.status === "quota_exceeded") {
      throw new HttpException(
        {
          code: "REFRESH_QUOTA_EXCEEDED",
          message: `You have reached the daily limit of ${DAILY_REFRESH_LIMIT} recommendation refreshes. Try again tomorrow.`,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    if (outcome.status === "user_inactive" || !outcome.job) {
      throw new ServiceUnavailableException({
        code: "JOB_QUEUE_UNAVAILABLE",
        message: SAFE_JOB_ERRORS.QUEUE_UNAVAILABLE,
      });
    }

    if (outcome.status === "ok") {
      await this.enqueueRefreshJob(outcome.job.id, userId, trigger);
    }

    return {
      jobId: outcome.job.id,
      status: outcome.job.status,
      refreshesRemainingToday: outcome.refreshesRemainingToday ?? 0,
    };
  }

  async enqueueRefreshJob(
    backgroundJobId: string,
    userId: string,
    trigger: RecommendationRefreshTrigger = "manual",
  ): Promise<void> {
    if (!this.refreshQueue) {
      await this.repo.markJobFailed(backgroundJobId, SAFE_JOB_ERRORS.QUEUE_UNAVAILABLE);
      throw new ServiceUnavailableException({
        code: "JOB_QUEUE_UNAVAILABLE",
        message: SAFE_JOB_ERRORS.QUEUE_UNAVAILABLE,
      });
    }

    const payload: RecommendationRefreshJobData = { backgroundJobId, userId, trigger };
    const addPromise = this.refreshQueue.add(RECOMMENDATION_REFRESH_JOB, payload, {
      jobId: backgroundJobId,
      removeOnComplete: true,
      removeOnFail: true,
      attempts: 2,
      backoff: { type: "exponential", delay: 5_000 },
    });

    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const bullJob = await Promise.race([
        addPromise,
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error("BullMQ enqueue timed out")),
            RECOMMENDATION_ENQUEUE_TIMEOUT_MS,
          );
        }),
      ]);
      if (bullJob.id) {
        await this.repo.attachBullmqJobId(backgroundJobId, String(bullJob.id));
      }
    } catch (error) {
      this.logger.warn(
        `Failed to enqueue recommendation refresh job ${backgroundJobId}: ${error instanceof Error ? error.message : String(error)}`,
      );
      await this.repo.markJobFailed(backgroundJobId, SAFE_JOB_ERRORS.QUEUE_UNAVAILABLE);
      throw new ServiceUnavailableException({
        code: "JOB_QUEUE_UNAVAILABLE",
        message: SAFE_JOB_ERRORS.QUEUE_UNAVAILABLE,
      });
    } finally {
      if (timer) {
        clearTimeout(timer);
      }
    }
  }
}
