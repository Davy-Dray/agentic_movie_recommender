import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  Req,
} from "@nestjs/common";
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import type { AuthenticatedRequest, AuthenticatedUser } from "../auth/auth.types";
import { AllowSoftDeleted } from "../common/decorators/allow-soft-deleted.decorator";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { ErrorResponseDto } from "../common/dto/error-response.dto";
import { DeleteMeDto, DeleteMeResponseDto, MeResponseDto, UpdateMeDto } from "./account.dto";
import { AccountService } from "./account.service";

@ApiTags("account")
@ApiBearerAuth()
@ApiUnauthorizedResponse({ type: ErrorResponseDto })
@Controller("me")
export class AccountController {
  constructor(private readonly accountService: AccountService) {}

  @Get()
  @AllowSoftDeleted()
  @ApiOperation({ summary: "Get the current authenticated user profile" })
  @ApiOkResponse({ type: MeResponseDto })
  getMe(@CurrentUser() user: AuthenticatedUser): MeResponseDto {
    return this.accountService.toMeResponse(user);
  }

  @Patch()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: "Update display name, streaming region, and analytics consent" })
  @ApiOkResponse({ type: MeResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  updateMe(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateMeDto,
    @Req() request: AuthenticatedRequest,
  ): Promise<MeResponseDto> {
    return this.accountService.updateProfile(user, dto, {
      ip: request.ip ?? null,
      userAgent: request.headers["user-agent"] ?? null,
    });
  }

  @Delete()
  @AllowSoftDeleted()
  @Throttle({ default: { limit: 5, ttl: 3_600_000 } })
  @ApiOperation({ summary: "Schedule account for 30 day soft delete (idempotent)" })
  @ApiOkResponse({ type: DeleteMeResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  deleteMe(
    @CurrentUser() user: AuthenticatedUser,
    @Body() _dto: DeleteMeDto,
    @Req() request: AuthenticatedRequest,
  ): Promise<DeleteMeResponseDto> {
    return this.accountService.scheduleSoftDelete(user, {
      ip: request.ip ?? null,
      userAgent: request.headers["user-agent"] ?? null,
    });
  }

  @Post("restore")
  @AllowSoftDeleted()
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 3_600_000 } })
  @ApiOperation({ summary: "Restore a soft deleted account within the 30 day window" })
  @ApiOkResponse({ type: MeResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  restoreMe(
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: AuthenticatedRequest,
  ): Promise<MeResponseDto> {
    return this.accountService.restoreAccount(user, {
      ip: request.ip ?? null,
      userAgent: request.headers["user-agent"] ?? null,
    });
  }
}
