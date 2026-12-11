import { BullModule } from "@nestjs/bullmq";
import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import type Redis from "ioredis";
import { LoggerModule } from "nestjs-pino";
import { HealthModule } from "./health/health.module";
import { DatabaseModule } from "./infrastructure/database/database.module";
import { REDIS_BULLMQ_CLIENT, RedisModule } from "./infrastructure/redis/redis.module";

/**
 * HTTP API module: mounts controllers and BullMQ queue producers only.
 * Never registers `@Processor` consumers (those live in `WorkerModule`).
 */
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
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
    HealthModule,
  ],
})
export class ApiModule {}
