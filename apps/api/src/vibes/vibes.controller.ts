import type { User } from "@movie-app/db";
import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from "@nestjs/common";
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { ErrorResponseDto } from "../common/dto/error-response.dto";
import {
  VibeHistoryQueryDto,
  VibeHistoryResponseDto,
  VibeSearchDetailDto,
  VibeSearchRequestDto,
} from "./vibes.dto";
import { VibesService } from "./vibes.service";

@ApiTags("vibes")
@ApiBearerAuth()
@Controller("vibes")
export class VibesController {
  constructor(private readonly vibesService: VibesService) {}

  @Post("search")
  @Throttle({ default: { limit: 15, ttl: 60_000 } })
  @ApiOperation({
    summary: "Search for movies matching a natural language mood, setting, or feeling",
  })
  @ApiCreatedResponse({ type: VibeSearchDetailDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  @ApiTooManyRequestsResponse({ type: ErrorResponseDto })
  @ApiServiceUnavailableResponse({ type: ErrorResponseDto })
  searchByVibe(
    @CurrentUser() user: User,
    @Body() dto: VibeSearchRequestDto,
  ): Promise<VibeSearchDetailDto> {
    return this.vibesService.searchByVibe(user.id, user.region, dto);
  }

  @Get("history")
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({
    summary: "List the signed in user's recent vibe searches and remaining daily quota",
  })
  @ApiOkResponse({ type: VibeHistoryResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  @ApiTooManyRequestsResponse({ type: ErrorResponseDto })
  getHistory(
    @CurrentUser() user: User,
    @Query() query: VibeHistoryQueryDto,
  ): Promise<VibeHistoryResponseDto> {
    return this.vibesService.getHistory(user.id, query.limit);
  }

  @Get(":id")
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({
    summary: "Reopen a past vibe search owned by the signed in user with live library statuses",
  })
  @ApiParam({ name: "id", format: "uuid" })
  @ApiOkResponse({ type: VibeSearchDetailDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiTooManyRequestsResponse({ type: ErrorResponseDto })
  getSearchById(
    @CurrentUser() user: User,
    @Param("id", new ParseUUIDPipe()) id: string,
  ): Promise<VibeSearchDetailDto> {
    return this.vibesService.getSearchById(user.id, id);
  }
}
