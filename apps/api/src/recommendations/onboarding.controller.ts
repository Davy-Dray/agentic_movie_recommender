import type { User } from "@movie-app/db";
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from "@nestjs/common";
import {
  ApiAcceptedResponse,
  ApiBadRequestResponse,
  ApiBearerAuth,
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
import { OnboardingService } from "./onboarding.service";
import {
  CompleteOnboardingResponseDto,
  OnboardingDeckResponseDto,
  OnboardingPreviewResponseDto,
  RecordSwipeDto,
  RecordSwipeResponseDto,
  ResetSkipsResponseDto,
  UndoSwipeResponseDto,
} from "./recommendations.dto";

@ApiTags("onboarding")
@Controller("onboarding")
export class OnboardingController {
  constructor(private readonly onboardingService: OnboardingService) {}

  @Get("preview")
  @Public()
  @Throttle({ default: { ttl: 60_000, limit: 60 } })
  @ApiOperation({ summary: "Public preview of starter deck movies for the signed out home hero" })
  @ApiOkResponse({ type: OnboardingPreviewResponseDto })
  @ApiTooManyRequestsResponse({ type: ErrorResponseDto })
  async getPreview(): Promise<OnboardingPreviewResponseDto> {
    return this.onboardingService.getPreview();
  }

  @Get("deck")
  @ApiBearerAuth()
  @Throttle({ default: { ttl: 60_000, limit: 60 } })
  @ApiOperation({ summary: "Get remaining unswiped starter deck films and onboarding progress" })
  @ApiOkResponse({ type: OnboardingDeckResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  @ApiTooManyRequestsResponse({ type: ErrorResponseDto })
  async getDeck(@CurrentUser() user: User): Promise<OnboardingDeckResponseDto> {
    return this.onboardingService.getDeck(user.id);
  }

  @Post("swipes")
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @Throttle({ default: { ttl: 60_000, limit: 120 } })
  @ApiOperation({ summary: "Record or update a starter deck swipe signal" })
  @ApiOkResponse({ type: RecordSwipeResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiTooManyRequestsResponse({ type: ErrorResponseDto })
  async recordSwipe(
    @CurrentUser() user: User,
    @Body() dto: RecordSwipeDto,
  ): Promise<RecordSwipeResponseDto> {
    return this.onboardingService.recordSwipe(user.id, dto.movieId, dto.sentiment);
  }

  @Post("swipes/reset-skips")
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @Throttle({ default: { ttl: 60_000, limit: 20 } })
  @ApiOperation({ summary: "Clear skipped swipe signals so the user can review skipped films" })
  @ApiOkResponse({ type: ResetSkipsResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  @ApiTooManyRequestsResponse({ type: ErrorResponseDto })
  async resetSkips(@CurrentUser() user: User): Promise<ResetSkipsResponseDto> {
    return this.onboardingService.resetSkips(user.id);
  }

  @Delete("swipes/:movieId")
  @ApiBearerAuth()
  @Throttle({ default: { ttl: 60_000, limit: 60 } })
  @ApiOperation({ summary: "Undo a starter deck swipe for a specific movie" })
  @ApiParam({ name: "movieId", format: "uuid" })
  @ApiOkResponse({ type: UndoSwipeResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  @ApiTooManyRequestsResponse({ type: ErrorResponseDto })
  async undoSwipe(
    @CurrentUser() user: User,
    @Param("movieId", new ParseUUIDPipe()) movieId: string,
  ): Promise<UndoSwipeResponseDto> {
    return this.onboardingService.undoSwipe(user.id, movieId);
  }

  @Post("complete")
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiBearerAuth()
  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  @ApiOperation({ summary: "Complete onboarding and enqueue initial recommendation generation" })
  @ApiAcceptedResponse({ type: CompleteOnboardingResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  @ApiTooManyRequestsResponse({ type: ErrorResponseDto })
  @ApiServiceUnavailableResponse({ type: ErrorResponseDto })
  async completeOnboarding(@CurrentUser() user: User): Promise<CompleteOnboardingResponseDto> {
    return this.onboardingService.completeOnboarding(user.id);
  }
}
