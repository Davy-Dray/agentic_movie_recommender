import type { User } from "@movie-app/db";
import { Controller, Get, HttpCode, HttpStatus, Post } from "@nestjs/common";
import {
  ApiAcceptedResponse,
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { ErrorResponseDto } from "../common/dto/error-response.dto";
import {
  RecommendationsFeedResponseDto,
  RefreshRecommendationsResponseDto,
} from "./recommendations.dto";
import { RecommendationsService } from "./recommendations.service";

@ApiTags("recommendations")
@ApiBearerAuth()
@Controller("recommendations")
export class RecommendationsController {
  constructor(private readonly recommendationsService: RecommendationsService) {}

  @Get()
  @Throttle({ default: { ttl: 60_000, limit: 60 } })
  @ApiOperation({ summary: "Get the signed in user's personalized recommendation feed" })
  @ApiOkResponse({ type: RecommendationsFeedResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  @ApiTooManyRequestsResponse({ type: ErrorResponseDto })
  async getFeed(@CurrentUser() user: User): Promise<RecommendationsFeedResponseDto> {
    return this.recommendationsService.getFeed(user.id);
  }

  @Post("refresh")
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  @ApiOperation({ summary: "Enqueue a background refresh of personalized recommendations" })
  @ApiAcceptedResponse({ type: RefreshRecommendationsResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  @ApiTooManyRequestsResponse({ type: ErrorResponseDto })
  @ApiServiceUnavailableResponse({ type: ErrorResponseDto })
  async refresh(@CurrentUser() user: User): Promise<RefreshRecommendationsResponseDto> {
    return this.recommendationsService.triggerRefresh(user.id);
  }
}
