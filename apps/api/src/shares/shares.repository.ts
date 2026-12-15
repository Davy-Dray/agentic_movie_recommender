import { randomBytes } from "node:crypto";
import {
  and,
  asc,
  type DbConnection,
  desc,
  eq,
  type Genre,
  inArray,
  isNull,
  type Movie,
  schema,
  sql,
} from "@movie-app/db";
import { Inject, Injectable } from "@nestjs/common";
import { DB_CONNECTION } from "../infrastructure/database/database.module";
import {
  DEFAULT_WATCHLIST_SHARE_TITLE,
  MAX_ACTIVE_SHARE_LINKS,
  MAX_SHARED_WATCHLIST_ITEMS,
  SHARE_SLUG_ALPHABET,
  SHARE_SLUG_LENGTH,
  type ShareTargetType,
} from "./shares.constants";

export interface ResolvedShareLinkRow {
  id: string;
  slug: string;
  targetType: ShareTargetType;
  vibeSearchId: string | null;
  title: string;
  createdAt: Date;
}

export interface HydratedSharedMovieRow {
  movie: Movie;
  genres: Genre[];
  reason: string | null;
  rank: number | null;
}

export interface PublicShareRecord {
  slug: string;
  targetType: ShareTargetType;
  title: string;
  prompt: string | null;
  ownerDisplayName: string | null;
  createdAt: Date;
  totalCount: number;
  items: HydratedSharedMovieRow[];
}

export type CreateOrReuseShareOutcome =
  | { status: "ok"; link: ResolvedShareLinkRow }
  | { status: "user_inactive" }
  | { status: "vibe_not_found" }
  | { status: "limit_exceeded" };

function generateShareSlug(): string {
  const bytes = randomBytes(SHARE_SLUG_LENGTH);
  let out = "";
  for (let i = 0; i < SHARE_SLUG_LENGTH; i += 1) {
    // Alphabet length is 64, so masking by 63 has zero modulo bias
    const idx = (bytes[i] ?? 0) & 63;
    out += SHARE_SLUG_ALPHABET[idx] ?? "a";
  }
  return out;
}

function resolveShareTitle(
  customTitle: string | null,
  targetType: ShareTargetType,
  vibePrompt: string | null,
): string {
  if (customTitle && customTitle.trim().length > 0) {
    return customTitle.trim();
  }
  if (targetType === "vibe_search" && vibePrompt && vibePrompt.trim().length > 0) {
    return vibePrompt.trim();
  }
  return DEFAULT_WATCHLIST_SHARE_TITLE;
}

@Injectable()
export class SharesRepository {
  constructor(@Inject(DB_CONNECTION) private readonly dbConn: DbConnection) {}

  async createOrReuseShareLink(params: {
    userId: string;
    targetType: ShareTargetType;
    vibeSearchId: string | null;
    title: string | null;
  }): Promise<CreateOrReuseShareOutcome> {
    return this.dbConn.db.transaction(async (tx) => {
      const locked = await tx.execute<{ id: string }>(
        sql`SELECT id FROM public.users WHERE id = ${params.userId} AND deleted_at IS NULL FOR UPDATE`,
      );
      if (locked.length === 0) {
        return { status: "user_inactive" };
      }

      let vibePrompt: string | null = null;
      if (params.targetType === "vibe_search" && params.vibeSearchId) {
        const [vibe] = await tx
          .select({ id: schema.vibeSearches.id, prompt: schema.vibeSearches.prompt })
          .from(schema.vibeSearches)
          .where(
            and(
              eq(schema.vibeSearches.id, params.vibeSearchId),
              eq(schema.vibeSearches.userId, params.userId),
            ),
          )
          .limit(1);
        if (!vibe) {
          return { status: "vibe_not_found" };
        }
        vibePrompt = vibe.prompt;
      }

      // Reuse active link if one already exists for (owner, targetType, vibeSearchId)
      const existingCondition =
        params.targetType === "watchlist"
          ? and(
              eq(schema.shareLinks.ownerUserId, params.userId),
              eq(schema.shareLinks.targetType, "watchlist"),
              isNull(schema.shareLinks.vibeSearchId),
              isNull(schema.shareLinks.revokedAt),
            )
          : and(
              eq(schema.shareLinks.ownerUserId, params.userId),
              eq(schema.shareLinks.targetType, "vibe_search"),
              eq(schema.shareLinks.vibeSearchId, params.vibeSearchId as string),
              isNull(schema.shareLinks.revokedAt),
            );

      const [existing] = await tx
        .select()
        .from(schema.shareLinks)
        .where(existingCondition)
        .orderBy(desc(schema.shareLinks.createdAt))
        .limit(1);

      if (existing) {
        return {
          status: "ok",
          link: {
            id: existing.id,
            slug: existing.slug,
            targetType: existing.targetType,
            vibeSearchId: existing.vibeSearchId,
            title: resolveShareTitle(existing.title, existing.targetType, vibePrompt),
            createdAt: existing.createdAt,
          },
        };
      }

      const [countRow] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(schema.shareLinks)
        .where(
          and(
            eq(schema.shareLinks.ownerUserId, params.userId),
            isNull(schema.shareLinks.revokedAt),
          ),
        );
      if ((countRow?.count ?? 0) >= MAX_ACTIVE_SHARE_LINKS) {
        return { status: "limit_exceeded" };
      }

      // Retry up to 3 times using ON CONFLICT DO NOTHING so Postgres transaction never aborts on collision
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const slug = generateShareSlug();
        const [inserted] = await tx
          .insert(schema.shareLinks)
          .values({
            slug,
            ownerUserId: params.userId,
            targetType: params.targetType,
            vibeSearchId: params.vibeSearchId,
            title: params.title,
            createdAt: new Date(),
          })
          .onConflictDoNothing({ target: schema.shareLinks.slug })
          .returning();

        if (inserted) {
          return {
            status: "ok",
            link: {
              id: inserted.id,
              slug: inserted.slug,
              targetType: inserted.targetType,
              vibeSearchId: inserted.vibeSearchId,
              title: resolveShareTitle(inserted.title, inserted.targetType, vibePrompt),
              createdAt: inserted.createdAt,
            },
          };
        }
      }

      throw new Error("Failed to allocate unique share link slug after 3 attempts");
    });
  }

  async listActiveLinks(userId: string): Promise<ResolvedShareLinkRow[]> {
    const rows = await this.dbConn.db
      .select({
        link: schema.shareLinks,
        vibePrompt: schema.vibeSearches.prompt,
      })
      .from(schema.shareLinks)
      .leftJoin(schema.vibeSearches, eq(schema.shareLinks.vibeSearchId, schema.vibeSearches.id))
      .where(and(eq(schema.shareLinks.ownerUserId, userId), isNull(schema.shareLinks.revokedAt)))
      .orderBy(desc(schema.shareLinks.createdAt))
      .limit(MAX_ACTIVE_SHARE_LINKS);

    return rows.map((row) => ({
      id: row.link.id,
      slug: row.link.slug,
      targetType: row.link.targetType,
      vibeSearchId: row.link.vibeSearchId,
      title: resolveShareTitle(row.link.title, row.link.targetType, row.vibePrompt),
      createdAt: row.link.createdAt,
    }));
  }

  async revokeLink(userId: string, shareId: string): Promise<boolean> {
    const [existing] = await this.dbConn.db
      .select({ id: schema.shareLinks.id, revokedAt: schema.shareLinks.revokedAt })
      .from(schema.shareLinks)
      .where(and(eq(schema.shareLinks.id, shareId), eq(schema.shareLinks.ownerUserId, userId)))
      .limit(1);

    if (!existing) {
      return false;
    }

    if (existing.revokedAt === null) {
      await this.dbConn.db
        .update(schema.shareLinks)
        .set({ revokedAt: new Date() })
        .where(and(eq(schema.shareLinks.id, shareId), eq(schema.shareLinks.ownerUserId, userId)));
    }
    return true;
  }

  async getPublicShareBySlug(slug: string): Promise<PublicShareRecord | null> {
    const [header] = await this.dbConn.db
      .select({
        link: schema.shareLinks,
        ownerDisplayName: schema.users.displayName,
        vibePrompt: schema.vibeSearches.prompt,
      })
      .from(schema.shareLinks)
      .innerJoin(
        schema.users,
        and(eq(schema.shareLinks.ownerUserId, schema.users.id), isNull(schema.users.deletedAt)),
      )
      .leftJoin(schema.vibeSearches, eq(schema.shareLinks.vibeSearchId, schema.vibeSearches.id))
      .where(and(eq(schema.shareLinks.slug, slug), isNull(schema.shareLinks.revokedAt)))
      .limit(1);

    if (!header) {
      return null;
    }

    const { link, ownerDisplayName, vibePrompt } = header;
    let rawItems: Array<{ movie: Movie; reason: string | null; rank: number | null }> = [];
    let totalCount = 0;

    if (link.targetType === "watchlist") {
      const [[countRow], movieRows] = await Promise.all([
        this.dbConn.db
          .select({ count: sql<number>`count(*)::int` })
          .from(schema.userMovies)
          .where(
            and(
              eq(schema.userMovies.userId, link.ownerUserId),
              eq(schema.userMovies.status, "watchlist"),
            ),
          ),
        this.dbConn.db
          .select({ movie: schema.movies })
          .from(schema.userMovies)
          .innerJoin(schema.movies, eq(schema.userMovies.movieId, schema.movies.id))
          .where(
            and(
              eq(schema.userMovies.userId, link.ownerUserId),
              eq(schema.userMovies.status, "watchlist"),
            ),
          )
          .orderBy(desc(schema.userMovies.updatedAt), asc(schema.userMovies.movieId))
          .limit(MAX_SHARED_WATCHLIST_ITEMS),
      ]);

      totalCount = countRow?.count ?? movieRows.length;
      rawItems = movieRows.map((row) => ({
        movie: row.movie,
        reason: null,
        rank: null,
      }));
    } else if (link.vibeSearchId) {
      const vibeRows = await this.dbConn.db
        .select({
          movie: schema.movies,
          reason: schema.vibeSearchResults.reason,
          rank: schema.vibeSearchResults.rank,
        })
        .from(schema.vibeSearchResults)
        .innerJoin(schema.movies, eq(schema.vibeSearchResults.movieId, schema.movies.id))
        .where(eq(schema.vibeSearchResults.vibeSearchId, link.vibeSearchId))
        .orderBy(asc(schema.vibeSearchResults.rank));

      totalCount = vibeRows.length;
      rawItems = vibeRows.map((row) => ({
        movie: row.movie,
        reason: row.reason,
        rank: row.rank,
      }));
    }

    const genresByMovieId = new Map<string, Genre[]>();
    if (rawItems.length > 0) {
      const movieIds = rawItems.map((item) => item.movie.id);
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
      slug: link.slug,
      targetType: link.targetType,
      title: resolveShareTitle(link.title, link.targetType, vibePrompt),
      prompt: link.targetType === "vibe_search" ? vibePrompt : null,
      ownerDisplayName,
      createdAt: link.createdAt,
      totalCount,
      items: rawItems.map((item) => ({
        movie: item.movie,
        genres: genresByMovieId.get(item.movie.id) ?? [],
        reason: item.reason,
        rank: item.rank,
      })),
    };
  }
}
