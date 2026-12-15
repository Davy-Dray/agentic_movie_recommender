import { createHash } from "node:crypto";
import type { Genre, MovieCredits, MovieWatchProviders } from "@movie-app/db";
import { InjectQueue } from "@nestjs/bullmq";
import {
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from "@nestjs/common";
import type { Queue } from "bullmq";
import type Redis from "ioredis";
import { REDIS_CACHE_CLIENT } from "../infrastructure/redis/redis.module";
import {
  AVAILABILITY_FRESHNESS_MS,
  BULLMQ_ENQUEUE_TIMEOUT_MS,
  CATALOG_ATTRIBUTION,
  CATALOG_SYNC_QUEUE,
  DEFAULT_REGION,
  GENRES_CACHE_KEY,
  GENRES_CACHE_TTL_SECONDS,
  isValidIsoCountryCode,
  MOVIE_FRESHNESS_MS,
  normalizeTitleForMatch,
  REFRESH_MOVIE_JOB,
  SEARCH_CACHE_KEY_PREFIX,
  SEARCH_CACHE_TTL_SECONDS,
  SINGLE_FLIGHT_HTTP_WAIT_MS,
  TMDB_IMAGE_BASE_URL,
} from "./catalog.constants";
import type { MovieSitemapResponseDto } from "./catalog.dto";
import {
  CatalogRepository,
  type MovieWithDetails,
  type MovieWithGenres,
} from "./catalog.repository";
import {
  type NormalizedSearchResponse,
  type NormalizedSearchResultItem,
  TmdbNotFoundError,
  TmdbUnavailableError,
} from "./tmdb/tmdb.types";
import { TmdbClientService, type TmdbRequestContext } from "./tmdb/tmdb-client.service";
import { TmdbRateLimiterService } from "./tmdb/tmdb-rate-limiter.service";

export interface CatalogMovieDetailResult {
  id: string;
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
  tmdbSyncedAt: string;
  genres: Genre[];
  credits: MovieCredits;
  region: string;
  availability: {
    region: string;
    tmdbLink: string | null;
    providers: MovieWatchProviders;
    fetchedAt: string;
  };
  imageBaseUrl: string;
  attribution: {
    tmdb: string;
    justWatch: string;
  };
}

export interface CatalogSearchResult extends NormalizedSearchResponse {
  imageBaseUrl: string;
}

export interface RefreshMovieJobData {
  tmdbId: number;
  region: string;
}

@Injectable()
export class CatalogService {
  private readonly logger = new Logger(CatalogService.name);

  constructor(
    private readonly repo: CatalogRepository,
    private readonly tmdbClient: TmdbClientService,
    private readonly rateLimiter: TmdbRateLimiterService,
    @Inject(REDIS_CACHE_CLIENT) private readonly redisCache: Redis,
    @Optional() @InjectQueue(CATALOG_SYNC_QUEUE) private readonly syncQueue?: Queue,
  ) {}

  async syncGenres(ctx: TmdbRequestContext = { mode: "http" }): Promise<Genre[]> {
    try {
      const items = await this.tmdbClient.fetchGenres(ctx);
      const saved = await this.repo.upsertGenres(items);
      await this.safeRedisSet(GENRES_CACHE_KEY, JSON.stringify(saved), GENRES_CACHE_TTL_SECONDS);
      return saved;
    } catch (error) {
      if (error instanceof TmdbUnavailableError && ctx.mode === "http") {
        await this.rateLimiter.tripCircuit(error.message);
        throw new ServiceUnavailableException({
          code: "TMDB_UNAVAILABLE",
          message: "Movie catalog service is temporarily unavailable",
        });
      }
      throw error;
    }
  }

  async getGenres(): Promise<Genre[]> {
    const cached = await this.safeRedisGet(GENRES_CACHE_KEY);
    if (cached) {
      try {
        const parsed = JSON.parse(cached) as Genre[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      } catch {
        // Ignore malformed cache payload and read Postgres
      }
    }

    const fromDb = await this.repo.listGenres();
    if (fromDb.length > 0) {
      await this.safeRedisSet(GENRES_CACHE_KEY, JSON.stringify(fromDb), GENRES_CACHE_TTL_SECONDS);
      return fromDb;
    }

    await this.assertCircuitClosedForHttp();
    return this.syncGenres({ mode: "http" });
  }

  async resolveEffectiveRegion(explicitRegion?: string, optionalUserId?: string): Promise<string> {
    if (explicitRegion && isValidIsoCountryCode(explicitRegion)) {
      return explicitRegion;
    }
    if (optionalUserId) {
      const userRegion = await this.repo.findActiveUserRegion(optionalUserId);
      if (userRegion && isValidIsoCountryCode(userRegion)) {
        return userRegion;
      }
    }
    return DEFAULT_REGION;
  }

  async getMovieByIdOrSlug(
    idOrSlug: string,
    explicitRegion?: string,
    optionalUserId?: string,
  ): Promise<CatalogMovieDetailResult> {
    const region = await this.resolveEffectiveRegion(explicitRegion, optionalUserId);
    const existing = await this.repo.findMovieWithDetailsByIdOrSlug(idOrSlug, region);
    if (!existing) {
      throw new NotFoundException({
        code: "MOVIE_NOT_FOUND",
        message: "Movie not found",
      });
    }

    return this.serveOrRefreshCachedMovie(existing, region);
  }

  async getOrFetchMovieByTmdbId(
    tmdbId: number,
    region = DEFAULT_REGION,
    ctx: TmdbRequestContext = { mode: "http" },
  ): Promise<CatalogMovieDetailResult> {
    if (ctx.mode === "http") {
      const existing = await this.repo.findMovieWithDetailsByTmdbId(tmdbId, region);
      if (existing) {
        return this.serveOrRefreshCachedMovie(existing, region);
      }

      await this.assertCircuitClosedForHttp();
      const loaded = await this.fetchAndUpsertWithSingleFlight(tmdbId, region, null, ctx);
      return this.toMovieDetailResult(loaded, region);
    }

    // Worker path: reuse fresh Postgres movie rows to avoid redundant TMDB calls
    if (ctx.mode === "worker") {
      const existing = await this.repo.findMovieWithDetailsByTmdbId(tmdbId, region);
      if (existing && Date.now() - existing.movie.tmdbSyncedAt.getTime() < MOVIE_FRESHNESS_MS) {
        return this.toMovieDetailResult(existing, region);
      }
    }

    // Worker (cold/stale) or CLI path: direct fetch and upsert
    const payload = await this.tmdbClient.fetchMovieDetail(tmdbId, ctx);
    const saved = await this.repo.upsertMovieFromTmdb(payload, region);
    return this.toMovieDetailResult(saved, region);
  }

  async searchMovies(
    rawQuery: string,
    year?: number,
    page = 1,
    ctx: TmdbRequestContext = { mode: "http" },
  ): Promise<CatalogSearchResult> {
    const normalizedQuery = rawQuery.trim().toLowerCase().replace(/\s+/g, " ");
    const hash = createHash("sha256")
      .update(`${normalizedQuery}|${year ?? ""}|${page}`)
      .digest("hex");
    const cacheKey = `${SEARCH_CACHE_KEY_PREFIX}${hash}`;

    const cached = await this.safeRedisGet(cacheKey);
    if (cached) {
      try {
        const parsed = JSON.parse(cached) as NormalizedSearchResponse;
        return { ...parsed, imageBaseUrl: TMDB_IMAGE_BASE_URL };
      } catch {
        // Ignore malformed cache payload
      }
    }

    if (ctx.mode === "http") {
      await this.assertCircuitClosedForHttp();
    }

    try {
      const response = await this.tmdbClient.searchMovies(
        { query: normalizedQuery, year, page },
        ctx,
      );
      await this.safeRedisSet(cacheKey, JSON.stringify(response), SEARCH_CACHE_TTL_SECONDS);
      return { ...response, imageBaseUrl: TMDB_IMAGE_BASE_URL };
    } catch (error) {
      if (error instanceof TmdbUnavailableError && ctx.mode === "http") {
        await this.rateLimiter.tripCircuit(error.message);
        throw new ServiceUnavailableException({
          code: "TMDB_UNAVAILABLE",
          message: "Movie search service is temporarily unavailable",
        });
      }
      throw error;
    }
  }

  async resolveMovieByTitleAndYear(
    title: string,
    year?: number,
    region = DEFAULT_REGION,
    ctx: TmdbRequestContext = { mode: "http" },
  ): Promise<CatalogMovieDetailResult | null> {
    const normalizedTarget = normalizeTitleForMatch(title);
    if (!normalizedTarget) {
      return null;
    }

    // Fast local Postgres lookup first (avoids TMDB search for already cached films)
    const localHit = await this.repo.findMovieByTitleAndYear(title, year, region);
    if (localHit) {
      return this.toMovieDetailResult(localHit, region);
    }

    let search = await this.searchMovies(title, year, 1, ctx);
    let best = pickBestTitleMatch(search.results, normalizedTarget, year);

    if (!best && year !== undefined) {
      // Fallback without year filter to tolerate festival vs theatrical +/-1 year offsets
      search = await this.searchMovies(title, undefined, 1, ctx);
      best = pickBestTitleMatch(search.results, normalizedTarget, year);
    }

    if (!best) {
      return null;
    }

    return this.getOrFetchMovieByTmdbId(best.tmdbId, region, ctx);
  }

  async getStarterDeck(limit = 50): Promise<MovieWithGenres[]> {
    return this.repo.listStarterDeck(limit);
  }

  private async serveOrRefreshCachedMovie(
    existing: MovieWithDetails,
    region: string,
  ): Promise<CatalogMovieDetailResult> {
    const now = Date.now();
    const movieFresh = now - existing.movie.tmdbSyncedAt.getTime() < MOVIE_FRESHNESS_MS;

    // Fresh movie AND fresh regional availability -> pure Postgres read (zero Redis/TMDB)
    if (
      movieFresh &&
      existing.availability &&
      now - existing.availability.fetchedAt.getTime() < AVAILABILITY_FRESHNESS_MS
    ) {
      return this.toMovieDetailResult(existing, region);
    }

    // Missing regional availability (whether movie is fresh or stale) -> synchronous miss
    if (!existing.availability) {
      await this.assertCircuitClosedForHttp();
      const updated = await this.fetchAndUpsertWithSingleFlight(
        existing.movie.tmdbId,
        region,
        movieFresh ? existing : null,
        { mode: "http" },
      );
      return this.toMovieDetailResult(updated, region);
    }

    // Stale movie or stale availability (both rows exist) -> SWR with circuit breaker
    await this.assertCircuitClosedForHttp();
    await this.enqueueRefreshWithTimeout(existing.movie.tmdbId, region);
    return this.toMovieDetailResult(existing, region);
  }

  private async fetchAndUpsertWithSingleFlight(
    tmdbId: number,
    region: string,
    freshMovieOnly: MovieWithDetails | null,
    ctx: TmdbRequestContext,
  ): Promise<MovieWithDetails> {
    const lock = await this.rateLimiter.tryAcquireSingleFlightLock(tmdbId);

    if (lock) {
      try {
        if (freshMovieOnly) {
          const avail = await this.tmdbClient.fetchMovieWatchProviders(tmdbId, region, ctx);
          const savedAvail = await this.repo.upsertMovieAvailability(
            freshMovieOnly.movie.id,
            avail,
          );
          return {
            movie: freshMovieOnly.movie,
            genres: freshMovieOnly.genres,
            availability: savedAvail,
          };
        }

        const payload = await this.tmdbClient.fetchMovieDetail(tmdbId, ctx);
        return await this.repo.upsertMovieFromTmdb(payload, region);
      } catch (error) {
        if (error instanceof TmdbNotFoundError) {
          throw new NotFoundException({
            code: "MOVIE_NOT_FOUND",
            message: "Movie not found",
          });
        }
        if (error instanceof TmdbUnavailableError) {
          await this.rateLimiter.tripCircuit(error.message);
          throw new ServiceUnavailableException({
            code: "TMDB_UNAVAILABLE",
            message: "Movie catalog service is temporarily unavailable",
          });
        }
        throw error;
      } finally {
        await this.rateLimiter.releaseSingleFlightLock(lock);
      }
    }

    // Waiter path: bounded jittered poll waiting for lock holder to persist in Postgres
    const deadline = Date.now() + SINGLE_FLIGHT_HTTP_WAIT_MS;
    while (Date.now() < deadline) {
      const waitMs = 50 + Math.floor(Math.random() * 50);
      await new Promise((resolve) => setTimeout(resolve, waitMs));

      const refreshed = await this.repo.findMovieWithDetailsByTmdbId(tmdbId, region);
      if (refreshed?.availability) {
        const now = Date.now();
        if (
          now - refreshed.movie.tmdbSyncedAt.getTime() < MOVIE_FRESHNESS_MS &&
          now - refreshed.availability.fetchedAt.getTime() < AVAILABILITY_FRESHNESS_MS
        ) {
          return refreshed;
        }
      }

      if (await this.rateLimiter.isCircuitOpen()) {
        throw new ServiceUnavailableException({
          code: "TMDB_UNAVAILABLE",
          message: "Movie catalog service is temporarily unavailable",
        });
      }
    }

    // One final read before failing cleanly
    const finalRead = await this.repo.findMovieWithDetailsByTmdbId(tmdbId, region);
    if (finalRead?.availability) {
      return finalRead;
    }

    throw new ServiceUnavailableException({
      code: "TMDB_UNAVAILABLE",
      message: "Movie catalog refresh timed out",
    });
  }

  private async enqueueRefreshWithTimeout(tmdbId: number, region: string): Promise<void> {
    if (!this.syncQueue) {
      throw new ServiceUnavailableException({
        code: "TMDB_UNAVAILABLE",
        message: "Catalog refresh queue is not configured",
      });
    }

    const jobData: RefreshMovieJobData = { tmdbId, region };
    const enqueuePromise = this.syncQueue.add(REFRESH_MOVIE_JOB, jobData, {
      jobId: `${REFRESH_MOVIE_JOB}-${tmdbId}-${region}`,
      removeOnComplete: true,
      removeOnFail: true,
      attempts: 3,
      backoff: { type: "exponential", delay: 2_000 },
    });

    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        enqueuePromise,
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error("BullMQ enqueue timed out")),
            BULLMQ_ENQUEUE_TIMEOUT_MS,
          );
        }),
      ]);
    } catch (error) {
      this.logger.warn(
        `Failed to enqueue catalog refresh for tmdbId=${tmdbId} (${region}): ${error instanceof Error ? error.message : String(error)}`,
      );
      throw new ServiceUnavailableException({
        code: "TMDB_UNAVAILABLE",
        message: "Movie catalog refresh is temporarily unavailable",
      });
    } finally {
      if (timer) {
        clearTimeout(timer);
      }
    }
  }

  private async assertCircuitClosedForHttp(): Promise<void> {
    try {
      const open = await this.rateLimiter.isCircuitOpen();
      if (open) {
        throw new ServiceUnavailableException({
          code: "TMDB_UNAVAILABLE",
          message: "Movie catalog service is temporarily unavailable",
        });
      }
    } catch (error) {
      if (error instanceof ServiceUnavailableException) {
        throw error;
      }
      throw new ServiceUnavailableException({
        code: "TMDB_UNAVAILABLE",
        message: "Movie catalog service is temporarily unavailable",
      });
    }
  }

  private async safeRedisGet(key: string): Promise<string | null> {
    try {
      return await this.redisCache.get(key);
    } catch (error) {
      this.logger.warn(
        `Redis read failed for ${key}, falling back: ${error instanceof Error ? error.message : String(error)}`,
      );
      return null;
    }
  }

  private async safeRedisSet(key: string, value: string, ttlSeconds: number): Promise<void> {
    try {
      await this.redisCache.set(key, value, "EX", ttlSeconds);
    } catch (error) {
      this.logger.warn(
        `Redis write failed for ${key}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  private toMovieDetailResult(record: MovieWithDetails, region: string): CatalogMovieDetailResult {
    const availability = record.availability ?? {
      region,
      tmdbLink: null,
      providers: { flatrate: [], rent: [], buy: [], free: [] },
      fetchedAt: new Date(),
    };

    return {
      id: record.movie.id,
      tmdbId: record.movie.tmdbId,
      slug: record.movie.slug,
      title: record.movie.title,
      originalTitle: record.movie.originalTitle,
      overview: record.movie.overview,
      releaseDate: record.movie.releaseDate,
      releaseYear: record.movie.releaseYear,
      runtimeMinutes: record.movie.runtimeMinutes,
      posterPath: record.movie.posterPath,
      backdropPath: record.movie.backdropPath,
      originalLanguage: record.movie.originalLanguage,
      voteAverage: record.movie.voteAverage,
      voteCount: record.movie.voteCount,
      popularity: record.movie.popularity,
      tmdbSyncedAt: record.movie.tmdbSyncedAt.toISOString(),
      genres: record.genres,
      credits: record.movie.credits,
      region,
      availability: {
        region: availability.region,
        tmdbLink: availability.tmdbLink,
        providers: availability.providers,
        fetchedAt: availability.fetchedAt.toISOString(),
      },
      imageBaseUrl: TMDB_IMAGE_BASE_URL,
      attribution: { ...CATALOG_ATTRIBUTION },
    };
  }
  async getSitemapMovies(): Promise<MovieSitemapResponseDto> {
    const rows = await this.repo.listSitemapMovies(5000);
    return {
      items: rows.map((row) => ({
        slug: row.slug,
        updatedAt: row.updatedAt.toISOString(),
      })),
    };
  }
}

function pickBestTitleMatch(
  candidates: NormalizedSearchResultItem[],
  normalizedTarget: string,
  targetYear?: number,
): NormalizedSearchResultItem | null {
  let best: NormalizedSearchResultItem | null = null;
  let bestScore = -1;

  for (const item of candidates) {
    const normTitle = normalizeTitleForMatch(item.title);
    const normOriginal = item.originalTitle ? normalizeTitleForMatch(item.originalTitle) : "";
    const exactTitle = normTitle === normalizedTarget || normOriginal === normalizedTarget;
    const prefixOrContained =
      !exactTitle &&
      normalizedTarget.length >= 4 &&
      (normTitle.startsWith(normalizedTarget) || normalizedTarget.startsWith(normTitle));

    if (!exactTitle && !prefixOrContained) {
      continue;
    }

    let score = exactTitle ? 100 : 60;
    if (targetYear !== undefined) {
      if (item.releaseYear === targetYear) {
        score += 40;
      } else if (item.releaseYear !== null && Math.abs(item.releaseYear - targetYear) <= 1) {
        score += 20;
      } else {
        // Reject conflicting release years (>1 year off)
        continue;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      best = item;
    }
  }

  return bestScore >= 80 || (targetYear === undefined && bestScore >= 100) ? best : null;
}
