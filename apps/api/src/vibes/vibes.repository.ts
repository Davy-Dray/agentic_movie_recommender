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
import type { LibraryStatus } from "../library/library.dto";
import { DAILY_VIBE_SEARCH_LIMIT, VIBE_CACHE_MODEL_PREFIX } from "./vibes.constants";

export interface HydratedVibeResultRow {
  id: string;
  rank: number;
  reason: string;
  libraryStatus: LibraryStatus | null;
  movie: Movie;
  genres: Genre[];
}

export interface HydratedVibeSearch {
  id: string;
  prompt: string;
  storedModel: string;
  createdAt: Date;
  items: HydratedVibeResultRow[];
}

export interface VibeHistoryRow {
  id: string;
  prompt: string;
  resultCount: number;
  createdAt: Date;
}

export interface CuratedVibeSummaryRow {
  id: string;
  slug: string;
  title: string;
  description: string;
  prompt: string;
  movieCount: number;
  previewPosters: string[];
  updatedAt: Date;
}

export interface HydratedCuratedVibeMovieRow {
  rank: number;
  reason: string;
  movie: Movie;
  genres: Genre[];
}

export interface HydratedCuratedVibe {
  id: string;
  slug: string;
  title: string;
  description: string;
  prompt: string;
  updatedAt: Date;
  items: HydratedCuratedVibeMovieRow[];
}

export type PersistVibeSearchOutcome =
  | { status: "ok"; searchId: string; createdAt: Date; searchesRemainingToday: number }
  | { status: "user_inactive" }
  | { status: "quota_exceeded" };

@Injectable()
export class VibesRepository {
  constructor(@Inject(DB_CONNECTION) private readonly dbConn: DbConnection) {}

  async countUncachedSearchesToday(userId: string): Promise<number> {
    const [row] = await this.dbConn.db
      .select({ count: sql<number>`count(*)::int` })
      .from(schema.vibeSearches)
      .where(
        sql`${schema.vibeSearches.userId} = ${userId}
          AND ${schema.vibeSearches.model} NOT LIKE ${`${VIBE_CACHE_MODEL_PREFIX}%`}
          AND ${schema.vibeSearches.createdAt} >= date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'`,
      );
    return row?.count ?? 0;
  }

  async getSeenMovieIds(userId: string): Promise<Set<string>> {
    const rows = await this.dbConn.db
      .select({ movieId: schema.userMovies.movieId })
      .from(schema.userMovies)
      .where(
        sql`${schema.userMovies.userId} = ${userId} AND ${schema.userMovies.status} IN ('watched', 'dismissed')`,
      );
    return new Set(rows.map((r) => r.movieId));
  }

  async persistVibeSearch(params: {
    userId: string;
    prompt: string;
    normalizedPrompt: string;
    storedModel: string;
    isCached: boolean;
    items: Array<{ movieId: string; rank: number; reason: string }>;
  }): Promise<PersistVibeSearchOutcome> {
    return this.dbConn.db.transaction(async (tx) => {
      // Lock user row and verify account is active
      const locked = await tx.execute<{ id: string }>(
        sql`SELECT id FROM public.users WHERE id = ${params.userId} AND deleted_at IS NULL FOR UPDATE`,
      );
      if (locked.length === 0) {
        return { status: "user_inactive" };
      }

      const [quotaRow] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(schema.vibeSearches)
        .where(
          sql`${schema.vibeSearches.userId} = ${params.userId}
            AND ${schema.vibeSearches.model} NOT LIKE ${`${VIBE_CACHE_MODEL_PREFIX}%`}
            AND ${schema.vibeSearches.createdAt} >= date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'`,
        );

      const usedToday = quotaRow?.count ?? 0;
      if (!params.isCached && usedToday >= DAILY_VIBE_SEARCH_LIMIT) {
        return { status: "quota_exceeded" };
      }

      const now = new Date();
      const [inserted] = await tx
        .insert(schema.vibeSearches)
        .values({
          userId: params.userId,
          prompt: params.prompt,
          normalizedPrompt: params.normalizedPrompt,
          model: params.storedModel,
          createdAt: now,
        })
        .returning({ id: schema.vibeSearches.id, createdAt: schema.vibeSearches.createdAt });

      if (!inserted) {
        throw new Error("Failed to insert vibe_searches row");
      }

      if (params.items.length > 0) {
        await tx.insert(schema.vibeSearchResults).values(
          params.items.map((item) => ({
            vibeSearchId: inserted.id,
            movieId: item.movieId,
            rank: item.rank,
            reason: item.reason,
            similarityScore: null,
          })),
        );
      }

      const nextUsed = params.isCached ? usedToday : usedToday + 1;
      return {
        status: "ok",
        searchId: inserted.id,
        createdAt: inserted.createdAt,
        searchesRemainingToday: Math.max(0, DAILY_VIBE_SEARCH_LIMIT - nextUsed),
      };
    });
  }

  async getOwnedVibeSearch(userId: string, searchId: string): Promise<HydratedVibeSearch | null> {
    const [search] = await this.dbConn.db
      .select()
      .from(schema.vibeSearches)
      .where(and(eq(schema.vibeSearches.id, searchId), eq(schema.vibeSearches.userId, userId)))
      .limit(1);

    if (!search) {
      return null;
    }

    const resultRows = await this.dbConn.db
      .select({
        result: schema.vibeSearchResults,
        movie: schema.movies,
        libraryStatus: schema.userMovies.status,
      })
      .from(schema.vibeSearchResults)
      .innerJoin(schema.movies, eq(schema.vibeSearchResults.movieId, schema.movies.id))
      .leftJoin(
        schema.userMovies,
        and(
          eq(schema.userMovies.userId, userId),
          eq(schema.userMovies.movieId, schema.vibeSearchResults.movieId),
        ),
      )
      .where(eq(schema.vibeSearchResults.vibeSearchId, search.id))
      .orderBy(asc(schema.vibeSearchResults.rank));

    const genresByMovieId = new Map<string, Genre[]>();
    if (resultRows.length > 0) {
      const movieIds = resultRows.map((row) => row.movie.id);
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

    return {
      id: search.id,
      prompt: search.prompt,
      storedModel: search.model,
      createdAt: search.createdAt,
      items: resultRows.map((row) => ({
        id: row.result.id,
        rank: row.result.rank,
        reason: row.result.reason,
        libraryStatus: row.libraryStatus ?? null,
        movie: row.movie,
        genres: genresByMovieId.get(row.movie.id) ?? [],
      })),
    };
  }

  async listHistory(userId: string, limit: number): Promise<VibeHistoryRow[]> {
    const rows = await this.dbConn.db
      .select({
        id: schema.vibeSearches.id,
        prompt: schema.vibeSearches.prompt,
        createdAt: schema.vibeSearches.createdAt,
        resultCount: sql<number>`count(${schema.vibeSearchResults.id})::int`,
      })
      .from(schema.vibeSearches)
      .leftJoin(
        schema.vibeSearchResults,
        eq(schema.vibeSearchResults.vibeSearchId, schema.vibeSearches.id),
      )
      .where(eq(schema.vibeSearches.userId, userId))
      .groupBy(schema.vibeSearches.id)
      .orderBy(desc(schema.vibeSearches.createdAt))
      .limit(limit);

    return rows;
  }

  async listPublishedCuratedVibes(): Promise<CuratedVibeSummaryRow[]> {
    const vibes = await this.dbConn.db
      .select()
      .from(schema.curatedVibes)
      .where(eq(schema.curatedVibes.isPublished, true))
      .orderBy(asc(schema.curatedVibes.createdAt), asc(schema.curatedVibes.slug));

    if (vibes.length === 0) {
      return [];
    }

    const vibeIds = vibes.map((v) => v.id);
    const movieRows = await this.dbConn.db
      .select({
        curatedVibeId: schema.curatedVibeMovies.curatedVibeId,
        posterPath: schema.movies.posterPath,
      })
      .from(schema.curatedVibeMovies)
      .innerJoin(schema.movies, eq(schema.curatedVibeMovies.movieId, schema.movies.id))
      .where(inArray(schema.curatedVibeMovies.curatedVibeId, vibeIds))
      .orderBy(asc(schema.curatedVibeMovies.rank));

    const counts = new Map<string, number>();
    const posters = new Map<string, string[]>();

    for (const row of movieRows) {
      counts.set(row.curatedVibeId, (counts.get(row.curatedVibeId) ?? 0) + 1);
      if (row.posterPath) {
        const list = posters.get(row.curatedVibeId) ?? [];
        if (list.length < 4) {
          list.push(row.posterPath);
          posters.set(row.curatedVibeId, list);
        }
      }
    }

    return vibes.map((vibe) => ({
      id: vibe.id,
      slug: vibe.slug,
      title: vibe.title,
      description: vibe.description,
      prompt: vibe.prompt,
      movieCount: counts.get(vibe.id) ?? 0,
      previewPosters: posters.get(vibe.id) ?? [],
      updatedAt: vibe.updatedAt,
    }));
  }

  async getPublishedCuratedVibeBySlug(slug: string): Promise<HydratedCuratedVibe | null> {
    const [vibe] = await this.dbConn.db
      .select()
      .from(schema.curatedVibes)
      .where(and(eq(schema.curatedVibes.slug, slug), eq(schema.curatedVibes.isPublished, true)))
      .limit(1);

    if (!vibe) {
      return null;
    }

    const movieRows = await this.dbConn.db
      .select({
        rank: schema.curatedVibeMovies.rank,
        reason: schema.curatedVibeMovies.reason,
        movie: schema.movies,
      })
      .from(schema.curatedVibeMovies)
      .innerJoin(schema.movies, eq(schema.curatedVibeMovies.movieId, schema.movies.id))
      .where(eq(schema.curatedVibeMovies.curatedVibeId, vibe.id))
      .orderBy(asc(schema.curatedVibeMovies.rank));

    const genresByMovieId = new Map<string, Genre[]>();
    if (movieRows.length > 0) {
      const movieIds = movieRows.map((row) => row.movie.id);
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

    return {
      id: vibe.id,
      slug: vibe.slug,
      title: vibe.title,
      description: vibe.description,
      prompt: vibe.prompt,
      updatedAt: vibe.updatedAt,
      items: movieRows.map((row) => ({
        rank: row.rank,
        reason: row.reason,
        movie: row.movie,
        genres: genresByMovieId.get(row.movie.id) ?? [],
      })),
    };
  }
}
