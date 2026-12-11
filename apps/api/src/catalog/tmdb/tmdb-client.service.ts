import type { MovieCredits, MovieWatchProvider, MovieWatchProviders } from "@movie-app/db";
import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import {
  buildMovieSlug,
  MAX_CAST_MEMBERS,
  MAX_SEARCH_PAGES,
  normalizeNonEmptyString,
  normalizeReleaseDate,
  TMDB_BASE_URL,
  TMDB_DEFAULT_LANGUAGE,
} from "../catalog.constants";
import {
  type NormalizedMoviePayload,
  type NormalizedRegionAvailability,
  type NormalizedSearchResponse,
  type TmdbGenreItem,
  type TmdbMovieDetailRaw,
  TmdbNotFoundError,
  type TmdbPaginatedMoviesRaw,
  type TmdbRegionWatchProvidersRaw,
  TmdbUnavailableError,
  type TmdbWatchProviderRaw,
  type TmdbWatchProvidersResponseRaw,
} from "./tmdb.types";
import { TmdbRateLimiterService } from "./tmdb-rate-limiter.service";

export interface TmdbRequestContext {
  mode: "http" | "worker" | "cli";
}

const HTTP_RATE_WAIT_MS = 2_000;
const BACKGROUND_RATE_WAIT_MS = 30_000;

@Injectable()
export class TmdbClientService {
  private readonly logger = new Logger(TmdbClientService.name);
  private readonly httpTimeoutMs: number;
  private readonly workerTimeoutMs: number;

  constructor(
    private readonly configService: ConfigService,
    private readonly rateLimiter: TmdbRateLimiterService,
  ) {
    const httpMs = Number.parseInt(configService.get<string>("TMDB_TIMEOUT_MS") ?? "5000", 10);
    const workerMs = Number.parseInt(
      configService.get<string>("TMDB_WORKER_TIMEOUT_MS") ?? "15000",
      10,
    );
    this.httpTimeoutMs = Number.isFinite(httpMs) && httpMs > 0 ? httpMs : 5000;
    this.workerTimeoutMs = Number.isFinite(workerMs) && workerMs > 0 ? workerMs : 15000;
  }

  private getToken(): string {
    const token = this.configService.get<string>("TMDB_API_TOKEN")?.trim();
    if (!token) {
      throw new TmdbUnavailableError("TMDB_API_TOKEN is not configured", 503, false);
    }
    return token;
  }

  private async requestJson<T>(
    path: string,
    query: Record<string, string | number | boolean | undefined>,
    ctx: TmdbRequestContext,
  ): Promise<T> {
    const token = this.getToken();
    const rateWaitMs = ctx.mode === "http" ? HTTP_RATE_WAIT_MS : BACKGROUND_RATE_WAIT_MS;
    await this.rateLimiter.acquireSlot(rateWaitMs);

    const url = new URL(`${TMDB_BASE_URL}${path}`);
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) {
        url.searchParams.set(key, String(value));
      }
    }

    const timeoutMs = ctx.mode === "http" ? this.httpTimeoutMs : this.workerTimeoutMs;

    let response: Response;
    try {
      response = await fetch(url, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.logger.warn(`TMDB fetch failed (${path}): ${msg}`);
      throw new TmdbUnavailableError(`TMDB request failed: ${msg}`, 503, true);
    }

    if (response.status === 404) {
      throw new TmdbNotFoundError(`TMDB resource not found (${path})`);
    }

    if (response.status === 400 || response.status === 401 || response.status === 403) {
      this.logger.error(`TMDB rejected request (${path}) with HTTP ${response.status}`);
      throw new TmdbUnavailableError(
        `TMDB authentication or request error (HTTP ${response.status})`,
        response.status,
        false,
      );
    }

    if (response.status === 429 || response.status >= 500) {
      this.logger.warn(`TMDB returned HTTP ${response.status} for ${path}`);
      throw new TmdbUnavailableError(
        `TMDB temporarily unavailable (HTTP ${response.status})`,
        response.status,
        true,
      );
    }

    if (!response.ok) {
      throw new TmdbUnavailableError(
        `Unexpected TMDB response (HTTP ${response.status})`,
        response.status,
        true,
      );
    }

    try {
      return (await response.json()) as T;
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      throw new TmdbUnavailableError(`Invalid JSON from TMDB: ${msg}`, 503, true);
    }
  }

  async fetchGenres(ctx: TmdbRequestContext = { mode: "http" }): Promise<TmdbGenreItem[]> {
    const data = await this.requestJson<{ genres?: TmdbGenreItem[] }>(
      "/genre/movie/list",
      { language: TMDB_DEFAULT_LANGUAGE },
      ctx,
    );
    return (data.genres ?? []).filter(
      (g): g is TmdbGenreItem =>
        typeof g.id === "number" &&
        Number.isInteger(g.id) &&
        typeof g.name === "string" &&
        g.name.trim().length > 0,
    );
  }

  async fetchMovieDetail(
    tmdbId: number,
    ctx: TmdbRequestContext = { mode: "http" },
  ): Promise<NormalizedMoviePayload> {
    const raw = await this.requestJson<TmdbMovieDetailRaw>(
      `/movie/${tmdbId}`,
      {
        language: TMDB_DEFAULT_LANGUAGE,
        append_to_response: "credits,watch/providers",
      },
      ctx,
    );

    if (raw.adult === true) {
      throw new TmdbNotFoundError("Adult titles are excluded from catalog");
    }

    const title = normalizeNonEmptyString(raw.title) ?? `Movie ${tmdbId}`;
    const { releaseDate, releaseYear } = normalizeReleaseDate(raw.release_date);
    const runtimeMinutes =
      typeof raw.runtime === "number" && Number.isFinite(raw.runtime) && raw.runtime > 0
        ? Math.round(raw.runtime)
        : null;

    const voteAverage =
      typeof raw.vote_average === "number" && Number.isFinite(raw.vote_average)
        ? Math.round(raw.vote_average * 10) / 10
        : null;

    const credits: MovieCredits = {
      directors: (raw.credits?.crew ?? [])
        .filter((member) => member.job === "Director" && typeof member.id === "number")
        .map((member) => ({
          tmdbId: member.id,
          name: member.name,
        })),
      cast: [...(raw.credits?.cast ?? [])]
        .sort((a, b) => (a.order ?? 9999) - (b.order ?? 9999))
        .slice(0, MAX_CAST_MEMBERS)
        .map((member) => ({
          tmdbId: member.id,
          name: member.name,
          character: member.character ?? "",
          profilePath: normalizeNonEmptyString(member.profile_path),
        })),
    };

    const rawRegions = raw["watch/providers"]?.results ?? {};
    const watchProvidersByRegion: NormalizedMoviePayload["watchProvidersByRegion"] = {};
    for (const [regionCode, regionData] of Object.entries(rawRegions)) {
      watchProvidersByRegion[regionCode.toUpperCase()] = mapRegionWatchProviders(regionData);
    }

    return {
      tmdbId: raw.id,
      slug: buildMovieSlug(title, raw.id),
      title,
      originalTitle: normalizeNonEmptyString(raw.original_title),
      overview: normalizeNonEmptyString(raw.overview),
      releaseDate,
      releaseYear,
      runtimeMinutes,
      posterPath: normalizeNonEmptyString(raw.poster_path),
      backdropPath: normalizeNonEmptyString(raw.backdrop_path),
      originalLanguage: normalizeNonEmptyString(raw.original_language),
      voteAverage,
      voteCount:
        typeof raw.vote_count === "number" && Number.isFinite(raw.vote_count)
          ? Math.round(raw.vote_count)
          : null,
      popularity:
        typeof raw.popularity === "number" && Number.isFinite(raw.popularity)
          ? raw.popularity
          : null,
      credits,
      genres: (raw.genres ?? []).filter(
        (g): g is TmdbGenreItem =>
          typeof g.id === "number" && typeof g.name === "string" && g.name.trim().length > 0,
      ),
      watchProvidersByRegion,
    };
  }

  async fetchMovieWatchProviders(
    tmdbId: number,
    region: string,
    ctx: TmdbRequestContext = { mode: "http" },
  ): Promise<NormalizedRegionAvailability> {
    const raw = await this.requestJson<TmdbWatchProvidersResponseRaw>(
      `/movie/${tmdbId}/watch/providers`,
      {},
      ctx,
    );
    const regionData = raw.results?.[region];
    const mapped = mapRegionWatchProviders(regionData);
    return {
      region,
      tmdbLink: mapped.tmdbLink,
      providers: mapped.providers,
    };
  }

  async searchMovies(
    params: { query: string; year?: number; page: number },
    ctx: TmdbRequestContext = { mode: "http" },
  ): Promise<NormalizedSearchResponse> {
    const raw = await this.requestJson<TmdbPaginatedMoviesRaw>(
      "/search/movie",
      {
        query: params.query,
        primary_release_year: params.year,
        page: params.page,
        include_adult: false,
        language: TMDB_DEFAULT_LANGUAGE,
      },
      ctx,
    );

    const results = (raw.results ?? [])
      .filter((item) => item.adult !== true && typeof item.id === "number")
      .map((item) => {
        const { releaseYear } = normalizeReleaseDate(item.release_date);
        const voteAverage =
          typeof item.vote_average === "number" && Number.isFinite(item.vote_average)
            ? Math.round(item.vote_average * 10) / 10
            : null;
        return {
          tmdbId: item.id,
          title: normalizeNonEmptyString(item.title) ?? `Movie ${item.id}`,
          originalTitle: normalizeNonEmptyString(item.original_title),
          overview: normalizeNonEmptyString(item.overview),
          releaseYear,
          posterPath: normalizeNonEmptyString(item.poster_path),
          voteAverage,
          genreTmdbIds: Array.isArray(item.genre_ids) ? item.genre_ids : [],
        };
      });

    return {
      page: raw.page ?? params.page,
      totalPages: Math.min(raw.total_pages ?? 0, MAX_SEARCH_PAGES),
      totalResults: raw.total_results ?? results.length,
      results,
    };
  }

  async fetchMovieListPage(
    listType: "popular" | "top_rated",
    page: number,
    ctx: TmdbRequestContext = { mode: "cli" },
  ): Promise<TmdbPaginatedMoviesRaw> {
    return this.requestJson<TmdbPaginatedMoviesRaw>(
      `/movie/${listType}`,
      {
        language: TMDB_DEFAULT_LANGUAGE,
        page,
      },
      ctx,
    );
  }
}

function mapProviderList(list: TmdbWatchProviderRaw[] | undefined): MovieWatchProvider[] {
  if (!Array.isArray(list)) {
    return [];
  }
  return [...list]
    .sort((a, b) => (a.display_priority ?? 9999) - (b.display_priority ?? 9999))
    .map((p) => ({
      providerId: p.provider_id,
      providerName: p.provider_name,
      logoPath: normalizeNonEmptyString(p.logo_path),
      displayPriority: p.display_priority ?? 9999,
    }));
}

function mapRegionWatchProviders(regionData: TmdbRegionWatchProvidersRaw | undefined): {
  tmdbLink: string | null;
  providers: MovieWatchProviders;
} {
  return {
    tmdbLink: normalizeNonEmptyString(regionData?.link),
    providers: {
      flatrate: mapProviderList(regionData?.flatrate),
      rent: mapProviderList(regionData?.rent),
      buy: mapProviderList(regionData?.buy),
      free: mapProviderList(regionData?.free),
    },
  };
}
