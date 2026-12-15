import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import { IsIn, IsOptional, IsString, IsUUID, MaxLength } from "class-validator";
import { RecommendationMovieDto } from "../recommendations/recommendations.dto";
import {
  MAX_ACTIVE_SHARE_LINKS,
  MAX_SHARE_TITLE_LENGTH,
  SHARE_TARGET_TYPES,
  type ShareTargetType,
} from "./shares.constants";

export function sanitizeShareTitle(value: unknown): unknown {
  if (value === null || value === undefined) {
    return undefined;
  }
  if (typeof value !== "string") {
    return value;
  }
  let cleaned = "";
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code === 0x09 || code === 0x0a || code === 0x0d) {
      cleaned += " ";
    } else if (code >= 0x20 && code !== 0x7f) {
      cleaned += value[i] ?? "";
    }
  }
  const normalized = cleaned.replace(/\s+/g, " ").trim();
  return normalized.length > 0 ? normalized : undefined;
}

export class CreateShareLinkDto {
  @ApiProperty({ enum: SHARE_TARGET_TYPES })
  @IsIn(SHARE_TARGET_TYPES)
  targetType!: ShareTargetType;

  @ApiPropertyOptional({
    format: "uuid",
    description: "Required when targetType is vibe_search; must be omitted for watchlist",
  })
  @Transform(({ value }) => (value === null ? undefined : value))
  @IsOptional()
  @IsUUID()
  vibeSearchId?: string;

  @ApiPropertyOptional({
    maxLength: MAX_SHARE_TITLE_LENGTH,
    example: "Friday night sci-fi marathon",
  })
  @Transform(({ value }) => sanitizeShareTitle(value))
  @IsOptional()
  @IsString()
  @MaxLength(MAX_SHARE_TITLE_LENGTH)
  title?: string;
}

export class ShareLinkDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty({ example: "aB3dE5fG7h" })
  slug!: string;

  @ApiProperty({ enum: SHARE_TARGET_TYPES })
  targetType!: ShareTargetType;

  @ApiProperty({ type: String, format: "uuid", nullable: true })
  vibeSearchId!: string | null;

  @ApiProperty({ example: "Shared Watchlist" })
  title!: string;

  @ApiProperty({ format: "date-time" })
  createdAt!: string;
}

export class ShareLinksListResponseDto {
  @ApiProperty({ type: [ShareLinkDto] })
  links!: ShareLinkDto[];

  @ApiProperty({ example: MAX_ACTIVE_SHARE_LINKS })
  maxActiveLinks!: number;
}

export class RevokeShareLinkResponseDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty({ example: true })
  revoked!: boolean;
}

export class SharedMovieItemDto {
  @ApiProperty({ type: RecommendationMovieDto })
  movie!: RecommendationMovieDto;

  @ApiProperty({ type: String, nullable: true })
  reason!: string | null;

  @ApiProperty({ type: Number, nullable: true })
  rank!: number | null;
}

export class PublicShareDetailDto {
  @ApiProperty({ example: "aB3dE5fG7h" })
  slug!: string;

  @ApiProperty({ enum: SHARE_TARGET_TYPES })
  targetType!: ShareTargetType;

  @ApiProperty({ example: "Shared Watchlist" })
  title!: string;

  @ApiProperty({ type: String, nullable: true })
  prompt!: string | null;

  @ApiProperty({ type: String, nullable: true })
  ownerDisplayName!: string | null;

  @ApiProperty({ format: "date-time" })
  createdAt!: string;

  @ApiProperty({ example: 12 })
  totalCount!: number;

  @ApiProperty({ example: "https://image.tmdb.org/t/p/" })
  imageBaseUrl!: string;

  @ApiProperty({ type: [SharedMovieItemDto] })
  items!: SharedMovieItemDto[];
}
