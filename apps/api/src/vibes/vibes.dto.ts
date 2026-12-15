import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Transform, Type } from "class-transformer";
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from "class-validator";
import { LIBRARY_STATUSES, type LibraryStatus } from "../library/library.dto";
import { RecommendationMovieDto } from "../recommendations/recommendations.dto";
import {
  VIBE_DEFAULT_HISTORY_LIMIT,
  VIBE_MAX_HISTORY_LIMIT,
  VIBE_MAX_PROMPT_LENGTH,
  VIBE_MIN_PROMPT_LENGTH,
} from "./vibes.constants";

export function sanitizeVibePrompt(value: unknown): unknown {
  if (typeof value !== "string") {
    return value;
  }
  let cleaned = "";
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    // Replace CR, LF, TAB with space; strip all other ASCII control characters (including NUL)
    if (code === 0x09 || code === 0x0a || code === 0x0d) {
      cleaned += " ";
    } else if (code >= 0x20 && code !== 0x7f) {
      cleaned += value[i] ?? "";
    }
  }
  return cleaned.replace(/\s+/g, " ").trim();
}

export class VibeSearchRequestDto {
  @ApiProperty({
    description: "Natural language mood, setting, or feeling to search for",
    minLength: VIBE_MIN_PROMPT_LENGTH,
    maxLength: VIBE_MAX_PROMPT_LENGTH,
    example: "Rainy night neo noir in Tokyo",
  })
  @Transform(({ value }) => sanitizeVibePrompt(value))
  @IsString()
  @MinLength(VIBE_MIN_PROMPT_LENGTH)
  @MaxLength(VIBE_MAX_PROMPT_LENGTH)
  prompt!: string;

  @ApiPropertyOptional({
    description: "Hide movies the user has already marked watched or dismissed",
    default: true,
  })
  @IsOptional()
  @IsBoolean()
  excludeSeen?: boolean;
}

export class VibeHistoryQueryDto {
  @ApiPropertyOptional({
    type: Number,
    minimum: 1,
    maximum: VIBE_MAX_HISTORY_LIMIT,
    default: VIBE_DEFAULT_HISTORY_LIMIT,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(VIBE_MAX_HISTORY_LIMIT)
  limit?: number;
}

export class VibeSearchResultItemDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty({ example: 1 })
  rank!: number;

  @ApiProperty({
    example: "Neon drenched rain, lonely hotel rooms, and hypnotic pacing match your Tokyo mood.",
  })
  reason!: string;

  @ApiProperty({ enum: LIBRARY_STATUSES, nullable: true, example: null })
  libraryStatus!: LibraryStatus | null;

  @ApiProperty({ type: RecommendationMovieDto })
  movie!: RecommendationMovieDto;
}

export class VibeSearchDetailDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty({ example: "Rainy night neo noir in Tokyo" })
  prompt!: string;

  @ApiProperty({ example: "gemini-3.8-flash" })
  model!: string;

  @ApiProperty({ example: false })
  cached!: boolean;

  @ApiProperty({ format: "date-time" })
  createdAt!: string;

  @ApiProperty({ example: 2 })
  filteredOutCount!: number;

  @ApiProperty({ example: 9 })
  searchesRemainingToday!: number;

  @ApiProperty({ example: 10 })
  dailySearchLimit!: number;

  @ApiProperty({ example: "https://image.tmdb.org/t/p/" })
  imageBaseUrl!: string;

  @ApiProperty({ type: [VibeSearchResultItemDto] })
  items!: VibeSearchResultItemDto[];
}

export class VibeSearchSummaryDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty({ example: "Rainy night neo noir in Tokyo" })
  prompt!: string;

  @ApiProperty({ example: 10 })
  resultCount!: number;

  @ApiProperty({ format: "date-time" })
  createdAt!: string;
}

export class VibeHistoryResponseDto {
  @ApiProperty({ type: [VibeSearchSummaryDto] })
  searches!: VibeSearchSummaryDto[];

  @ApiProperty({ example: 9 })
  searchesRemainingToday!: number;

  @ApiProperty({ example: 10 })
  dailySearchLimit!: number;
}

export const CURATED_VIBE_SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export class CuratedVibeSlugParamDto {
  @ApiProperty({
    description: "URL slug of a published curated vibe collection",
    example: "rainy-night-neo-noir-tokyo",
    maxLength: 120,
  })
  @IsString()
  @MaxLength(120)
  @Matches(CURATED_VIBE_SLUG_REGEX, {
    message: "slug must be a lowercase kebab-case identifier",
  })
  slug!: string;
}

export class CuratedVibeSummaryDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty({ example: "rainy-night-neo-noir-tokyo" })
  slug!: string;

  @ApiProperty({ example: "Rainy Night Neo Noir in Tokyo" })
  title!: string;

  @ApiProperty({
    example:
      "Neon reflections, quiet hotel lobbies, and hypnotic late night cinema set in rain soaked cities.",
  })
  description!: string;

  @ApiProperty({ example: "Rainy night neo noir in Tokyo" })
  prompt!: string;

  @ApiProperty({ example: 9 })
  movieCount!: number;

  @ApiProperty({
    type: [String],
    description: "Up to 4 ordered TMDB poster_path values for collage previews",
    example: ["/gajva2L0rPYkEWjzgFlBXCAVBE5.jpg"],
  })
  previewPosters!: string[];

  @ApiProperty({ format: "date-time" })
  updatedAt!: string;
}

export class CuratedVibeListResponseDto {
  @ApiProperty({ type: [CuratedVibeSummaryDto] })
  items!: CuratedVibeSummaryDto[];

  @ApiProperty({ example: "https://image.tmdb.org/t/p/" })
  imageBaseUrl!: string;
}

export class CuratedVibeMovieItemDto {
  @ApiProperty({ example: 1 })
  rank!: number;

  @ApiProperty({
    example:
      "Neon drenched rain, lonely hotel rooms, and hypnotic pacing capture late night Tokyo.",
  })
  reason!: string;

  @ApiProperty({ type: RecommendationMovieDto })
  movie!: RecommendationMovieDto;
}

export class CuratedVibeDetailDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty({ example: "rainy-night-neo-noir-tokyo" })
  slug!: string;

  @ApiProperty({ example: "Rainy Night Neo Noir in Tokyo" })
  title!: string;

  @ApiProperty({
    example:
      "Neon reflections, quiet hotel lobbies, and hypnotic late night cinema set in rain soaked cities.",
  })
  description!: string;

  @ApiProperty({ example: "Rainy night neo noir in Tokyo" })
  prompt!: string;

  @ApiProperty({ format: "date-time" })
  updatedAt!: string;

  @ApiProperty({ example: "https://image.tmdb.org/t/p/" })
  imageBaseUrl!: string;

  @ApiProperty({ type: [CuratedVibeMovieItemDto] })
  items!: CuratedVibeMovieItemDto[];
}
