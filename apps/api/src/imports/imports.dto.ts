import { ApiProperty } from "@nestjs/swagger";
import { BackgroundJobDto } from "../recommendations/recommendations.dto";

export class LetterboxdImportResponseDto {
  @ApiProperty({ format: "uuid" })
  jobId!: string;

  @ApiProperty({ enum: ["queued", "running", "completed", "failed"] })
  status!: "queued" | "running" | "completed" | "failed";

  @ApiProperty({ example: 4 })
  importsRemainingToday!: number;
}

export class LatestLetterboxdImportResponseDto {
  @ApiProperty({ type: BackgroundJobDto, nullable: true })
  job!: BackgroundJobDto | null;

  @ApiProperty({ example: 4 })
  importsRemainingToday!: number;

  @ApiProperty({ example: 5 })
  dailyImportLimit!: number;
}
