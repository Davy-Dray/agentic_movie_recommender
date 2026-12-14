import type { User } from "@movie-app/db";
import { Controller, Get, Param, ParseUUIDPipe } from "@nestjs/common";
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { ErrorResponseDto } from "../common/dto/error-response.dto";
import { JobsService } from "./jobs.service";
import { BackgroundJobDto } from "./recommendations.dto";

@ApiTags("jobs")
@ApiBearerAuth()
@Controller("jobs")
export class JobsController {
  constructor(private readonly jobsService: JobsService) {}

  @Get(":jobId")
  @Throttle({ default: { ttl: 60_000, limit: 120 } })
  @ApiOperation({ summary: "Poll the status and progress of an owned background job" })
  @ApiParam({ name: "jobId", format: "uuid" })
  @ApiOkResponse({ type: BackgroundJobDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiTooManyRequestsResponse({ type: ErrorResponseDto })
  async getJob(
    @CurrentUser() user: User,
    @Param("jobId", new ParseUUIDPipe()) jobId: string,
  ): Promise<BackgroundJobDto> {
    return this.jobsService.getOwnedJob(user.id, jobId);
  }
}
