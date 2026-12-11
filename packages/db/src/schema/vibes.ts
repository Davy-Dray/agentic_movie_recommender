import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  doublePrecision,
  foreignKey,
  index,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { shareTargetTypeEnum } from "./enums.js";
import { movies } from "./movies.js";
import { users } from "./users.js";

export const vibeSearches = pgTable(
  "vibe_searches",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    prompt: text("prompt").notNull(),
    normalizedPrompt: text("normalized_prompt").notNull(),
    model: text("model").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("vibe_searches_id_user_id_uq").on(table.id, table.userId),
    index("vibe_searches_user_id_created_at_idx").on(table.userId, table.createdAt.desc()),
  ],
).enableRLS();

export const vibeSearchResults = pgTable(
  "vibe_search_results",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    vibeSearchId: uuid("vibe_search_id")
      .notNull()
      .references(() => vibeSearches.id, { onDelete: "cascade" }),
    movieId: uuid("movie_id")
      .notNull()
      .references(() => movies.id, { onDelete: "cascade" }),
    rank: smallint("rank").notNull(),
    reason: text("reason").notNull(),
    similarityScore: doublePrecision("similarity_score"),
  },
  (table) => [
    check("vibe_search_results_rank_positive_check", sql`${table.rank} > 0`),
    uniqueIndex("vibe_search_results_vibe_search_id_movie_id_uidx").on(
      table.vibeSearchId,
      table.movieId,
    ),
    uniqueIndex("vibe_search_results_vibe_search_id_rank_uidx").on(table.vibeSearchId, table.rank),
    index("vibe_search_results_movie_id_idx").on(table.movieId),
  ],
).enableRLS();

export const curatedVibes = pgTable(
  "curated_vibes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    description: text("description").notNull(),
    prompt: text("prompt").notNull(),
    isPublished: boolean("is_published").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("curated_vibes_slug_uidx").on(table.slug),
    index("curated_vibes_published_slug_idx")
      .on(table.slug)
      .where(sql`${table.isPublished} = true`),
  ],
).enableRLS();

export const curatedVibeMovies = pgTable(
  "curated_vibe_movies",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    curatedVibeId: uuid("curated_vibe_id")
      .notNull()
      .references(() => curatedVibes.id, { onDelete: "cascade" }),
    movieId: uuid("movie_id")
      .notNull()
      .references(() => movies.id, { onDelete: "cascade" }),
    rank: smallint("rank").notNull(),
    reason: text("reason").notNull(),
  },
  (table) => [
    check("curated_vibe_movies_rank_positive_check", sql`${table.rank} > 0`),
    uniqueIndex("curated_vibe_movies_curated_vibe_id_movie_id_uidx").on(
      table.curatedVibeId,
      table.movieId,
    ),
    uniqueIndex("curated_vibe_movies_curated_vibe_id_rank_uidx").on(
      table.curatedVibeId,
      table.rank,
    ),
    index("curated_vibe_movies_movie_id_idx").on(table.movieId),
  ],
).enableRLS();

export const shareLinks = pgTable(
  "share_links",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    slug: text("slug").notNull(),
    ownerUserId: uuid("owner_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    targetType: shareTargetTypeEnum("target_type").notNull(),
    vibeSearchId: uuid("vibe_search_id"),
    title: text("title"),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.vibeSearchId, table.ownerUserId],
      foreignColumns: [vibeSearches.id, vibeSearches.userId],
      name: "share_links_vibe_search_owner_fk",
    }).onDelete("cascade"),
    check(
      "share_links_target_type_vibe_check",
      sql`(${table.targetType} = 'watchlist' AND ${table.vibeSearchId} IS NULL) OR (${table.targetType} = 'vibe_search' AND ${table.vibeSearchId} IS NOT NULL)`,
    ),
    uniqueIndex("share_links_slug_uidx").on(table.slug),
    index("share_links_owner_user_id_created_at_idx").on(table.ownerUserId, table.createdAt.desc()),
    index("share_links_vibe_search_id_idx").on(table.vibeSearchId),
  ],
).enableRLS();
