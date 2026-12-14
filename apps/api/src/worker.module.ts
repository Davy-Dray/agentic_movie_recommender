import { BullModule } from "@nestjs/bullmq";
import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import type Redis from "ioredis";
import { LoggerModule } from "nestjs-pino";
import { AccountPurgeModule } from "./account/account-purge.module";
import { CatalogSyncModule } from "./catalog/catalog-sync.module";
import { ImportsWorkerModule } from "./imports/imports-worker.module";
import { DatabaseModule } from "./infrastructure/database/database.module";
import { REDIS_BULLMQ_CLIENT, RedisModule } from "./infrastructure/redis/redis.module";
import { RecommendationsWorkerModule } from "./recommendations/recommendations-worker.module";

/**
 * Background worker module: registers BullMQ `@Processor` consumers only.
 * Boots via `src/worker.ts` as a separate Railway process.
 */
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: [".env.local", ".env", "apps/api/.env"],
    }),
    LoggerModule.forRoot({
      pinoHttp: {
        level: process.env.NODE_ENV === "production" ? "info" : "debug",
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
    AccountPurgeModule,
    CatalogSyncModule,
    RecommendationsWorkerModule,
    ImportsWorkerModule,
  ],
})
export class WorkerModule {}
