import { randomUUID } from "node:crypto";
import { Inject, Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type Redis from "ioredis";
import { REDIS_CACHE_CLIENT } from "../../infrastructure/redis/redis.module";
import {
  SINGLE_FLIGHT_LOCK_PREFIX,
  SINGLE_FLIGHT_LOCK_TTL_MS,
  TMDB_CIRCUIT_OPEN_KEY,
  TMDB_CIRCUIT_OPEN_TTL_SECONDS,
} from "../catalog.constants";
import { TmdbUnavailableError } from "./tmdb.types";

const RATE_LIMIT_KEY_PREFIX = "tmdb:rl:sec:";
const RATE_LIMIT_KEY_TTL_SECONDS = 2;

const RELEASE_LOCK_LUA = `
if redis.call("GET", KEYS[1]) == ARGV[1] then
  return redis.call("DEL", KEYS[1])
else
  return 0
end
`;

export interface SingleFlightLockHandle {
  key: string;
  token: string;
}

@Injectable()
export class TmdbRateLimiterService {
  private readonly logger = new Logger(TmdbRateLimiterService.name);
  private readonly maxRps: number;

  constructor(
    @Inject(REDIS_CACHE_CLIENT) private readonly redisCache: Redis,
    configService: ConfigService,
  ) {
    const configured = Number.parseInt(
      configService.get<string>("TMDB_RATE_LIMIT_RPS") ?? "25",
      10,
    );
    this.maxRps = Number.isFinite(configured) && configured > 0 ? configured : 25;
  }

  /**
   * Acquires one TMDB request slot under the shared Redis per second ceiling.
   * Fails open if Redis itself is unreachable so local/degraded runs still work.
   */
  async acquireSlot(maxWaitMs: number): Promise<void> {
    const deadline = Date.now() + maxWaitMs;

    while (true) {
      const epochSec = Math.floor(Date.now() / 1000);
      const key = `${RATE_LIMIT_KEY_PREFIX}${epochSec}`;
      try {
        const count = await this.redisCache.incr(key);
        if (count === 1) {
          await this.redisCache.expire(key, RATE_LIMIT_KEY_TTL_SECONDS);
        }
        if (count <= this.maxRps) {
          return;
        }
      } catch (error) {
        this.logger.warn(
          `Redis rate limiter unavailable, failing open: ${error instanceof Error ? error.message : String(error)}`,
        );
        return;
      }

      const now = Date.now();
      if (now >= deadline) {
        throw new TmdbUnavailableError("TMDB request rate budget saturated", 503, true);
      }

      const msUntilNextSec = 1000 - (now % 1000) + Math.floor(Math.random() * 40);
      const sleepMs = Math.min(msUntilNextSec, Math.max(10, deadline - now));
      await new Promise((resolve) => setTimeout(resolve, sleepMs));
    }
  }

  async isCircuitOpen(): Promise<boolean> {
    try {
      const value = await this.redisCache.get(TMDB_CIRCUIT_OPEN_KEY);
      return value !== null;
    } catch (error) {
      this.logger.warn(
        `Failed to read TMDB circuit state from Redis: ${error instanceof Error ? error.message : String(error)}`,
      );
      throw new TmdbUnavailableError("Catalog circuit state unavailable", 503, true);
    }
  }

  async tripCircuit(reason: string): Promise<void> {
    try {
      await this.redisCache.set(
        TMDB_CIRCUIT_OPEN_KEY,
        reason.slice(0, 120),
        "EX",
        TMDB_CIRCUIT_OPEN_TTL_SECONDS,
      );
    } catch (error) {
      this.logger.warn(
        `Failed to set TMDB circuit flag in Redis: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  async tryAcquireSingleFlightLock(tmdbId: number): Promise<SingleFlightLockHandle | null> {
    const key = `${SINGLE_FLIGHT_LOCK_PREFIX}${tmdbId}`;
    const token = randomUUID();
    try {
      const result = await this.redisCache.set(key, token, "PX", SINGLE_FLIGHT_LOCK_TTL_MS, "NX");
      if (result === "OK") {
        return { key, token };
      }
      return null;
    } catch (error) {
      this.logger.warn(
        `Redis single flight lock unavailable, proceeding unlocked: ${error instanceof Error ? error.message : String(error)}`,
      );
      return { key, token: "" };
    }
  }

  async releaseSingleFlightLock(handle: SingleFlightLockHandle | null): Promise<void> {
    if (!handle?.token) {
      return;
    }
    try {
      await this.redisCache.eval(RELEASE_LOCK_LUA, 1, handle.key, handle.token);
    } catch (error) {
      this.logger.warn(
        `Failed to release single flight lock ${handle.key}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}
