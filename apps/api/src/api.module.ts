import { BullModule } from "@nestjs/bullmq";
import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import type Redis from "ioredis";
import { LoggerModule } from "nestjs-pino";
import { AccountModule } from "./account/account.module";
import { AuthModule } from "./auth/auth.module";
import { CatalogHttpModule } from "./catalog/catalog-http.module";
import { HealthModule } from "./health/health.module";
import { ImportsHttpModule } from "./imports/imports-http.module";
import { DatabaseModule } from "./infrastructure/database/database.module";
import { REDIS_BULLMQ_CLIENT, RedisModule } from "./infrastructure/redis/redis.module";
import { LibraryModule } from "./library/library.module";
import { RecommendationsHttpModule } from "./recommendations/recommendations-http.module";
import { SharesModule } from "./shares/shares.module";
import { VibesModule } from "./vibes/vibes.module";

/**
 * HTTP API module: mounts controllers and BullMQ queue producers only.
 * Never registers `@Processor` consumers (those live in `WorkerModule`).
 */
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: [".env.local", ".env", "apps/api/.env"],
    }),
    LoggerModule.forRoot({
      forRoutes: ["{*splat}"],
      pinoHttp: {
        level: process.env.NODE_ENV === "production" ? "info" : "debug",
        redact: ["req.headers.authorization", "req.headers.cookie"],
      },
    }),
    DatabaseModule,
    RedisModule,
    BullModule.forRootAsync({
      inject: [REDIS_BULLMQ_CLIENT],
      useFactory: (connection: Redis) => ({
        connection,
        defaultJobOptions: {
          removeOnComplete: { count: 1000, age: 86400 },
          removeOnFail: { count: 5000, age: 604800 },
        },
      }),
    }),
    AuthModule,
    HealthModule,
    AccountModule,
    CatalogHttpModule,
    RecommendationsHttpModule,
    ImportsHttpModule,
    LibraryModule,
    VibesModule,
    SharesModule,
  ],
})
export class ApiModule {}
