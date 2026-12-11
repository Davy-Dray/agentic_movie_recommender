import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";

export class ErrorResponseDto {
  @ApiProperty({ example: 400 })
  statusCode: number;

  @ApiProperty({ example: "Bad Request" })
  error: string;

  @ApiPropertyOptional({ example: "ACCOUNT_SCHEDULED_FOR_DELETION" })
  code?: string;

  @ApiProperty({ example: "Validation failed" })
  message: string;

  @ApiPropertyOptional({ type: [String], example: ["email must be an email"] })
  details?: string[];

  @ApiProperty({ example: "/v1/health" })
  path: string;

  @ApiProperty({ example: "2026-12-08T18:00:00.000Z" })
  timestamp: string;
}
