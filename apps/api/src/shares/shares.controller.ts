import type { User } from "@movie-app/db";
import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post } from "@nestjs/common";
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiCreatedResponse,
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
import { Public } from "../common/decorators/public.decorator";
import { ErrorResponseDto } from "../common/dto/error-response.dto";
import {
  CreateShareLinkDto,
  PublicShareDetailDto,
  RevokeShareLinkResponseDto,
  ShareLinkDto,
  ShareLinksListResponseDto,
} from "./shares.dto";
import { SharesService } from "./shares.service";

@ApiTags("shares")
@Controller("shares")
export class SharesController {
  constructor(private readonly sharesService: SharesService) {}

  @Post()
  @ApiBearerAuth()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({
    summary:
      "Create or reuse an active public share link for the user's watchlist or a vibe search",
  })
  @ApiCreatedResponse({ type: ShareLinkDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiTooManyRequestsResponse({ type: ErrorResponseDto })
  createOrReuseLink(
    @CurrentUser() user: User,
    @Body() dto: CreateShareLinkDto,
  ): Promise<ShareLinkDto> {
    return this.sharesService.createOrReuseLink(user.id, dto);
  }

  @Get()
  @ApiBearerAuth()
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({
    summary: "List the signed in user's active public share links",
  })
  @ApiOkResponse({ type: ShareLinksListResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  @ApiTooManyRequestsResponse({ type: ErrorResponseDto })
  listLinks(@CurrentUser() user: User): Promise<ShareLinksListResponseDto> {
    return this.sharesService.listLinks(user.id);
  }

  @Get("public/:slug")
  @Public()
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({
    summary: "Fetch a public read only shared watchlist or vibe search by slug",
  })
  @ApiParam({ name: "slug", example: "aB3dE5fG7h" })
  @ApiOkResponse({ type: PublicShareDetailDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiTooManyRequestsResponse({ type: ErrorResponseDto })
  getPublicShare(@Param("slug") slug: string): Promise<PublicShareDetailDto> {
    return this.sharesService.getPublicShare(slug);
  }

  @Delete(":id")
  @ApiBearerAuth()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({
    summary: "Revoke a share link owned by the signed in user",
  })
  @ApiParam({ name: "id", format: "uuid" })
  @ApiOkResponse({ type: RevokeShareLinkResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiTooManyRequestsResponse({ type: ErrorResponseDto })
  revokeLink(
    @CurrentUser() user: User,
    @Param("id", new ParseUUIDPipe()) id: string,
  ): Promise<RevokeShareLinkResponseDto> {
    return this.sharesService.revokeLink(user.id, id);
  }
}
