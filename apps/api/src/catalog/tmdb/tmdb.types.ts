import type { MovieCredits, MovieWatchProviders } from "@movie-app/db";

export interface TmdbGenreItem {
  id: number;
  name: string;
}

export interface TmdbSearchMovieRaw {
  id: number;
  title?: string;
  original_title?: string;
  overview?: string;
  release_date?: string;
  poster_path?: string | null;
  vote_average?: number;
  genre_ids?: number[];
  adult?: boolean;
}

export interface TmdbPaginatedMoviesRaw {
  page: number;
  total_pages: number;
  total_results: number;
  results: TmdbSearchMovieRaw[];
}

export interface TmdbWatchProviderRaw {
  provider_id: number;
  provider_name: string;
  logo_path?: string | null;
  display_priority?: number;
}

export interface TmdbRegionWatchProvidersRaw {
  link?: string;
  flatrate?: TmdbWatchProviderRaw[];
  rent?: TmdbWatchProviderRaw[];
  buy?: TmdbWatchProviderRaw[];
  free?: TmdbWatchProviderRaw[];
}

export interface TmdbWatchProvidersResponseRaw {
  id: number;
  results?: Record<string, TmdbRegionWatchProvidersRaw>;
}

export interface TmdbMovieDetailRaw {
  id: number;
  adult?: boolean;
  title?: string;
  original_title?: string;
  overview?: string;
  release_date?: string;
  runtime?: number | null;
  poster_path?: string | null;
  backdrop_path?: string | null;
  original_language?: string | null;
  vote_average?: number | null;
  vote_count?: number | null;
  popularity?: number | null;
  genres?: TmdbGenreItem[];
  credits?: {
    cast?: Array<{
      id: number;
      name: string;
      character?: string;
      profile_path?: string | null;
      order?: number;
    }>;
    crew?: Array<{
      id: number;
      name: string;
      job?: string;
    }>;
  };
  "watch/providers"?: {
    results?: Record<string, TmdbRegionWatchProvidersRaw>;
  };
}

export interface NormalizedMoviePayload {
  tmdbId: number;
  slug: string;
  title: string;
  originalTitle: string | null;
  overview: string | null;
  releaseDate: string | null;
  releaseYear: number | null;
  runtimeMinutes: number | null;
  posterPath: string | null;
  backdropPath: string | null;
  originalLanguage: string | null;
  voteAverage: number | null;
  voteCount: number | null;
  popularity: number | null;
  credits: MovieCredits;
  genres: TmdbGenreItem[];
  watchProvidersByRegion: Record<
    string,
    {
      tmdbLink: string | null;
      providers: MovieWatchProviders;
    }
  >;
}

export interface NormalizedRegionAvailability {
  region: string;
  tmdbLink: string | null;
  providers: MovieWatchProviders;
}

export interface NormalizedSearchResultItem {
  tmdbId: number;
  title: string;
  originalTitle: string | null;
  overview: string | null;
  releaseYear: number | null;
  posterPath: string | null;
  voteAverage: number | null;
  genreTmdbIds: number[];
}

export interface NormalizedSearchResponse {
  page: number;
  totalPages: number;
  totalResults: number;
  results: NormalizedSearchResultItem[];
}

export class TmdbNotFoundError extends Error {
  readonly statusCode = 404;
  constructor(message = "Movie not found on TMDB") {
    super(message);
    this.name = "TmdbNotFoundError";
  }
}

export class TmdbUnavailableError extends Error {
  readonly statusCode: number;
  readonly retryable: boolean;

  constructor(message: string, statusCode = 503, retryable = true) {
    super(message);
    this.name = "TmdbUnavailableError";
    this.statusCode = statusCode;
    this.retryable = retryable;
  }
}
