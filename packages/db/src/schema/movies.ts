import { sql } from "drizzle-orm";
import {
  check,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  vector,
} from "drizzle-orm/pg-core";
import type { MovieCredits, MovieWatchProviders } from "./types.js";

export const movies = pgTable(
  "movies",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tmdbId: integer("tmdb_id").notNull(),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    originalTitle: text("original_title"),
    overview: text("overview"),
    releaseDate: date("release_date", { mode: "string" }),
    releaseYear: smallint("release_year"),
    runtimeMinutes: smallint("runtime_minutes"),
    posterPath: text("poster_path"),
    backdropPath: text("backdrop_path"),
    originalLanguage: text("original_language"),
    voteAverage: numeric("vote_average", { precision: 3, scale: 1, mode: "number" }),
    voteCount: integer("vote_count"),
    popularity: doublePrecision("popularity"),
    credits: jsonb("credits").$type<MovieCredits>().notNull().default({ directors: [], cast: [] }),
    starterDeckRank: smallint("starter_deck_rank"),
    tmdbSyncedAt: timestamp("tmdb_synced_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check(
      "movies_runtime_positive_check",
      sql`${table.runtimeMinutes} IS NULL OR ${table.runtimeMinutes} > 0`,
    ),
    check(
      "movies_starter_deck_rank_positive_check",
      sql`${table.starterDeckRank} IS NULL OR ${table.starterDeckRank} > 0`,
    ),
    uniqueIndex("movies_tmdb_id_uidx").on(table.tmdbId),
    uniqueIndex("movies_slug_uidx").on(table.slug),
    index("movies_release_year_idx").on(table.releaseYear),
    index("movies_tmdb_synced_at_idx").on(table.tmdbSyncedAt),
    uniqueIndex("movies_starter_deck_rank_uidx")
      .on(table.starterDeckRank)
      .where(sql`${table.starterDeckRank} IS NOT NULL`),
  ],
).enableRLS();

export const genres = pgTable(
  "genres",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tmdbId: integer("tmdb_id").notNull(),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
  },
  (table) => [
    uniqueIndex("genres_tmdb_id_uidx").on(table.tmdbId),
    uniqueIndex("genres_slug_uidx").on(table.slug),
  ],
).enableRLS();

export const movieGenres = pgTable(
  "movie_genres",
  {
    movieId: uuid("movie_id")
      .notNull()
      .references(() => movies.id, { onDelete: "cascade" }),
    genreId: uuid("genre_id")
      .notNull()
      .references(() => genres.id, { onDelete: "cascade" }),
  },
  (table) => [
    primaryKey({ columns: [table.movieId, table.genreId], name: "movie_genres_pk" }),
    index("movie_genres_genre_id_movie_id_idx").on(table.genreId, table.movieId),
  ],
).enableRLS();

export const movieAvailability = pgTable(
  "movie_availability",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    movieId: uuid("movie_id")
      .notNull()
      .references(() => movies.id, { onDelete: "cascade" }),
    region: text("region").notNull(),
    tmdbLink: text("tmdb_link"),
    providers: jsonb("providers")
      .$type<MovieWatchProviders>()
      .notNull()
      .default({ flatrate: [], rent: [], buy: [], free: [] }),
    fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("movie_availability_region_iso2_check", sql`${table.region} ~ '^[A-Z]{2}$'`),
    uniqueIndex("movie_availability_movie_id_region_uidx").on(table.movieId, table.region),
    index("movie_availability_fetched_at_idx").on(table.fetchedAt),
  ],
).enableRLS();

export const movieEmbeddings = pgTable(
  "movie_embeddings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    movieId: uuid("movie_id")
      .notNull()
      .references(() => movies.id, { onDelete: "cascade" }),
    model: text("model").notNull(),
    contentHash: text("content_hash").notNull(),
    embedding: vector("embedding", { dimensions: 768 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("movie_embeddings_movie_id_model_uidx").on(table.movieId, table.model),
    index("movie_embeddings_embedding_hnsw_idx").using(
      "hnsw",
      table.embedding.op("vector_cosine_ops"),
    ),
  ],
).enableRLS();
