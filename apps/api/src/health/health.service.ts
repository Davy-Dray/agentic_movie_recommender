import { type DbConnection, sql } from "@movie-app/db";
import { Inject, Injectable } from "@nestjs/common";
import type Redis from "ioredis";
import { DB_CONNECTION } from "../infrastructure/database/database.module";
import { REDIS_CACHE_CLIENT } from "../infrastructure/redis/redis.module";
import type { HealthResponseDto } from "./health.dto";

@Injectable()
export class HealthService {
  constructor(
    @Inject(DB_CONNECTION) private readonly dbConnection: DbConnection,
    @Inject(REDIS_CACHE_CLIENT) private readonly redisClient: Redis,
  ) {}

  async check(): Promise<HealthResponseDto> {
    const [database, redis] = await Promise.all([this.checkDatabase(), this.checkRedis()]);

    return {
      status: database === "ok" && redis === "ok" ? "ok" : "degraded",
      checks: { database, redis },
      timestamp: new Date().toISOString(),
    };
  }

  private async checkDatabase(): Promise<"ok" | "error"> {
    try {
      await this.dbConnection.db.execute(sql`SELECT 1`);
      return "ok";
    } catch {
      return "error";
    }
  }

  private async checkRedis(): Promise<"ok" | "error"> {
    try {
      if (this.redisClient.status === "wait") {
        await this.redisClient.connect();
      }
      const pong = await this.redisClient.ping();
      return pong === "PONG" ? "ok" : "error";
    } catch {
      return "error";
    }
  }
}
