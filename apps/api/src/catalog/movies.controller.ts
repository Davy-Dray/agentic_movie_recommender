import type { User } from "@movie-app/db";
import { Controller, Get, Param, Query, Req } from "@nestjs/common";
import {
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
import type { AuthenticatedRequest } from "../auth/auth.types";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { OptionalAuth } from "../common/decorators/optional-auth.decorator";
import { Public } from "../common/decorators/public.decorator";
import { ErrorResponseDto } from "../common/dto/error-response.dto";
import {
  MovieDetailDto,
  MovieRegionQueryDto,
  MovieSearchQueryDto,
  MovieSearchResponseDto,
  MovieSitemapResponseDto,
  MovieTmdbIdParamDto,
} from "./catalog.dto";
import { CatalogService } from "./catalog.service";

@ApiTags("catalog")
@Controller("movies")
export class MoviesController {
  constructor(private readonly catalogService: CatalogService) {}

  @Get("search")
  @ApiBearerAuth()
  @Throttle({ default: { ttl: 60_000, limit: 30 } })
  @ApiOperation({ summary: "Search TMDB movies by title and optional release year" })
  @ApiOkResponse({ type: MovieSearchResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  @ApiTooManyRequestsResponse({ type: ErrorResponseDto })
  @ApiServiceUnavailableResponse({ type: ErrorResponseDto })
  async searchMovies(@Query() query: MovieSearchQueryDto): Promise<MovieSearchResponseDto> {
    return this.catalogService.searchMovies(query.q, query.year, query.page ?? 1);
  }

  @Get("tmdb/:tmdbId")
  @ApiBearerAuth()
  @Throttle({ default: { ttl: 60_000, limit: 30 } })
  @ApiOperation({ summary: "Fetch or cache a movie by TMDB ID with regional watch providers" })
  @ApiOkResponse({ type: MovieDetailDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiTooManyRequestsResponse({ type: ErrorResponseDto })
  @ApiServiceUnavailableResponse({ type: ErrorResponseDto })
  async getByTmdbId(
    @Param() params: MovieTmdbIdParamDto,
    @Query() query: MovieRegionQueryDto,
    @CurrentUser() user: User,
  ): Promise<MovieDetailDto> {
    const region = query.region ?? user.region;
    return this.catalogService.getOrFetchMovieByTmdbId(params.tmdbId, region);
  }

  @Get("sitemap")
  @Public()
  @Throttle({ default: { ttl: 60_000, limit: 60 } })
  @ApiOperation({
    summary: "List cached movie slugs and update timestamps for public sitemap generation",
  })
  @ApiOkResponse({ type: MovieSitemapResponseDto })
  @ApiTooManyRequestsResponse({ type: ErrorResponseDto })
  async getSitemap(): Promise<MovieSitemapResponseDto> {
    return this.catalogService.getSitemapMovies();
  }

  @Get(":idOrSlug")
  @Public()
  @OptionalAuth()
  @Throttle({ default: { ttl: 60_000, limit: 60 } })
  @ApiOperation({ summary: "Get a cached movie by UUID or slug with regional watch providers" })
  @ApiParam({ name: "idOrSlug", description: "Local movie UUID or URL slug" })
  @ApiOkResponse({ type: MovieDetailDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiTooManyRequestsResponse({ type: ErrorResponseDto })
  @ApiServiceUnavailableResponse({ type: ErrorResponseDto })
  async getByIdOrSlug(
    @Param("idOrSlug") idOrSlug: string,
    @Query() query: MovieRegionQueryDto,
    @Req() request: AuthenticatedRequest,
  ): Promise<MovieDetailDto> {
    return this.catalogService.getMovieByIdOrSlug(
      idOrSlug,
      query.region,
      request.jwtIdentity?.userId,
    );
  }
}
