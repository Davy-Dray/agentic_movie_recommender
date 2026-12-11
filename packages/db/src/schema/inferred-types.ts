import type { userMovies, userTasteSignals } from "./interactions.js";
import type { backgroundJobs } from "./jobs.js";
import type { genres, movieAvailability, movieEmbeddings, movieGenres, movies } from "./movies.js";
import type { userRecommendations } from "./recommendations.js";
import type { users } from "./users.js";
import type {
  curatedVibeMovies,
  curatedVibes,
  shareLinks,
  vibeSearches,
  vibeSearchResults,
} from "./vibes.js";

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;

export type Movie = typeof movies.$inferSelect;
export type NewMovie = typeof movies.$inferInsert;

export type Genre = typeof genres.$inferSelect;
export type NewGenre = typeof genres.$inferInsert;

export type MovieGenre = typeof movieGenres.$inferSelect;
export type NewMovieGenre = typeof movieGenres.$inferInsert;

export type MovieAvailability = typeof movieAvailability.$inferSelect;
export type NewMovieAvailability = typeof movieAvailability.$inferInsert;

export type MovieEmbedding = typeof movieEmbeddings.$inferSelect;
export type NewMovieEmbedding = typeof movieEmbeddings.$inferInsert;

export type UserMovie = typeof userMovies.$inferSelect;
export type NewUserMovie = typeof userMovies.$inferInsert;

export type UserTasteSignal = typeof userTasteSignals.$inferSelect;
export type NewUserTasteSignal = typeof userTasteSignals.$inferInsert;

export type UserRecommendation = typeof userRecommendations.$inferSelect;
export type NewUserRecommendation = typeof userRecommendations.$inferInsert;

export type VibeSearch = typeof vibeSearches.$inferSelect;
export type NewVibeSearch = typeof vibeSearches.$inferInsert;

export type VibeSearchResult = typeof vibeSearchResults.$inferSelect;
export type NewVibeSearchResult = typeof vibeSearchResults.$inferInsert;

export type CuratedVibe = typeof curatedVibes.$inferSelect;
export type NewCuratedVibe = typeof curatedVibes.$inferInsert;

export type CuratedVibeMovie = typeof curatedVibeMovies.$inferSelect;
export type NewCuratedVibeMovie = typeof curatedVibeMovies.$inferInsert;

export type ShareLink = typeof shareLinks.$inferSelect;
export type NewShareLink = typeof shareLinks.$inferInsert;

export type BackgroundJob = typeof backgroundJobs.$inferSelect;
export type NewBackgroundJob = typeof backgroundJobs.$inferInsert;
