import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import {
  Equals,
  IsBoolean,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from "class-validator";

export class MeResponseDto {
  @ApiProperty({ example: "11111111-2222-3333-4444-555555555555" })
  id: string;

  @ApiProperty({ example: "ada@example.com" })
  email: string;

  @ApiProperty({ type: String, nullable: true, example: "Ada Lovelace" })
  displayName: string | null;

  @ApiProperty({ example: "DE" })
  region: string;

  @ApiProperty({ type: String, nullable: true, example: null })
  onboardingCompletedAt: string | null;

  @ApiProperty({ example: false })
  analyticsConsent: boolean;

  @ApiProperty({ type: String, nullable: true, example: null })
  analyticsConsentUpdatedAt: string | null;

  @ApiProperty({ type: String, nullable: true, example: null })
  deletedAt: string | null;

  @ApiProperty({ type: String, nullable: true, example: null })
  purgeAfter: string | null;

  @ApiProperty({ example: "2026-12-11T12:00:00.000Z" })
  createdAt: string;
}

export class UpdateMeDto {
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 80, example: "Ada Lovelace" })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (value === null || value === undefined || typeof value !== "string") {
      return value;
    }
    const trimmed = value.trim();
    return trimmed.length === 0 ? null : trimmed;
  })
  @ValidateIf((_object: unknown, value: unknown) => value !== null && value !== undefined)
  @IsString()
  @MaxLength(80)
  displayName?: string | null;

  @ApiPropertyOptional({ example: "DE", description: "Two letter uppercase ISO country code" })
  @ValidateIf((_object: unknown, value: unknown) => value !== undefined)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === "string" ? value.trim().toUpperCase() : value,
  )
  @IsString({ message: "region must be a two letter uppercase ISO country code" })
  @Matches(/^[A-Z]{2}$/, {
    message: "region must be a two letter uppercase ISO country code",
  })
  region?: string;

  @ApiPropertyOptional({
    example: true,
    description: "Whether the user opted in to product analytics",
  })
  @ValidateIf((_object: unknown, value: unknown) => value !== undefined)
  @IsBoolean({ message: "analyticsConsent must be a boolean" })
  analyticsConsent?: boolean;
}

export class DeleteMeDto {
  @ApiProperty({
    example: "DELETE",
    description: 'Must equal "DELETE" to confirm account deletion',
  })
  @Equals("DELETE", { message: 'confirmation must equal "DELETE"' })
  confirmation: string;
}

export class DeleteMeResponseDto {
  @ApiProperty({ example: "2026-12-11T12:00:00.000Z" })
  deletedAt: string;

  @ApiProperty({ example: "2027-01-10T12:00:00.000Z" })
  purgeAfter: string;
}
