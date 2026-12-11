import { Controller, Get } from "@nestjs/common";
import {
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
} from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import { Public } from "../common/decorators/public.decorator";
import { ErrorResponseDto } from "../common/dto/error-response.dto";
import { GenresResponseDto } from "./catalog.dto";
import { CatalogService } from "./catalog.service";

@ApiTags("catalog")
@Controller("genres")
export class GenresController {
  constructor(private readonly catalogService: CatalogService) {}

  @Get()
  @Public()
  @Throttle({ default: { ttl: 60_000, limit: 60 } })
  @ApiOperation({ summary: "List all cached TMDB movie genres" })
  @ApiOkResponse({ type: GenresResponseDto })
  @ApiTooManyRequestsResponse({ type: ErrorResponseDto })
  @ApiServiceUnavailableResponse({ type: ErrorResponseDto })
  async listGenres(): Promise<GenresResponseDto> {
    const genres = await this.catalogService.getGenres();
    return { genres };
  }
}
