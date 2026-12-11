import { sql } from "drizzle-orm";
import {
  check,
  index,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { movies } from "./movies.js";
import { users } from "./users.js";

export const userRecommendations = pgTable(
  "user_recommendations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    movieId: uuid("movie_id")
      .notNull()
      .references(() => movies.id, { onDelete: "cascade" }),
    rank: smallint("rank").notNull(),
    reason: text("reason").notNull(),
    model: text("model").notNull(),
    generatedAt: timestamp("generated_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("user_recommendations_rank_positive_check", sql`${table.rank} > 0`),
    uniqueIndex("user_recommendations_user_id_movie_id_uidx").on(table.userId, table.movieId),
    uniqueIndex("user_recommendations_user_id_rank_uidx").on(table.userId, table.rank),
    index("user_recommendations_movie_id_idx").on(table.movieId),
  ],
).enableRLS();
