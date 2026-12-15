import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Transform, Type } from "class-transformer";
import {
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  Validate,
  ValidatorConstraint,
  type ValidatorConstraintInterface,
} from "class-validator";
import { isValidIsoCountryCode, MAX_INT32, MAX_SEARCH_PAGES } from "./catalog.constants";

@ValidatorConstraint({ name: "isIsoCountryCode", async: false })
class IsIsoCountryCodeConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    return typeof value === "string" && isValidIsoCountryCode(value);
  }

  defaultMessage(): string {
    return "region must be a valid two letter ISO 3166-1 alpha-2 country code";
  }
}

export class GenreDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty({ example: 878 })
  tmdbId!: number;

  @ApiProperty({ example: "Science Fiction" })
  name!: string;

  @ApiProperty({ example: "science-fiction" })
  slug!: string;
}

export class GenresResponseDto {
  @ApiProperty({ type: [GenreDto] })
  genres!: GenreDto[];
}

export class MovieDirectorDto {
  @ApiProperty({ example: 137427 })
  tmdbId!: number;

  @ApiProperty({ example: "Denis Villeneuve" })
  name!: string;
}

export class MovieCastMemberDto {
  @ApiProperty({ example: 1190668 })
  tmdbId!: number;

  @ApiProperty({ example: "Timothée Chalamet" })
  name!: string;

  @ApiProperty({ example: "Paul Atreides" })
  character!: string;

  @ApiProperty({ type: String, nullable: true, example: "/BE2sdjpgsa2rNTFa66f7upkaOP.jpg" })
  profilePath!: string | null;
}

export class MovieCreditsDto {
  @ApiProperty({ type: [MovieDirectorDto] })
  directors!: MovieDirectorDto[];

  @ApiProperty({ type: [MovieCastMemberDto] })
  cast!: MovieCastMemberDto[];
}

export class MovieWatchProviderDto {
  @ApiProperty({ example: 8 })
  providerId!: number;

  @ApiProperty({ example: "Netflix" })
  providerName!: string;

  @ApiProperty({ type: String, nullable: true, example: "/pbpMk2JmcoNnQwx5JGpXngfoWtp.jpg" })
  logoPath!: string | null;

  @ApiProperty({ example: 1 })
  displayPriority!: number;
}

export class MovieWatchProvidersDto {
  @ApiProperty({ type: [MovieWatchProviderDto] })
  flatrate!: MovieWatchProviderDto[];

  @ApiProperty({ type: [MovieWatchProviderDto] })
  rent!: MovieWatchProviderDto[];

  @ApiProperty({ type: [MovieWatchProviderDto] })
  buy!: MovieWatchProviderDto[];

  @ApiProperty({ type: [MovieWatchProviderDto] })
  free!: MovieWatchProviderDto[];
}

export class MovieAvailabilityDto {
  @ApiProperty({ example: "US" })
  region!: string;

  @ApiProperty({ type: String, nullable: true })
  tmdbLink!: string | null;

  @ApiProperty({ type: MovieWatchProvidersDto })
  providers!: MovieWatchProvidersDto;

  @ApiProperty({ format: "date-time" })
  fetchedAt!: string;
}

export class CatalogAttributionDto {
  @ApiProperty({
    example: "This product uses the TMDB API but is not endorsed or certified by TMDB.",
  })
  tmdb!: string;

  @ApiProperty({ example: "Streaming availability data provided by JustWatch via TMDB." })
  justWatch!: string;
}

export class MovieDetailDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty({ example: 693134 })
  tmdbId!: number;

  @ApiProperty({ example: "dune-part-two-693134" })
  slug!: string;

  @ApiProperty({ example: "Dune: Part Two" })
  title!: string;

  @ApiProperty({ type: String, nullable: true })
  originalTitle!: string | null;

  @ApiProperty({ type: String, nullable: true })
  overview!: string | null;

  @ApiProperty({ type: String, nullable: true, example: "2024-02-27" })
  releaseDate!: string | null;

  @ApiProperty({ type: Number, nullable: true, example: 2024 })
  releaseYear!: number | null;

  @ApiProperty({ type: Number, nullable: true, example: 166 })
  runtimeMinutes!: number | null;

  @ApiProperty({ type: String, nullable: true })
  posterPath!: string | null;

  @ApiProperty({ type: String, nullable: true })
  backdropPath!: string | null;

  @ApiProperty({ type: String, nullable: true, example: "en" })
  originalLanguage!: string | null;

  @ApiProperty({ type: Number, nullable: true, example: 8.2 })
  voteAverage!: number | null;

  @ApiProperty({ type: Number, nullable: true, example: 5400 })
  voteCount!: number | null;

  @ApiProperty({ type: Number, nullable: true, example: 142.5 })
  popularity!: number | null;

  @ApiProperty({ format: "date-time" })
  tmdbSyncedAt!: string;

  @ApiProperty({ type: [GenreDto] })
  genres!: GenreDto[];

  @ApiProperty({ type: MovieCreditsDto })
  credits!: MovieCreditsDto;

  @ApiProperty({ example: "US" })
  region!: string;

  @ApiProperty({ type: MovieAvailabilityDto })
  availability!: MovieAvailabilityDto;

  @ApiProperty({ example: "https://image.tmdb.org/t/p/" })
  imageBaseUrl!: string;

  @ApiProperty({ type: CatalogAttributionDto })
  attribution!: CatalogAttributionDto;
}

export class MovieSearchItemDto {
  @ApiProperty({ example: 27205 })
  tmdbId!: number;

  @ApiProperty({ example: "Inception" })
  title!: string;

  @ApiProperty({ type: String, nullable: true })
  originalTitle!: string | null;

  @ApiProperty({ type: String, nullable: true })
  overview!: string | null;

  @ApiProperty({ type: Number, nullable: true, example: 2010 })
  releaseYear!: number | null;

  @ApiProperty({ type: String, nullable: true })
  posterPath!: string | null;

  @ApiProperty({ type: Number, nullable: true, example: 8.4 })
  voteAverage!: number | null;

  @ApiProperty({ type: [Number] })
  genreTmdbIds!: number[];
}

export class MovieSearchResponseDto {
  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 1, maximum: MAX_SEARCH_PAGES })
  totalPages!: number;

  @ApiProperty({ example: 12 })
  totalResults!: number;

  @ApiProperty({ example: "https://image.tmdb.org/t/p/" })
  imageBaseUrl!: string;

  @ApiProperty({ type: [MovieSearchItemDto] })
  results!: MovieSearchItemDto[];
}

export class MovieSearchQueryDto {
  @ApiProperty({ description: "Movie title search query", minLength: 1, maxLength: 100 })
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  q!: string;

  @ApiPropertyOptional({ description: "Primary release year filter", minimum: 1888, maximum: 2100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1888)
  @Max(2100)
  year?: number;

  @ApiPropertyOptional({
    description: "Result page number",
    minimum: 1,
    maximum: MAX_SEARCH_PAGES,
    default: 1,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_SEARCH_PAGES)
  page?: number;
}

export class MovieRegionQueryDto {
  @ApiPropertyOptional({
    description: "Two letter ISO 3166-1 alpha-2 country code for streaming availability",
    example: "US",
  })
  @IsOptional()
  @Transform(({ value }) => (typeof value === "string" ? value.trim().toUpperCase() : value))
  @IsString()
  @Validate(IsIsoCountryCodeConstraint)
  region?: string;
}

export class MovieTmdbIdParamDto {
  @ApiProperty({ description: "TMDB movie ID", minimum: 1, maximum: MAX_INT32 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_INT32)
  tmdbId!: number;
}

export class MovieSitemapItemDto {
  @ApiProperty({ example: "dune-part-two-693134" })
  slug!: string;

  @ApiProperty({ format: "date-time" })
  updatedAt!: string;
}

export class MovieSitemapResponseDto {
  @ApiProperty({ type: [MovieSitemapItemDto] })
  items!: MovieSitemapItemDto[];
}
