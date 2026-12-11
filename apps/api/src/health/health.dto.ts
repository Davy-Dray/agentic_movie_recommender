import { ApiProperty } from "@nestjs/swagger";

export class HealthChecksDto {
  @ApiProperty({ enum: ["ok", "error"], example: "ok" })
  database: "ok" | "error";

  @ApiProperty({ enum: ["ok", "error"], example: "ok" })
  redis: "ok" | "error";
}

export class HealthResponseDto {
  @ApiProperty({ enum: ["ok", "degraded"], example: "ok" })
  status: "ok" | "degraded";

  @ApiProperty({ type: HealthChecksDto })
  checks: HealthChecksDto;

  @ApiProperty({ example: "2026-12-08T18:00:00.000Z" })
  timestamp: string;
}
