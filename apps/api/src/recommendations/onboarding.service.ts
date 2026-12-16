import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { TMDB_IMAGE_BASE_URL } from "../catalog/catalog.constants";
import type { MovieWithGenres } from "../catalog/catalog.repository";
import { CatalogService } from "../catalog/catalog.service";
import {
  DAILY_REFRESH_LIMIT,
  MIN_ONBOARDING_NON_SKIP_SWIPES,
  SAFE_JOB_ERRORS,
} from "./recommendations.constants";
import type {
  CompleteOnboardingResponseDto,
  OnboardingDeckResponseDto,
  OnboardingMovieDto,
  OnboardingPreviewResponseDto,
  RecordSwipeResponseDto,
  ResetSkipsResponseDto,
  UndoSwipeResponseDto,
} from "./recommendations.dto";
import { RecommendationsRepository, type SwipeSentiment } from "./recommendations.repository";
import { RecommendationsService } from "./recommendations.service";

@Injectable()
export class OnboardingService {
  constructor(
    private readonly catalogService: CatalogService,
    private readonly repo: RecommendationsRepository,
    private readonly recommendationsService: RecommendationsService,
  ) {}

  async getPreview(): Promise<OnboardingPreviewResponseDto> {
    const starter = await this.catalogService.getStarterDeck(8);
    return {
      movies: starter.map(toOnboardingMovieDto),
      imageBaseUrl: TMDB_IMAGE_BASE_URL,
    };
  }

  async getDeck(userId: string): Promise<OnboardingDeckResponseDto> {
    const [starter, swipeSummary, onboardingCompletedAt] = await Promise.all([
      this.catalogService.getStarterDeck(50),
      this.repo.getUserSwipeSummary(userId),
      this.repo.getUserOnboardingTimestamp(userId),
    ]);

    const unswiped = starter.filter((entry) => !swipeSummary.swipedMovieIds.has(entry.movie.id));

    return {
      movies: unswiped.map(toOnboardingMovieDto),
      nonSkipCount: swipeSummary.nonSkipCount,
      totalSwiped: swipeSummary.totalSwiped,
      skippedCount: swipeSummary.skippedCount,
      minRequired: MIN_ONBOARDING_NON_SKIP_SWIPES,
      canComplete: swipeSummary.nonSkipCount >= MIN_ONBOARDING_NON_SKIP_SWIPES,
      onboardingCompletedAt: onboardingCompletedAt ? onboardingCompletedAt.toISOString() : null,
      lastSwipedMovie: swipeSummary.lastSwipedMovie,
      imageBaseUrl: TMDB_IMAGE_BASE_URL,
    };
  }

  async recordSwipe(
    userId: string,
    movieId: string,
    sentiment: SwipeSentiment,
  ): Promise<RecordSwipeResponseDto> {
    const exists = await this.repo.upsertSwipe(userId, movieId, sentiment);
    if (!exists) {
      throw new NotFoundException({
        code: "MOVIE_NOT_FOUND",
        message: "Movie not found",
      });
    }

    const summary = await this.repo.getUserSwipeSummary(userId);
    return {
      movieId,
      sentiment,
      nonSkipCount: summary.nonSkipCount,
      totalSwiped: summary.totalSwiped,
      skippedCount: summary.skippedCount,
      canComplete: summary.nonSkipCount >= MIN_ONBOARDING_NON_SKIP_SWIPES,
    };
  }

  async undoSwipe(userId: string, movieId: string): Promise<UndoSwipeResponseDto> {
    const removed = await this.repo.deleteSwipe(userId, movieId);
    const summary = await this.repo.getUserSwipeSummary(userId);
    return {
      removed,
      nonSkipCount: summary.nonSkipCount,
      totalSwiped: summary.totalSwiped,
      skippedCount: summary.skippedCount,
      canComplete: summary.nonSkipCount >= MIN_ONBOARDING_NON_SKIP_SWIPES,
    };
  }

  async resetSkips(userId: string): Promise<ResetSkipsResponseDto> {
    const clearedCount = await this.repo.resetSkippedSwipes(userId);
    const summary = await this.repo.getUserSwipeSummary(userId);
    return {
      clearedCount,
      nonSkipCount: summary.nonSkipCount,
      totalSwiped: summary.totalSwiped,
      skippedCount: summary.skippedCount,
      canComplete: summary.nonSkipCount >= MIN_ONBOARDING_NON_SKIP_SWIPES,
    };
  }

  async completeOnboarding(userId: string): Promise<CompleteOnboardingResponseDto> {
    const outcome = await this.repo.triggerRecommendationRefresh(userId, "onboarding");

    if (outcome.status === "min_swipes_not_met") {
      throw new BadRequestException({
        code: "ONBOARDING_MIN_SWIPES_NOT_MET",
        message: `Rate at least ${MIN_ONBOARDING_NON_SKIP_SWIPES} movies as Like or Dislike before building your feed`,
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
    if (outcome.status === "user_inactive" || !outcome.job || !outcome.onboardingCompletedAt) {
      throw new ServiceUnavailableException({
        code: "JOB_QUEUE_UNAVAILABLE",
        message: SAFE_JOB_ERRORS.QUEUE_UNAVAILABLE,
      });
    }

    if (outcome.status === "ok") {
      await this.recommendationsService.enqueueRefreshJob(outcome.job.id, userId, "onboarding");
    }

    return {
      onboardingCompletedAt: outcome.onboardingCompletedAt.toISOString(),
      jobId: outcome.job.id,
      status: outcome.job.status,
    };
  }
}

function toOnboardingMovieDto(entry: MovieWithGenres): OnboardingMovieDto {
  return {
    id: entry.movie.id,
    tmdbId: entry.movie.tmdbId,
    slug: entry.movie.slug,
    title: entry.movie.title,
    releaseYear: entry.movie.releaseYear,
    runtimeMinutes: entry.movie.runtimeMinutes,
    posterPath: entry.movie.posterPath,
    overview: entry.movie.overview,
    genres: entry.genres,
  };
}
