import { ApiExtraModels, ApiProperty, getSchemaPath } from "@nestjs/swagger";
import { IsIn, IsUUID } from "class-validator";
import { GenreDto } from "../catalog/catalog.dto";

export class OnboardingMovieDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty({ example: 27205 })
  tmdbId!: number;

  @ApiProperty({ example: "inception-27205" })
  slug!: string;

  @ApiProperty({ example: "Inception" })
  title!: string;

  @ApiProperty({ type: Number, nullable: true, example: 2010 })
  releaseYear!: number | null;

  @ApiProperty({ type: Number, nullable: true, example: 148 })
  runtimeMinutes!: number | null;

  @ApiProperty({ type: String, nullable: true })
  posterPath!: string | null;

  @ApiProperty({ type: String, nullable: true })
  overview!: string | null;

  @ApiProperty({ type: [GenreDto] })
  genres!: GenreDto[];
}

export class OnboardingPreviewResponseDto {
  @ApiProperty({ type: [OnboardingMovieDto] })
  movies!: OnboardingMovieDto[];

  @ApiProperty({ example: "https://image.tmdb.org/t/p/" })
  imageBaseUrl!: string;
}

export class LastSwipedMovieDto {
  @ApiProperty({ format: "uuid" })
  movieId!: string;

  @ApiProperty({ example: "Inception" })
  title!: string;

  @ApiProperty({ type: String, nullable: true })
  posterPath!: string | null;

  @ApiProperty({ enum: ["like", "dislike", "skip"] })
  sentiment!: "like" | "dislike" | "skip";
}

export class OnboardingDeckResponseDto {
  @ApiProperty({ type: [OnboardingMovieDto] })
  movies!: OnboardingMovieDto[];

  @ApiProperty({ example: 3 })
  nonSkipCount!: number;

  @ApiProperty({ example: 4 })
  totalSwiped!: number;

  @ApiProperty({ example: 1 })
  skippedCount!: number;

  @ApiProperty({ example: 5 })
  minRequired!: number;

  @ApiProperty({ example: false })
  canComplete!: boolean;

  @ApiProperty({ type: String, format: "date-time", nullable: true })
  onboardingCompletedAt!: string | null;

  @ApiProperty({ type: LastSwipedMovieDto, nullable: true })
  lastSwipedMovie!: LastSwipedMovieDto | null;

  @ApiProperty({ example: "https://image.tmdb.org/t/p/" })
  imageBaseUrl!: string;
}

export class RecordSwipeDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  movieId!: string;

  @ApiProperty({ enum: ["like", "dislike", "skip"] })
  @IsIn(["like", "dislike", "skip"])
  sentiment!: "like" | "dislike" | "skip";
}

export class RecordSwipeResponseDto {
  @ApiProperty({ format: "uuid" })
  movieId!: string;

  @ApiProperty({ enum: ["like", "dislike", "skip"] })
  sentiment!: "like" | "dislike" | "skip";

  @ApiProperty({ example: 4 })
  nonSkipCount!: number;

  @ApiProperty({ example: 5 })
  totalSwiped!: number;

  @ApiProperty({ example: 1 })
  skippedCount!: number;

  @ApiProperty({ example: false })
  canComplete!: boolean;
}

export class UndoSwipeResponseDto {
  @ApiProperty({ example: true })
  removed!: boolean;

  @ApiProperty({ example: 3 })
  nonSkipCount!: number;

  @ApiProperty({ example: 4 })
  totalSwiped!: number;

  @ApiProperty({ example: 1 })
  skippedCount!: number;

  @ApiProperty({ example: false })
  canComplete!: boolean;
}

export class ResetSkipsResponseDto {
  @ApiProperty({ example: 4 })
  clearedCount!: number;

  @ApiProperty({ example: 3 })
  nonSkipCount!: number;

  @ApiProperty({ example: 3 })
  totalSwiped!: number;

  @ApiProperty({ example: 0 })
  skippedCount!: number;

  @ApiProperty({ example: false })
  canComplete!: boolean;
}

export class CompleteOnboardingResponseDto {
  @ApiProperty({ format: "date-time" })
  onboardingCompletedAt!: string;

  @ApiProperty({ format: "uuid" })
  jobId!: string;

  @ApiProperty({ enum: ["queued", "running", "completed", "failed"] })
  status!: "queued" | "running" | "completed" | "failed";
}

export class RecommendationMovieDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty({ example: 693134 })
  tmdbId!: number;

  @ApiProperty({ example: "dune-part-two-693134" })
  slug!: string;

  @ApiProperty({ example: "Dune: Part Two" })
  title!: string;

  @ApiProperty({ type: Number, nullable: true, example: 2024 })
  releaseYear!: number | null;

  @ApiProperty({ type: Number, nullable: true, example: 166 })
  runtimeMinutes!: number | null;

  @ApiProperty({ type: String, nullable: true })
  posterPath!: string | null;

  @ApiProperty({ type: [GenreDto] })
  genres!: GenreDto[];
}

export class RecommendationItemDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty({ example: 1 })
  rank!: number;

  @ApiProperty({
    example:
      "Pairs atmospheric sci-fi worldbuilding with tense, character driven stakes like Arrival.",
  })
  reason!: string;

  @ApiProperty({ format: "date-time" })
  generatedAt!: string;

  @ApiProperty({ type: RecommendationMovieDto })
  movie!: RecommendationMovieDto;

  @ApiProperty({ enum: ["watchlist"], nullable: true, example: null })
  libraryStatus!: "watchlist" | null;
}

export class BackgroundJobProgressDto {
  @ApiProperty({ enum: ["recommendation_refresh"] })
  type!: "recommendation_refresh";

  @ApiProperty({ enum: ["profiling", "generating", "resolving", "saving"] })
  stage!: "profiling" | "generating" | "resolving" | "saving";
}

export class LetterboxdImportProgressDto {
  @ApiProperty({ enum: ["letterboxd_import"] })
  type!: "letterboxd_import";

  @ApiProperty({ example: 40 })
  processedRows!: number;

  @ApiProperty({ example: 120 })
  totalRows!: number;
}

export class BackgroundJobResultSummaryDto {
  @ApiProperty({ enum: ["recommendation_refresh"] })
  type!: "recommendation_refresh";

  @ApiProperty({ example: 25 })
  generatedCount!: number;

  @ApiProperty({ example: 18 })
  resolvedCount!: number;

  @ApiProperty({ example: 7 })
  droppedCount!: number;
}

export class LetterboxdImportResultSummaryDto {
  @ApiProperty({ enum: ["letterboxd_import"] })
  type!: "letterboxd_import";

  @ApiProperty({ example: 112 })
  matchedCount!: number;

  @ApiProperty({ example: 5 })
  unmatchedCount!: number;

  @ApiProperty({ example: 3 })
  skippedCount!: number;
}

export type AnyBackgroundJobProgressDto = BackgroundJobProgressDto | LetterboxdImportProgressDto;
export type AnyBackgroundJobResultSummaryDto =
  | BackgroundJobResultSummaryDto
  | LetterboxdImportResultSummaryDto;

@ApiExtraModels(
  BackgroundJobProgressDto,
  LetterboxdImportProgressDto,
  BackgroundJobResultSummaryDto,
  LetterboxdImportResultSummaryDto,
)
export class BackgroundJobDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty({ enum: ["letterboxd_import", "recommendation_refresh"] })
  type!: "letterboxd_import" | "recommendation_refresh";

  @ApiProperty({ enum: ["queued", "running", "completed", "failed"] })
  status!: "queued" | "running" | "completed" | "failed";

  @ApiProperty({
    oneOf: [
      { $ref: getSchemaPath(BackgroundJobProgressDto) },
      { $ref: getSchemaPath(LetterboxdImportProgressDto) },
    ],
    nullable: true,
  })
  progress!: AnyBackgroundJobProgressDto | null;

  @ApiProperty({
    oneOf: [
      { $ref: getSchemaPath(BackgroundJobResultSummaryDto) },
      { $ref: getSchemaPath(LetterboxdImportResultSummaryDto) },
    ],
    nullable: true,
  })
  resultSummary!: AnyBackgroundJobResultSummaryDto | null;

  @ApiProperty({ type: String, nullable: true })
  errorMessage!: string | null;

  @ApiProperty({ format: "date-time" })
  createdAt!: string;

  @ApiProperty({ type: String, format: "date-time", nullable: true })
  startedAt!: string | null;

  @ApiProperty({ type: String, format: "date-time", nullable: true })
  completedAt!: string | null;
}

export class RecommendationsFeedResponseDto {
  @ApiProperty({ type: [RecommendationItemDto] })
  items!: RecommendationItemDto[];

  @ApiProperty({ example: 15 })
  totalGeneratedCount!: number;

  @ApiProperty({ type: BackgroundJobDto, nullable: true })
  activeJob!: BackgroundJobDto | null;

  @ApiProperty({ type: BackgroundJobDto, nullable: true })
  latestFailedJob!: BackgroundJobDto | null;

  @ApiProperty({ example: 4 })
  refreshesRemainingToday!: number;

  @ApiProperty({ example: 5 })
  dailyRefreshLimit!: number;

  @ApiProperty({ example: "https://image.tmdb.org/t/p/" })
  imageBaseUrl!: string;
}

export class RefreshRecommendationsResponseDto {
  @ApiProperty({ format: "uuid" })
  jobId!: string;

  @ApiProperty({ enum: ["queued", "running", "completed", "failed"] })
  status!: "queued" | "running" | "completed" | "failed";

  @ApiProperty({ example: 4 })
  refreshesRemainingToday!: number;
}
