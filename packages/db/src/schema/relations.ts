import { relations } from "drizzle-orm";
import { userMovies, userTasteSignals } from "./interactions.js";
import { backgroundJobs } from "./jobs.js";
import { genres, movieAvailability, movieEmbeddings, movieGenres, movies } from "./movies.js";
import { userRecommendations } from "./recommendations.js";
import { users } from "./users.js";
import {
  curatedVibeMovies,
  curatedVibes,
  shareLinks,
  vibeSearches,
  vibeSearchResults,
} from "./vibes.js";

export const usersRelations = relations(users, ({ many }) => ({
  userMovies: many(userMovies),
  tasteSignals: many(userTasteSignals),
  recommendations: many(userRecommendations),
  vibeSearches: many(vibeSearches),
  shareLinks: many(shareLinks),
  backgroundJobs: many(backgroundJobs),
}));

export const moviesRelations = relations(movies, ({ many }) => ({
  movieGenres: many(movieGenres),
  availability: many(movieAvailability),
  embeddings: many(movieEmbeddings),
  userMovies: many(userMovies),
  tasteSignals: many(userTasteSignals),
  recommendations: many(userRecommendations),
  vibeSearchResults: many(vibeSearchResults),
  curatedVibeMovies: many(curatedVibeMovies),
}));

export const genresRelations = relations(genres, ({ many }) => ({
  movieGenres: many(movieGenres),
}));

export const movieGenresRelations = relations(movieGenres, ({ one }) => ({
  movie: one(movies, {
    fields: [movieGenres.movieId],
    references: [movies.id],
  }),
  genre: one(genres, {
    fields: [movieGenres.genreId],
    references: [genres.id],
  }),
}));

export const movieAvailabilityRelations = relations(movieAvailability, ({ one }) => ({
  movie: one(movies, {
    fields: [movieAvailability.movieId],
    references: [movies.id],
  }),
}));

export const movieEmbeddingsRelations = relations(movieEmbeddings, ({ one }) => ({
  movie: one(movies, {
    fields: [movieEmbeddings.movieId],
    references: [movies.id],
  }),
}));

export const userMoviesRelations = relations(userMovies, ({ one }) => ({
  user: one(users, {
    fields: [userMovies.userId],
    references: [users.id],
  }),
  movie: one(movies, {
    fields: [userMovies.movieId],
    references: [movies.id],
  }),
}));

export const userTasteSignalsRelations = relations(userTasteSignals, ({ one }) => ({
  user: one(users, {
    fields: [userTasteSignals.userId],
    references: [users.id],
  }),
  movie: one(movies, {
    fields: [userTasteSignals.movieId],
    references: [movies.id],
  }),
}));

export const userRecommendationsRelations = relations(userRecommendations, ({ one }) => ({
  user: one(users, {
    fields: [userRecommendations.userId],
    references: [users.id],
  }),
  movie: one(movies, {
    fields: [userRecommendations.movieId],
    references: [movies.id],
  }),
}));

export const vibeSearchesRelations = relations(vibeSearches, ({ one, many }) => ({
  user: one(users, {
    fields: [vibeSearches.userId],
    references: [users.id],
  }),
  results: many(vibeSearchResults),
  shareLinks: many(shareLinks),
}));

export const vibeSearchResultsRelations = relations(vibeSearchResults, ({ one }) => ({
  vibeSearch: one(vibeSearches, {
    fields: [vibeSearchResults.vibeSearchId],
    references: [vibeSearches.id],
  }),
  movie: one(movies, {
    fields: [vibeSearchResults.movieId],
    references: [movies.id],
  }),
}));

export const curatedVibesRelations = relations(curatedVibes, ({ many }) => ({
  movies: many(curatedVibeMovies),
}));

export const curatedVibeMoviesRelations = relations(curatedVibeMovies, ({ one }) => ({
  curatedVibe: one(curatedVibes, {
    fields: [curatedVibeMovies.curatedVibeId],
    references: [curatedVibes.id],
  }),
  movie: one(movies, {
    fields: [curatedVibeMovies.movieId],
    references: [movies.id],
  }),
}));

export const shareLinksRelations = relations(shareLinks, ({ one }) => ({
  owner: one(users, {
    fields: [shareLinks.ownerUserId],
    references: [users.id],
  }),
  vibeSearch: one(vibeSearches, {
    fields: [shareLinks.vibeSearchId],
    references: [vibeSearches.id],
  }),
}));

export const backgroundJobsRelations = relations(backgroundJobs, ({ one }) => ({
  user: one(users, {
    fields: [backgroundJobs.userId],
    references: [users.id],
  }),
}));
