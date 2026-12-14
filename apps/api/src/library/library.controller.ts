import type { User } from "@movie-app/db";
import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Put, Query } from "@nestjs/common";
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
import {
  LibraryMoviesResponseDto,
  ListLibraryMoviesQueryDto,
  MovieLibraryStateResponseDto,
  RemoveLibraryMovieResponseDto,
  UpsertLibraryMovieDto,
  UpsertLibraryMovieResponseDto,
} from "./library.dto";
import { LibraryService } from "./library.service";

@ApiTags("library")
@ApiBearerAuth()
@Throttle({ default: { limit: 60, ttl: 60_000 } })
@Controller("library/movies")
export class LibraryController {
  constructor(private readonly libraryService: LibraryService) {}

  @Get()
  @ApiOperation({
    summary: "List the signed in user's watchlist, watched, or dismissed movies",
  })
  @ApiOkResponse({ type: LibraryMoviesResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  @ApiTooManyRequestsResponse({ type: ErrorResponseDto })
  listMovies(
    @CurrentUser() user: User,
    @Query() query: ListLibraryMoviesQueryDto,
  ): Promise<LibraryMoviesResponseDto> {
    return this.libraryService.listMovies(user.id, query);
  }

  @Get(":movieId")
  @ApiOperation({
    summary: "Get the signed in user's library status and active AI pick reason for a movie",
  })
  @ApiParam({ name: "movieId", format: "uuid" })
  @ApiOkResponse({ type: MovieLibraryStateResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  @ApiTooManyRequestsResponse({ type: ErrorResponseDto })
  getMovieState(
    @CurrentUser() user: User,
    @Param("movieId", new ParseUUIDPipe()) movieId: string,
  ): Promise<MovieLibraryStateResponseDto> {
    return this.libraryService.getMovieState(user.id, movieId);
  }

  @Put(":movieId")
  @ApiOperation({
    summary: "Set a movie's library status (watchlist, watched, or dismissed)",
  })
  @ApiParam({ name: "movieId", format: "uuid" })
  @ApiOkResponse({ type: UpsertLibraryMovieResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiTooManyRequestsResponse({ type: ErrorResponseDto })
  upsertMovie(
    @CurrentUser() user: User,
    @Param("movieId", new ParseUUIDPipe()) movieId: string,
    @Body() dto: UpsertLibraryMovieDto,
  ): Promise<UpsertLibraryMovieResponseDto> {
    return this.libraryService.upsertMovie(user.id, movieId, dto);
  }

  @Delete(":movieId")
  @ApiOperation({
    summary: "Remove a movie from the user's watchlist, watched, or dismissed list",
  })
  @ApiParam({ name: "movieId", format: "uuid" })
  @ApiOkResponse({ type: RemoveLibraryMovieResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  @ApiTooManyRequestsResponse({ type: ErrorResponseDto })
  removeMovie(
    @CurrentUser() user: User,
    @Param("movieId", new ParseUUIDPipe()) movieId: string,
  ): Promise<RemoveLibraryMovieResponseDto> {
    return this.libraryService.removeMovie(user.id, movieId);
  }
}
