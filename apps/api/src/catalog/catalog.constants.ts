export const CATALOG_SYNC_QUEUE = "catalog-sync";
export const SYNC_GENRES_JOB = "sync-genres";
export const REFRESH_MOVIE_JOB = "refresh-movie";
export const SEED_POPULAR_CATALOG_JOB = "seed-popular-catalog";

export const DEFAULT_REGION = "US";
export const TMDB_BASE_URL = "https://api.themoviedb.org/3";
export const TMDB_IMAGE_BASE_URL = "https://image.tmdb.org/t/p/";
export const TMDB_DEFAULT_LANGUAGE = "en-US";

export const MOVIE_FRESHNESS_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
export const AVAILABILITY_FRESHNESS_MS = 24 * 60 * 60 * 1000; // 24 hours

export const GENRES_CACHE_KEY = "catalog:genres";
export const GENRES_CACHE_TTL_SECONDS = 3600; // 1 hour
export const SEARCH_CACHE_KEY_PREFIX = "catalog:search:";
export const SEARCH_CACHE_TTL_SECONDS = 900; // 15 minutes

export const TMDB_CIRCUIT_OPEN_KEY = "tmdb:circuit_open";
export const TMDB_CIRCUIT_OPEN_TTL_SECONDS = 60;
export const SINGLE_FLIGHT_LOCK_PREFIX = "catalog:lock:movie:";
export const SINGLE_FLIGHT_LOCK_TTL_MS = 30_000;
export const SINGLE_FLIGHT_HTTP_WAIT_MS = 5_000;
export const BULLMQ_ENQUEUE_TIMEOUT_MS = 2_000;

export const MAX_SEARCH_PAGES = 10;
export const MAX_CAST_MEMBERS = 10;
export const MAX_INT32 = 2_147_483_647;

export const CATALOG_ATTRIBUTION = {
  tmdb: "This product uses the TMDB API but is not endorsed or certified by TMDB.",
  justWatch: "Streaming availability data provided by JustWatch via TMDB.",
} as const;

export const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const ISO_ALPHA2_REGEX = /^[A-Z]{2}$/;
const NON_COUNTRY_REGION_CODES = new Set(["EU", "EZ", "QO", "UN", "XA", "XB", "ZZ"]);

const regionDisplayNames = new Intl.DisplayNames(["en"], {
  type: "region",
  fallback: "none",
});

export function isValidIsoCountryCode(code: string): boolean {
  if (!ISO_ALPHA2_REGEX.test(code) || NON_COUNTRY_REGION_CODES.has(code)) {
    return false;
  }
  const label = regionDisplayNames.of(code);
  return typeof label === "string" && label.length > 0 && label !== "Unknown Region";
}

export function buildMovieSlug(title: string, tmdbId: number): string {
  const ascii = title
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return ascii.length > 0 ? `${ascii}-${tmdbId}` : `movie-${tmdbId}`;
}

export function buildGenreSlug(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function normalizeTitleForMatch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function normalizeReleaseDate(raw: string | null | undefined): {
  releaseDate: string | null;
  releaseYear: number | null;
} {
  if (!raw || !ISO_DATE_REGEX.test(raw)) {
    return { releaseDate: null, releaseYear: null };
  }
  const year = Number.parseInt(raw.slice(0, 4), 10);
  if (!Number.isFinite(year) || year < 1800 || year > 2200) {
    return { releaseDate: null, releaseYear: null };
  }
  return { releaseDate: raw, releaseYear: year };
}

export function normalizeNonEmptyString(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") {
    return null;
  }
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}
