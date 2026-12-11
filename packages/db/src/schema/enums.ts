import { pgEnum } from "drizzle-orm/pg-core";

export const userMovieStatusEnum = pgEnum("user_movie_status", [
  "watchlist",
  "watched",
  "dismissed",
]);

export const tasteSignalSourceEnum = pgEnum("taste_signal_source", [
  "swipe",
  "letterboxd",
  "manual",
]);

export const swipeSentimentEnum = pgEnum("swipe_sentiment", ["like", "dislike", "skip"]);

export const shareTargetTypeEnum = pgEnum("share_target_type", ["watchlist", "vibe_search"]);

export const backgroundJobTypeEnum = pgEnum("background_job_type", [
  "letterboxd_import",
  "recommendation_refresh",
]);

export const backgroundJobStatusEnum = pgEnum("background_job_status", [
  "queued",
  "running",
  "completed",
  "failed",
]);
