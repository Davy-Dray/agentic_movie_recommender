import { sql } from "drizzle-orm";
import {
  check,
  date,
  index,
  numeric,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { swipeSentimentEnum, tasteSignalSourceEnum, userMovieStatusEnum } from "./enums.js";
import { movies } from "./movies.js";
import { users } from "./users.js";

export const userMovies = pgTable(
  "user_movies",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    movieId: uuid("movie_id")
      .notNull()
      .references(() => movies.id, { onDelete: "cascade" }),
    status: userMovieStatusEnum("status").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("user_movies_user_id_movie_id_uidx").on(table.userId, table.movieId),
    index("user_movies_user_id_status_updated_at_idx").on(
      table.userId,
      table.status,
      table.updatedAt.desc(),
    ),
    index("user_movies_movie_id_idx").on(table.movieId),
  ],
).enableRLS();

export const userTasteSignals = pgTable(
  "user_taste_signals",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    movieId: uuid("movie_id")
      .notNull()
      .references(() => movies.id, { onDelete: "cascade" }),
    source: tasteSignalSourceEnum("source").notNull(),
    sentiment: swipeSentimentEnum("sentiment"),
    rating: numeric("rating", { precision: 2, scale: 1, mode: "number" }),
    watchedOn: date("watched_on", { mode: "string" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check(
      "user_taste_signals_rating_step_check",
      sql`${table.rating} IS NULL OR (${table.rating} >= 0.5 AND ${table.rating} <= 5.0 AND mod(${table.rating} * 10, 5) = 0)`,
    ),
    check(
      "user_taste_signals_source_fields_check",
      sql`(${table.source} = 'swipe' AND ${table.sentiment} IS NOT NULL AND ${table.rating} IS NULL) OR (${table.source} IN ('letterboxd', 'manual') AND ${table.rating} IS NOT NULL AND ${table.sentiment} IS NULL)`,
    ),
    uniqueIndex("user_taste_signals_user_id_movie_id_source_uidx").on(
      table.userId,
      table.movieId,
      table.source,
    ),
    index("user_taste_signals_user_id_updated_at_idx").on(table.userId, table.updatedAt.desc()),
    index("user_taste_signals_movie_id_idx").on(table.movieId),
  ],
).enableRLS();
