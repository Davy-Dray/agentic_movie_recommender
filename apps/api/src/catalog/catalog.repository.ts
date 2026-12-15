import {
  and,
  asc,
  type DbConnection,
  desc,
  eq,
  type Genre,
  gte,
  inArray,
  isNotNull,
  type Movie,
  type MovieAvailability,
  schema,
  sql,
} from "@movie-app/db";
import { Inject, Injectable } from "@nestjs/common";
import { DB_CONNECTION } from "../infrastructure/database/database.module";
import { buildGenreSlug, UUID_REGEX } from "./catalog.constants";
import type {
  NormalizedMoviePayload,
  NormalizedRegionAvailability,
  TmdbGenreItem,
} from "./tmdb/tmdb.types";

export interface MovieWithDetails {
  movie: Movie;
  genres: Genre[];
  availability: MovieAvailability | null;
}

export interface MovieWithGenres {
  movie: Movie;
  genres: Genre[];
}

@Injectable()
export class CatalogRepository {
  constructor(@Inject(DB_CONNECTION) private readonly dbConn: DbConnection) {}

  async listGenres(): Promise<Genre[]> {
    return this.dbConn.db.select().from(schema.genres).orderBy(asc(schema.genres.name));
  }

  async upsertGenres(items: TmdbGenreItem[]): Promise<Genre[]> {
    if (items.length > 0) {
      await this.dbConn.db
        .insert(schema.genres)
        .values(
          items.map((item) => ({
            tmdbId: item.id,
            name: item.name.trim(),
            slug: buildGenreSlug(item.name.trim()) || `genre-${item.id}`,
          })),
        )
        .onConflictDoUpdate({
          target: schema.genres.tmdbId,
          set: {
            name: sql`excluded.name`,
            slug: sql`excluded.slug`,
          },
        });
    }
    return this.listGenres();
  }

  async findMovieWithDetailsByIdOrSlug(
    idOrSlug: string,
    region: string,
  ): Promise<MovieWithDetails | null> {
    const condition = UUID_REGEX.test(idOrSlug)
      ? eq(schema.movies.id, idOrSlug)
      : eq(schema.movies.slug, idOrSlug);

    const [movie] = await this.dbConn.db.select().from(schema.movies).where(condition).limit(1);
    if (!movie) {
      return null;
    }

    return this.hydrateMovieDetails(movie, region);
  }

  async findMovieWithDetailsByTmdbId(
    tmdbId: number,
    region: string,
  ): Promise<MovieWithDetails | null> {
    const [movie] = await this.dbConn.db
      .select()
      .from(schema.movies)
      .where(eq(schema.movies.tmdbId, tmdbId))
      .limit(1);
    if (!movie) {
      return null;
    }

    return this.hydrateMovieDetails(movie, region);
  }

  private async hydrateMovieDetails(movie: Movie, region: string): Promise<MovieWithDetails> {
    const [genreRows, availabilityRows] = await Promise.all([
      this.dbConn.db
        .select({
          id: schema.genres.id,
          tmdbId: schema.genres.tmdbId,
          name: schema.genres.name,
          slug: schema.genres.slug,
        })
        .from(schema.movieGenres)
        .innerJoin(schema.genres, eq(schema.movieGenres.genreId, schema.genres.id))
        .where(eq(schema.movieGenres.movieId, movie.id))
        .orderBy(asc(schema.genres.name)),
      this.dbConn.db
        .select()
        .from(schema.movieAvailability)
        .where(
          sql`${schema.movieAvailability.movieId} = ${movie.id} AND ${schema.movieAvailability.region} = ${region}`,
        )
        .limit(1),
    ]);

    return {
      movie,
      genres: genreRows,
      availability: availabilityRows[0] ?? null,
    };
  }

  async upsertMovieFromTmdb(
    payload: NormalizedMoviePayload,
    region: string,
  ): Promise<MovieWithDetails> {
    const now = new Date();

    const savedMovie = await this.dbConn.db.transaction(async (tx) => {
      const [movie] = await tx
        .insert(schema.movies)
        .values({
          tmdbId: payload.tmdbId,
          slug: payload.slug,
          title: payload.title,
          originalTitle: payload.originalTitle,
          overview: payload.overview,
          releaseDate: payload.releaseDate,
          releaseYear: payload.releaseYear,
          runtimeMinutes: payload.runtimeMinutes,
          posterPath: payload.posterPath,
          backdropPath: payload.backdropPath,
          originalLanguage: payload.originalLanguage,
          voteAverage: payload.voteAverage,
          voteCount: payload.voteCount,
          popularity: payload.popularity,
          credits: payload.credits,
          tmdbSyncedAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: schema.movies.tmdbId,
          // Preserve immutable `slug` and existing `starter_deck_rank` on updates
          set: {
            title: payload.title,
            originalTitle: payload.originalTitle,
            overview: payload.overview,
            releaseDate: payload.releaseDate,
            releaseYear: payload.releaseYear,
            runtimeMinutes: payload.runtimeMinutes,
            posterPath: payload.posterPath,
            backdropPath: payload.backdropPath,
            originalLanguage: payload.originalLanguage,
            voteAverage: payload.voteAverage,
            voteCount: payload.voteCount,
            popularity: payload.popularity,
            credits: payload.credits,
            tmdbSyncedAt: now,
            updatedAt: now,
          },
        })
        .returning();

      if (!movie) {
        throw new Error(`Failed to upsert movie ${payload.tmdbId}`);
      }

      if (payload.genres.length > 0) {
        await tx
          .insert(schema.genres)
          .values(
            payload.genres.map((g) => ({
              tmdbId: g.id,
              name: g.name.trim(),
              slug: buildGenreSlug(g.name.trim()) || `genre-${g.id}`,
            })),
          )
          .onConflictDoNothing({ target: schema.genres.tmdbId });

        const genreRows = await tx
          .select({ id: schema.genres.id })
          .from(schema.genres)
          .where(
            inArray(
              schema.genres.tmdbId,
              payload.genres.map((g) => g.id),
            ),
          );

        await tx.delete(schema.movieGenres).where(eq(schema.movieGenres.movieId, movie.id));

        if (genreRows.length > 0) {
          await tx
            .insert(schema.movieGenres)
            .values(genreRows.map((g) => ({ movieId: movie.id, genreId: g.id })))
            .onConflictDoNothing();
        }
      } else {
        await tx.delete(schema.movieGenres).where(eq(schema.movieGenres.movieId, movie.id));
      }

      const regionProviders = payload.watchProvidersByRegion[region] ?? {
        tmdbLink: null,
        providers: { flatrate: [], rent: [], buy: [], free: [] },
      };

      await tx
        .insert(schema.movieAvailability)
        .values({
          movieId: movie.id,
          region,
          tmdbLink: regionProviders.tmdbLink,
          providers: regionProviders.providers,
          fetchedAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [schema.movieAvailability.movieId, schema.movieAvailability.region],
          set: {
            tmdbLink: regionProviders.tmdbLink,
            providers: regionProviders.providers,
            fetchedAt: now,
            updatedAt: now,
          },
        });

      return movie;
    });

    return this.hydrateMovieDetails(savedMovie, region);
  }

  async upsertMovieAvailability(
    movieId: string,
    availability: NormalizedRegionAvailability,
  ): Promise<MovieAvailability> {
    const now = new Date();
    const [row] = await this.dbConn.db
      .insert(schema.movieAvailability)
      .values({
        movieId,
        region: availability.region,
        tmdbLink: availability.tmdbLink,
        providers: availability.providers,
        fetchedAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [schema.movieAvailability.movieId, schema.movieAvailability.region],
        set: {
          tmdbLink: availability.tmdbLink,
          providers: availability.providers,
          fetchedAt: now,
          updatedAt: now,
        },
      })
      .returning();

    if (!row) {
      throw new Error(
        `Failed to upsert availability for movie ${movieId} (${availability.region})`,
      );
    }
    return row;
  }

  async reassignStarterDeckRanks(orderedTmdbIds: number[]): Promise<number> {
    const now = new Date();
    return this.dbConn.db.transaction(async (tx) => {
      await tx
        .update(schema.movies)
        .set({ starterDeckRank: null, updatedAt: now })
        .where(isNotNull(schema.movies.starterDeckRank));

      let assigned = 0;
      for (const tmdbId of orderedTmdbIds) {
        const rank = assigned + 1;
        const updated = await tx
          .update(schema.movies)
          .set({ starterDeckRank: rank, updatedAt: now })
          .where(eq(schema.movies.tmdbId, tmdbId))
          .returning({ id: schema.movies.id });
        if (updated.length > 0) {
          assigned += 1;
        }
      }
      return assigned;
    });
  }

  async listStarterDeck(limit: number): Promise<MovieWithGenres[]> {
    const movieRows = await this.dbConn.db
      .select()
      .from(schema.movies)
      .where(isNotNull(schema.movies.starterDeckRank))
      .orderBy(asc(schema.movies.starterDeckRank))
      .limit(limit);

    if (movieRows.length === 0) {
      return [];
    }

    const joinRows = await this.dbConn.db
      .select({
        movieId: schema.movieGenres.movieId,
        genre: schema.genres,
      })
      .from(schema.movieGenres)
      .innerJoin(schema.genres, eq(schema.movieGenres.genreId, schema.genres.id))
      .where(
        inArray(
          schema.movieGenres.movieId,
          movieRows.map((m) => m.id),
        ),
      )
      .orderBy(asc(schema.genres.name));

    const genresByMovieId = new Map<string, Genre[]>();
    for (const row of joinRows) {
      const existing = genresByMovieId.get(row.movieId);
      if (existing) {
        existing.push(row.genre);
      } else {
        genresByMovieId.set(row.movieId, [row.genre]);
      }
    }

    return movieRows.map((movie) => ({
      movie,
      genres: genresByMovieId.get(movie.id) ?? [],
    }));
  }

  async findFreshTmdbIds(tmdbIds: number[], minSyncedAt: Date): Promise<Set<number>> {
    if (tmdbIds.length === 0) {
      return new Set();
    }
    const rows = await this.dbConn.db
      .select({ tmdbId: schema.movies.tmdbId })
      .from(schema.movies)
      .where(
        and(inArray(schema.movies.tmdbId, tmdbIds), gte(schema.movies.tmdbSyncedAt, minSyncedAt)),
      );
    return new Set(rows.map((r) => r.tmdbId));
  }

  async findMovieByTitleAndYear(
    title: string,
    year: number | undefined,
    region: string,
  ): Promise<MovieWithDetails | null> {
    const trimmed = title.trim();
    if (!trimmed) {
      return null;
    }
    const candidates = await this.dbConn.db
      .select()
      .from(schema.movies)
      .where(
        sql`lower(${schema.movies.title}) = lower(${trimmed}) OR lower(coalesce(${schema.movies.originalTitle}, '')) = lower(${trimmed})`,
      )
      .limit(5);

    const matched = candidates.find((m) => {
      if (year === undefined) {
        return true;
      }
      return m.releaseYear !== null && Math.abs(m.releaseYear - year) <= 1;
    });

    if (!matched) {
      return null;
    }
    return this.hydrateMovieDetails(matched, region);
  }

  async findActiveUserRegion(userId: string): Promise<string | null> {
    const [row] = await this.dbConn.db
      .select({ region: schema.users.region })
      .from(schema.users)
      .where(sql`${schema.users.id} = ${userId} AND ${schema.users.deletedAt} IS NULL`)
      .limit(1);
    return row?.region ?? null;
  }

  async listSitemapMovies(limit = 5000): Promise<Array<{ slug: string; updatedAt: Date }>> {
    return this.dbConn.db
      .select({
        slug: schema.movies.slug,
        updatedAt: schema.movies.updatedAt,
      })
      .from(schema.movies)
      .orderBy(
        sql`${schema.movies.popularity} DESC NULLS LAST`,
        desc(schema.movies.updatedAt),
        asc(schema.movies.slug),
      )
      .limit(limit);
  }
}
