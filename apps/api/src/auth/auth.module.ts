import { ThrottlerStorageRedisService } from "@nest-lab/throttler-storage-redis";
import { Global, Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { ThrottlerModule } from "@nestjs/throttler";
import type Redis from "ioredis";
import { AuditLoggerService } from "../common/audit/audit-logger.service";
import { REDIS_CACHE_CLIENT } from "../infrastructure/redis/redis.module";
import { ActiveUserGuard } from "./active-user.guard";
import { SupabaseJwtGuard } from "./supabase-jwt.guard";
import { UserThrottlerGuard } from "./user-throttler.guard";

@Global()
@Module({
  imports: [
    ThrottlerModule.forRootAsync({
      inject: [REDIS_CACHE_CLIENT],
      useFactory: (redisClient: Redis) => ({
        throttlers: [
          {
            name: "default",
            ttl: 60_000,
            limit: 120,
          },
        ],
        storage: new ThrottlerStorageRedisService(redisClient),
      }),
    }),
  ],
  providers: [
    AuditLoggerService,
    // Order matters: JWT verification -> per-user rate limiting -> active user & soft-delete check.
    {
      provide: APP_GUARD,
      useClass: SupabaseJwtGuard,
    },
    {
      provide: APP_GUARD,
      useClass: UserThrottlerGuard,
    },
    {
      provide: APP_GUARD,
      useClass: ActiveUserGuard,
    },
  ],
  exports: [AuditLoggerService],
})
export class AuthModule {}
