import {
  and,
  asc,
  type DbConnection,
  desc,
  eq,
  type Genre,
  inArray,
  type Movie,
  schema,
  sql,
} from "@movie-app/db";
import { Inject, Injectable } from "@nestjs/common";
import { DB_CONNECTION } from "../infrastructure/database/database.module";
import type { LibrarySort, LibraryStatus } from "./library.dto";

export interface LibraryCounts {
  watchlist: number;
  watched: number;
  dismissed: number;
}

export interface HydratedLibraryMovieRow {
  id: string;
  status: LibraryStatus;
  createdAt: Date;
  updatedAt: Date;
  movie: Movie;
  genres: Genre[];
}

export interface ListLibraryMoviesResult {
  items: HydratedLibraryMovieRow[];
  counts: LibraryCounts;
  total: number;
  hasMore: boolean;
  nextOffset: number | null;
}

@Injectable()
export class LibraryRepository {
  constructor(@Inject(DB_CONNECTION) private readonly dbConn: DbConnection) {}

  async upsertUserMovie(
    userId: string,
    movieId: string,
    status: LibraryStatus,
  ): Promise<{ movieId: string; status: LibraryStatus; updatedAt: Date } | null> {
    const [movie] = await this.dbConn.db
      .select({ id: schema.movies.id })
      .from(schema.movies)
      .where(eq(schema.movies.id, movieId))
      .limit(1);

    if (!movie) {
      return null;
    }

    const now = new Date();
    const [row] = await this.dbConn.db
      .insert(schema.userMovies)
      .values({
        userId,
        movieId,
        status,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [schema.userMovies.userId, schema.userMovies.movieId],
        set: {
          status,
          updatedAt: now,
        },
      })
      .returning({
        movieId: schema.userMovies.movieId,
        status: schema.userMovies.status,
        updatedAt: schema.userMovies.updatedAt,
      });

    if (!row) {
      return { movieId, status, updatedAt: now };
    }

    return {
      movieId: row.movieId,
      status: row.status,
      updatedAt: row.updatedAt,
    };
  }

  async deleteUserMovie(userId: string, movieId: string): Promise<void> {
    await this.dbConn.db
      .delete(schema.userMovies)
      .where(and(eq(schema.userMovies.userId, userId), eq(schema.userMovies.movieId, movieId)));
  }

  async getUserMovieState(
    userId: string,
    movieId: string,
  ): Promise<{
    movieId: string;
    status: LibraryStatus | null;
    recommendationReason: string | null;
  }> {
    const [[libraryRow], [recRow]] = await Promise.all([
      this.dbConn.db
        .select({ status: schema.userMovies.status })
        .from(schema.userMovies)
        .where(and(eq(schema.userMovies.userId, userId), eq(schema.userMovies.movieId, movieId)))
        .limit(1),
      this.dbConn.db
        .select({ reason: schema.userRecommendations.reason })
        .from(schema.userRecommendations)
        .where(
          and(
            eq(schema.userRecommendations.userId, userId),
            eq(schema.userRecommendations.movieId, movieId),
          ),
        )
        .limit(1),
    ]);

    return {
      movieId,
      status: libraryRow?.status ?? null,
      recommendationReason: recRow?.reason ?? null,
    };
  }

  async listUserMovies(
    userId: string,
    params: {
      status: LibraryStatus;
      sort: LibrarySort;
      limit: number;
      offset: number;
    },
  ): Promise<ListLibraryMoviesResult> {
    const orderBy =
      params.sort === "title"
        ? [sql`LOWER(${schema.movies.title}) ASC`, asc(schema.userMovies.movieId)]
        : params.sort === "year"
          ? [
              sql`${schema.movies.releaseYear} DESC NULLS LAST`,
              desc(schema.userMovies.updatedAt),
              asc(schema.userMovies.movieId),
            ]
          : [desc(schema.userMovies.updatedAt), asc(schema.userMovies.movieId)];

    const [countRows, pageRows] = await Promise.all([
      this.dbConn.db
        .select({
          status: schema.userMovies.status,
          count: sql<number>`count(*)::int`,
        })
        .from(schema.userMovies)
        .where(eq(schema.userMovies.userId, userId))
        .groupBy(schema.userMovies.status),
      this.dbConn.db
        .select({
          entry: schema.userMovies,
          movie: schema.movies,
        })
        .from(schema.userMovies)
        .innerJoin(schema.movies, eq(schema.userMovies.movieId, schema.movies.id))
        .where(
          and(eq(schema.userMovies.userId, userId), eq(schema.userMovies.status, params.status)),
        )
        .orderBy(...orderBy)
        .limit(params.limit)
        .offset(params.offset),
    ]);

    const counts: LibraryCounts = {
      watchlist: 0,
      watched: 0,
      dismissed: 0,
    };
    for (const row of countRows) {
      counts[row.status] = row.count;
    }

    const genresByMovieId = new Map<string, Genre[]>();
    if (pageRows.length > 0) {
      const movieIds = pageRows.map((row) => row.movie.id);
      const joinRows = await this.dbConn.db
        .select({
          movieId: schema.movieGenres.movieId,
          genre: schema.genres,
        })
        .from(schema.movieGenres)
        .innerJoin(schema.genres, eq(schema.movieGenres.genreId, schema.genres.id))
        .where(inArray(schema.movieGenres.movieId, movieIds))
        .orderBy(asc(schema.genres.name));

      for (const row of joinRows) {
        const list = genresByMovieId.get(row.movieId);
        if (list) {
          list.push(row.genre);
        } else {
          genresByMovieId.set(row.movieId, [row.genre]);
        }
      }
    }

    const items: HydratedLibraryMovieRow[] = pageRows.map((row) => ({
      id: row.entry.id,
      status: row.entry.status,
      createdAt: row.entry.createdAt,
      updatedAt: row.entry.updatedAt,
      movie: row.movie,
      genres: genresByMovieId.get(row.movie.id) ?? [],
    }));

    const total = counts[params.status];
    const hasMore = params.offset + items.length < total;
    const nextOffset = hasMore ? params.offset + items.length : null;

    return {
      items,
      counts,
      total,
      hasMore,
      nextOffset,
    };
  }
}
