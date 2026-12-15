import { createHash, randomUUID } from "node:crypto";
import {
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import type Redis from "ioredis";
import { TMDB_IMAGE_BASE_URL } from "../catalog/catalog.constants";
import { CatalogService } from "../catalog/catalog.service";
import { REDIS_CACHE_CLIENT } from "../infrastructure/redis/redis.module";
import {
  GeminiVibeService,
  VibeGeminiConfigError,
  VibeGeminiGenerationError,
} from "./gemini-vibe.service";
import {
  DAILY_VIBE_SEARCH_LIMIT,
  RELEASE_VIBE_LOCK_LUA,
  VIBE_CACHE_KEY_PREFIX,
  VIBE_CACHE_MODEL_PREFIX,
  VIBE_CACHE_TTL_SECONDS,
  VIBE_DEFAULT_HISTORY_LIMIT,
  VIBE_INFLIGHT_KEY_PREFIX,
  VIBE_INFLIGHT_TTL_SECONDS,
  VIBE_MAX_VISIBLE_RESULTS,
  VIBE_RESOLUTION_BATCH_SIZE,
} from "./vibes.constants";
import type {
  CuratedVibeDetailDto,
  CuratedVibeListResponseDto,
  VibeHistoryResponseDto,
  VibeSearchDetailDto,
  VibeSearchRequestDto,
} from "./vibes.dto";
import { type HydratedVibeSearch, VibesRepository } from "./vibes.repository";

interface CachedVibePool {
  model: string;
  items: Array<{ movieId: string; reason: string }>;
}

@Injectable()
export class VibesService {
  private readonly logger = new Logger(VibesService.name);

  constructor(
    private readonly repo: VibesRepository,
    private readonly geminiVibe: GeminiVibeService,
    private readonly catalogService: CatalogService,
    @Inject(REDIS_CACHE_CLIENT) private readonly redisCache: Redis,
  ) {}

  async searchByVibe(
    userId: string,
    userRegion: string,
    dto: VibeSearchRequestDto,
  ): Promise<VibeSearchDetailDto> {
    const prompt = dto.prompt;
    const normalizedPrompt = prompt.toLowerCase();
    const excludeSeen = dto.excludeSeen ?? true;
    const cacheKey = `${VIBE_CACHE_KEY_PREFIX}${createHash("sha256").update(normalizedPrompt).digest("hex")}`;

    let pool = await this.readCache(cacheKey);
    const isCached = pool !== null;

    if (!pool) {
      // Pre-check quota before calling Gemini so exhausted users fail fast
      const usedToday = await this.repo.countUncachedSearchesToday(userId);
      if (usedToday >= DAILY_VIBE_SEARCH_LIMIT) {
        throw new HttpException(
          {
            code: "VIBE_QUOTA_EXCEEDED",
            message: `You have reached the daily limit of ${DAILY_VIBE_SEARCH_LIMIT} new vibe searches. Try again tomorrow or click a recent vibe.`,
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }

      const lockKey = `${VIBE_INFLIGHT_KEY_PREFIX}${userId}`;
      const lockToken = randomUUID();
      const lockAcquired = await this.tryAcquireInflightLock(lockKey, lockToken);
      if (!lockAcquired) {
        throw new HttpException(
          {
            code: "VIBE_SEARCH_IN_PROGRESS",
            message: "Another vibe search is already running. Please wait a moment and try again.",
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }

      try {
        pool = await this.generateAndResolveCandidates(prompt, userRegion);
        await this.writeCache(cacheKey, pool);
      } finally {
        await this.releaseInflightLock(lockKey, lockToken);
      }
    }

    // Filter out watched and dismissed movies per caller when excludeSeen is true
    const seenMovieIds = excludeSeen ? await this.repo.getSeenMovieIds(userId) : new Set<string>();
    let filteredOutCount = 0;
    const selected: Array<{ movieId: string; rank: number; reason: string }> = [];

    for (const candidate of pool.items) {
      if (excludeSeen && seenMovieIds.has(candidate.movieId)) {
        filteredOutCount += 1;
        continue;
      }
      if (selected.length < VIBE_MAX_VISIBLE_RESULTS) {
        selected.push({
          movieId: candidate.movieId,
          rank: selected.length + 1,
          reason: candidate.reason,
        });
      }
    }

    const storedModel = isCached ? `${VIBE_CACHE_MODEL_PREFIX}${pool.model}` : pool.model;
    const persisted = await this.repo.persistVibeSearch({
      userId,
      prompt,
      normalizedPrompt,
      storedModel,
      isCached,
      items: selected,
    });

    if (persisted.status === "user_inactive") {
      throw new ForbiddenException({
        code: "ACCOUNT_SCHEDULED_FOR_DELETION",
        message: "Your account is scheduled for deletion. Restore it from Account settings.",
      });
    }
    if (persisted.status === "quota_exceeded") {
      throw new HttpException(
        {
          code: "VIBE_QUOTA_EXCEEDED",
          message: `You have reached the daily limit of ${DAILY_VIBE_SEARCH_LIMIT} new vibe searches. Try again tomorrow.`,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const hydrated = await this.repo.getOwnedVibeSearch(userId, persisted.searchId);
    if (!hydrated) {
      throw new ServiceUnavailableException({
        code: "VIBE_SEARCH_UNAVAILABLE",
        message: "Could not load your vibe search results. Please try again.",
      });
    }

    return this.toDetailDto(hydrated, {
      filteredOutCount,
      searchesRemainingToday: persisted.searchesRemainingToday,
    });
  }

  async getHistory(userId: string, limit?: number): Promise<VibeHistoryResponseDto> {
    const resolvedLimit = limit ?? VIBE_DEFAULT_HISTORY_LIMIT;
    const [searches, usedToday] = await Promise.all([
      this.repo.listHistory(userId, resolvedLimit),
      this.repo.countUncachedSearchesToday(userId),
    ]);

    return {
      searches: searches.map((row) => ({
        id: row.id,
        prompt: row.prompt,
        resultCount: row.resultCount,
        createdAt: row.createdAt.toISOString(),
      })),
      searchesRemainingToday: Math.max(0, DAILY_VIBE_SEARCH_LIMIT - usedToday),
      dailySearchLimit: DAILY_VIBE_SEARCH_LIMIT,
    };
  }

  async getSearchById(userId: string, searchId: string): Promise<VibeSearchDetailDto> {
    const [hydrated, usedToday] = await Promise.all([
      this.repo.getOwnedVibeSearch(userId, searchId),
      this.repo.countUncachedSearchesToday(userId),
    ]);

    if (!hydrated) {
      throw new NotFoundException({
        code: "VIBE_SEARCH_NOT_FOUND",
        message: "Vibe search not found",
      });
    }

    return this.toDetailDto(hydrated, {
      filteredOutCount: 0,
      searchesRemainingToday: Math.max(0, DAILY_VIBE_SEARCH_LIMIT - usedToday),
    });
  }

  async listCuratedVibes(): Promise<CuratedVibeListResponseDto> {
    const rows = await this.repo.listPublishedCuratedVibes();
    return {
      imageBaseUrl: TMDB_IMAGE_BASE_URL,
      items: rows.map((row) => ({
        id: row.id,
        slug: row.slug,
        title: row.title,
        description: row.description,
        prompt: row.prompt,
        movieCount: row.movieCount,
        previewPosters: row.previewPosters,
        updatedAt: row.updatedAt.toISOString(),
      })),
    };
  }

  async getCuratedVibeBySlug(slug: string): Promise<CuratedVibeDetailDto> {
    const hydrated = await this.repo.getPublishedCuratedVibeBySlug(slug);
    if (!hydrated) {
      throw new NotFoundException({
        code: "CURATED_VIBE_NOT_FOUND",
        message: "Curated vibe collection not found",
      });
    }

    return {
      id: hydrated.id,
      slug: hydrated.slug,
      title: hydrated.title,
      description: hydrated.description,
      prompt: hydrated.prompt,
      updatedAt: hydrated.updatedAt.toISOString(),
      imageBaseUrl: TMDB_IMAGE_BASE_URL,
      items: hydrated.items.map((item) => ({
        rank: item.rank,
        reason: item.reason,
        movie: {
          id: item.movie.id,
          tmdbId: item.movie.tmdbId,
          slug: item.movie.slug,
          title: item.movie.title,
          releaseYear: item.movie.releaseYear,
          runtimeMinutes: item.movie.runtimeMinutes,
          posterPath: item.movie.posterPath,
          genres: item.genres,
        },
      })),
    };
  }

  private async generateAndResolveCandidates(
    prompt: string,
    region: string,
  ): Promise<CachedVibePool> {
    let batch: Awaited<ReturnType<GeminiVibeService["generateForVibe"]>>;
    try {
      batch = await this.geminiVibe.generateForVibe(prompt);
    } catch (error) {
      if (error instanceof VibeGeminiConfigError || error instanceof VibeGeminiGenerationError) {
        this.logger.warn(`Vibe Gemini failure: ${error.message}`);
      } else {
        this.logger.warn(
          `Unexpected vibe Gemini error: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
      throw new ServiceUnavailableException({
        code: "VIBE_SEARCH_UNAVAILABLE",
        message: "Vibe search is temporarily unavailable. Please try again in a moment.",
      });
    }

    const seenResolvedMovieIds = new Set<string>();
    const resolvedItems: Array<{ movieId: string; reason: string }> = [];

    for (let i = 0; i < batch.candidates.length; i += VIBE_RESOLUTION_BATCH_SIZE) {
      const slice = batch.candidates.slice(i, i + VIBE_RESOLUTION_BATCH_SIZE);
      const batchResults = await Promise.all(
        slice.map(async (candidate) => {
          try {
            const movie = await this.catalogService.resolveMovieByTitleAndYear(
              candidate.title,
              candidate.releaseYear ?? undefined,
              region,
              { mode: "http" },
            );
            if (!movie) {
              return { kind: "not_found" as const };
            }
            return { kind: "ok" as const, movieId: movie.id, reason: candidate.reason };
          } catch (error) {
            if (error instanceof NotFoundException) {
              return { kind: "not_found" as const };
            }
            if (error instanceof ServiceUnavailableException) {
              return { kind: "unavailable" as const };
            }
            this.logger.warn(
              `Skipping vibe candidate "${candidate.title}": ${error instanceof Error ? error.message : String(error)}`,
            );
            return { kind: "not_found" as const };
          }
        }),
      );

      // Abort immediately on TMDB outage so we never poison the 24h Redis cache with partial hits
      if (batchResults.some((result) => result.kind === "unavailable")) {
        throw new ServiceUnavailableException({
          code: "VIBE_SEARCH_UNAVAILABLE",
          message: "Movie catalog is temporarily unavailable. Please try again in a moment.",
        });
      }

      for (const result of batchResults) {
        if (result.kind === "ok" && !seenResolvedMovieIds.has(result.movieId)) {
          seenResolvedMovieIds.add(result.movieId);
          resolvedItems.push({ movieId: result.movieId, reason: result.reason });
        }
      }
    }

    if (resolvedItems.length === 0) {
      throw new ServiceUnavailableException({
        code: "VIBE_SEARCH_UNAVAILABLE",
        message: "Could not match movies for that vibe right now. Try rephrasing your prompt.",
      });
    }

    return {
      model: batch.model,
      items: resolvedItems,
    };
  }

  private toDetailDto(
    hydrated: HydratedVibeSearch,
    meta: { filteredOutCount: number; searchesRemainingToday: number },
  ): VibeSearchDetailDto {
    const cached = hydrated.storedModel.startsWith(VIBE_CACHE_MODEL_PREFIX);
    const model = cached
      ? hydrated.storedModel.slice(VIBE_CACHE_MODEL_PREFIX.length)
      : hydrated.storedModel;

    return {
      id: hydrated.id,
      prompt: hydrated.prompt,
      model,
      cached,
      createdAt: hydrated.createdAt.toISOString(),
      filteredOutCount: meta.filteredOutCount,
      searchesRemainingToday: meta.searchesRemainingToday,
      dailySearchLimit: DAILY_VIBE_SEARCH_LIMIT,
      imageBaseUrl: TMDB_IMAGE_BASE_URL,
      items: hydrated.items.map((item) => ({
        id: item.id,
        rank: item.rank,
        reason: item.reason,
        libraryStatus: item.libraryStatus,
        movie: {
          id: item.movie.id,
          tmdbId: item.movie.tmdbId,
          slug: item.movie.slug,
          title: item.movie.title,
          releaseYear: item.movie.releaseYear,
          runtimeMinutes: item.movie.runtimeMinutes,
          posterPath: item.movie.posterPath,
          genres: item.genres,
        },
      })),
    };
  }

  private async readCache(key: string): Promise<CachedVibePool | null> {
    try {
      const raw = await this.redisCache.get(key);
      if (!raw) {
        return null;
      }
      const parsed = JSON.parse(raw) as CachedVibePool;
      if (
        typeof parsed === "object" &&
        parsed !== null &&
        typeof parsed.model === "string" &&
        Array.isArray(parsed.items) &&
        parsed.items.length > 0
      ) {
        return parsed;
      }
      return null;
    } catch (error) {
      this.logger.warn(
        `Redis vibe cache read failed (failing open): ${error instanceof Error ? error.message : String(error)}`,
      );
      return null;
    }
  }

  private async writeCache(key: string, pool: CachedVibePool): Promise<void> {
    try {
      await this.redisCache.set(key, JSON.stringify(pool), "EX", VIBE_CACHE_TTL_SECONDS);
    } catch (error) {
      this.logger.warn(
        `Redis vibe cache write failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  private async tryAcquireInflightLock(key: string, token: string): Promise<boolean> {
    try {
      const res = await this.redisCache.set(key, token, "EX", VIBE_INFLIGHT_TTL_SECONDS, "NX");
      return res === "OK";
    } catch (error) {
      this.logger.warn(
        `Redis vibe inflight lock failed (failing open): ${error instanceof Error ? error.message : String(error)}`,
      );
      return true;
    }
  }

  private async releaseInflightLock(key: string, token: string): Promise<void> {
    try {
      await this.redisCache.eval(RELEASE_VIBE_LOCK_LUA, 1, key, token);
    } catch (error) {
      this.logger.warn(
        `Redis vibe inflight unlock failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}
