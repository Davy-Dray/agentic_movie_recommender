import { Injectable, NotFoundException } from "@nestjs/common";
import { TMDB_IMAGE_BASE_URL } from "../catalog/catalog.constants";
import {
  DEFAULT_LIBRARY_LIMIT,
  type LibraryMoviesResponseDto,
  type ListLibraryMoviesQueryDto,
  type MovieLibraryStateResponseDto,
  type RemoveLibraryMovieResponseDto,
  type UpsertLibraryMovieDto,
  type UpsertLibraryMovieResponseDto,
} from "./library.dto";
import { LibraryRepository } from "./library.repository";

@Injectable()
export class LibraryService {
  constructor(private readonly repo: LibraryRepository) {}

  async listMovies(
    userId: string,
    query: ListLibraryMoviesQueryDto,
  ): Promise<LibraryMoviesResponseDto> {
    const status = query.status ?? "watchlist";
    const sort = query.sort ?? "recent";
    const limit = query.limit ?? DEFAULT_LIBRARY_LIMIT;
    const offset = query.offset ?? 0;

    const result = await this.repo.listUserMovies(userId, {
      status,
      sort,
      limit,
      offset,
    });

    return {
      items: result.items.map((item) => ({
        id: item.id,
        status: item.status,
        createdAt: item.createdAt.toISOString(),
        updatedAt: item.updatedAt.toISOString(),
        movie: {
          id: item.movie.id,
          tmdbId: item.movie.tmdbId,
          slug: item.movie.slug,
          title: item.movie.title,
          releaseYear: item.movie.releaseYear,
          runtimeMinutes: item.movie.runtimeMinutes,
          posterPath: item.movie.posterPath,
          genres: item.genres,
        },
      })),
      counts: result.counts,
      total: result.total,
      hasMore: result.hasMore,
      nextOffset: result.nextOffset,
      imageBaseUrl: TMDB_IMAGE_BASE_URL,
    };
  }

  async upsertMovie(
    userId: string,
    movieId: string,
    dto: UpsertLibraryMovieDto,
  ): Promise<UpsertLibraryMovieResponseDto> {
    const updated = await this.repo.upsertUserMovie(userId, movieId, dto.status);
    if (!updated) {
      throw new NotFoundException({
        code: "MOVIE_NOT_FOUND",
        message: "Movie not found",
      });
    }

    return {
      movieId: updated.movieId,
      status: updated.status,
      updatedAt: updated.updatedAt.toISOString(),
    };
  }

  async removeMovie(userId: string, movieId: string): Promise<RemoveLibraryMovieResponseDto> {
    await this.repo.deleteUserMovie(userId, movieId);
    return {
      movieId,
      status: null,
    };
  }

  async getMovieState(userId: string, movieId: string): Promise<MovieLibraryStateResponseDto> {
    return this.repo.getUserMovieState(userId, movieId);
  }
}
