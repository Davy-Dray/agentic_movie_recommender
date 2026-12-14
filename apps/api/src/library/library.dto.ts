import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import { IsIn, IsInt, IsOptional, Max, Min } from "class-validator";
import { RecommendationMovieDto } from "../recommendations/recommendations.dto";

export const LIBRARY_STATUSES = ["watchlist", "watched", "dismissed"] as const;
export type LibraryStatus = (typeof LIBRARY_STATUSES)[number];

export const LIBRARY_SORTS = ["recent", "title", "year"] as const;
export type LibrarySort = (typeof LIBRARY_SORTS)[number];

export const DEFAULT_LIBRARY_LIMIT = 24;
export const MAX_LIBRARY_LIMIT = 50;
export const MAX_LIBRARY_OFFSET = 100_000;

export class ListLibraryMoviesQueryDto {
  @ApiPropertyOptional({
    enum: LIBRARY_STATUSES,
    default: "watchlist",
    description: "Filter library movies by status",
  })
  @IsOptional()
  @IsIn(LIBRARY_STATUSES)
  status?: LibraryStatus;

  @ApiPropertyOptional({
    enum: LIBRARY_SORTS,
    default: "recent",
    description: "Sort order for the list",
  })
  @IsOptional()
  @IsIn(LIBRARY_SORTS)
  sort?: LibrarySort;

  @ApiPropertyOptional({
    type: Number,
    minimum: 1,
    maximum: MAX_LIBRARY_LIMIT,
    default: DEFAULT_LIBRARY_LIMIT,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_LIBRARY_LIMIT)
  limit?: number;

  @ApiPropertyOptional({
    type: Number,
    minimum: 0,
    maximum: MAX_LIBRARY_OFFSET,
    default: 0,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(MAX_LIBRARY_OFFSET)
  offset?: number;
}

export class UpsertLibraryMovieDto {
  @ApiProperty({ enum: LIBRARY_STATUSES })
  @IsIn(LIBRARY_STATUSES)
  status!: LibraryStatus;
}

export class LibraryCountsDto {
  @ApiProperty({ example: 12 })
  watchlist!: number;

  @ApiProperty({ example: 48 })
  watched!: number;

  @ApiProperty({ example: 5 })
  dismissed!: number;
}

export class LibraryMovieItemDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty({ enum: LIBRARY_STATUSES })
  status!: LibraryStatus;

  @ApiProperty({ format: "date-time" })
  createdAt!: string;

  @ApiProperty({ format: "date-time" })
  updatedAt!: string;

  @ApiProperty({ type: RecommendationMovieDto })
  movie!: RecommendationMovieDto;
}

export class LibraryMoviesResponseDto {
  @ApiProperty({ type: [LibraryMovieItemDto] })
  items!: LibraryMovieItemDto[];

  @ApiProperty({ type: LibraryCountsDto })
  counts!: LibraryCountsDto;

  @ApiProperty({ example: 12 })
  total!: number;

  @ApiProperty({ example: false })
  hasMore!: boolean;

  @ApiProperty({ type: Number, nullable: true, example: null })
  nextOffset!: number | null;

  @ApiProperty({ example: "https://image.tmdb.org/t/p/" })
  imageBaseUrl!: string;
}

export class UpsertLibraryMovieResponseDto {
  @ApiProperty({ format: "uuid" })
  movieId!: string;

  @ApiProperty({ enum: LIBRARY_STATUSES })
  status!: LibraryStatus;

  @ApiProperty({ format: "date-time" })
  updatedAt!: string;
}

export class RemoveLibraryMovieResponseDto {
  @ApiProperty({ format: "uuid" })
  movieId!: string;

  @ApiProperty({ type: String, nullable: true, example: null })
  status!: null;
}

export class MovieLibraryStateResponseDto {
  @ApiProperty({ format: "uuid" })
  movieId!: string;

  @ApiProperty({ enum: LIBRARY_STATUSES, nullable: true, example: null })
  status!: LibraryStatus | null;

  @ApiProperty({ type: String, nullable: true, example: null })
  recommendationReason!: string | null;
}
