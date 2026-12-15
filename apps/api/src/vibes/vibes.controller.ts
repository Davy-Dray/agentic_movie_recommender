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
import { Public } from "../common/decorators/public.decorator";
import { ErrorResponseDto } from "../common/dto/error-response.dto";
import {
  CuratedVibeDetailDto,
  CuratedVibeListResponseDto,
  CuratedVibeSlugParamDto,
  VibeHistoryQueryDto,
  VibeHistoryResponseDto,
  VibeSearchDetailDto,
  VibeSearchRequestDto,
} from "./vibes.dto";
import { VibesService } from "./vibes.service";

@ApiTags("vibes")
@Controller("vibes")
export class VibesController {
  constructor(private readonly vibesService: VibesService) {}

  @Post("search")
  @ApiBearerAuth()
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
  @ApiBearerAuth()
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

  @Get("curated")
  @Public()
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({
    summary: "List published curated vibe collections for public discovery and sitemap generation",
  })
  @ApiOkResponse({ type: CuratedVibeListResponseDto })
  @ApiTooManyRequestsResponse({ type: ErrorResponseDto })
  listCuratedVibes(): Promise<CuratedVibeListResponseDto> {
    return this.vibesService.listCuratedVibes();
  }

  @Get("curated/:slug")
  @Public()
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({
    summary: "Get a published curated vibe collection and its ranked movies by slug",
  })
  @ApiParam({ name: "slug", example: "rainy-night-neo-noir-tokyo" })
  @ApiOkResponse({ type: CuratedVibeDetailDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiTooManyRequestsResponse({ type: ErrorResponseDto })
  getCuratedVibeBySlug(@Param() params: CuratedVibeSlugParamDto): Promise<CuratedVibeDetailDto> {
    return this.vibesService.getCuratedVibeBySlug(params.slug);
  }

  @Get(":id")
  @ApiBearerAuth()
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
