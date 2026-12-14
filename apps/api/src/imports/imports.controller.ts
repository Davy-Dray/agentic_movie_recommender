import type { User } from "@movie-app/db";
import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  UploadedFile,
  UseFilters,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import {
  ApiAcceptedResponse,
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiPayloadTooLargeResponse,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { ErrorResponseDto } from "../common/dto/error-response.dto";
import { MAX_CSV_FILE_BYTES } from "./imports.constants";
import { LatestLetterboxdImportResponseDto, LetterboxdImportResponseDto } from "./imports.dto";
import { ImportsService, type UploadedCsvFile } from "./imports.service";
import { CsvUploadExceptionFilter } from "./multer-exception.filter";

@ApiTags("imports")
@ApiBearerAuth()
@Controller("imports/letterboxd")
export class ImportsController {
  constructor(private readonly importsService: ImportsService) {}

  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  @UseFilters(CsvUploadExceptionFilter)
  @UseInterceptors(
    FileInterceptor("file", {
      limits: { fileSize: MAX_CSV_FILE_BYTES, files: 1 },
    }),
  )
  @ApiConsumes("multipart/form-data")
  @ApiBody({
    schema: {
      type: "object",
      required: ["file"],
      properties: {
        file: {
          type: "string",
          format: "binary",
          description: "Letterboxd ratings.csv or diary.csv export (max 2 MiB)",
        },
      },
    },
  })
  @ApiOperation({ summary: "Upload a Letterboxd ratings.csv or diary.csv export for async import" })
  @ApiAcceptedResponse({ type: LetterboxdImportResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  @ApiPayloadTooLargeResponse({ type: ErrorResponseDto })
  @ApiTooManyRequestsResponse({ type: ErrorResponseDto })
  @ApiServiceUnavailableResponse({ type: ErrorResponseDto })
  async uploadLetterboxdCsv(
    @CurrentUser() user: User,
    @UploadedFile() file: UploadedCsvFile | undefined,
  ): Promise<LetterboxdImportResponseDto> {
    return this.importsService.startLetterboxdImport(user.id, file);
  }

  @Get("latest")
  @Throttle({ default: { ttl: 60_000, limit: 60 } })
  @ApiOperation({
    summary: "Get the user's most recent Letterboxd import job and remaining daily quota",
  })
  @ApiOkResponse({ type: LatestLetterboxdImportResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  @ApiTooManyRequestsResponse({ type: ErrorResponseDto })
  async getLatestImport(@CurrentUser() user: User): Promise<LatestLetterboxdImportResponseDto> {
    return this.importsService.getLatestImport(user.id);
  }
}
