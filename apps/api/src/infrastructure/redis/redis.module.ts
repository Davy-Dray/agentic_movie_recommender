import { Global, Inject, Module, type OnModuleDestroy } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import Redis from "ioredis";

export const REDIS_CACHE_CLIENT = Symbol("REDIS_CACHE_CLIENT");
export const REDIS_BULLMQ_CLIENT = Symbol("REDIS_BULLMQ_CLIENT");

@Global()
@Module({
  providers: [
    {
      provide: REDIS_CACHE_CLIENT,
      inject: [ConfigService],
      useFactory: (config: ConfigService): Redis => {
        const redisUrl = config.get<string>("REDIS_URL") ?? "redis://127.0.0.1:6379";
        // Fail fast client for API response cache and rate limiting.
        return new Redis(redisUrl, {
          maxRetriesPerRequest: 2,
          connectTimeout: 5000,
          commandTimeout: 3000,
          lazyConnect: true,
        });
      },
    },
    {
      provide: REDIS_BULLMQ_CLIENT,
      inject: [ConfigService],
      useFactory: (config: ConfigService): Redis => {
        const redisUrl = config.get<string>("REDIS_URL") ?? "redis://127.0.0.1:6379";
        // Durable client for BullMQ queues and workers per Spec 0001.
        return new Redis(redisUrl, {
          maxRetriesPerRequest: null,
          enableReadyCheck: false,
          lazyConnect: true,
        });
      },
    },
  ],
  exports: [REDIS_CACHE_CLIENT, REDIS_BULLMQ_CLIENT],
})
export class RedisModule implements OnModuleDestroy {
  constructor(
    @Inject(REDIS_CACHE_CLIENT) private readonly cacheClient: Redis,
    @Inject(REDIS_BULLMQ_CLIENT) private readonly bullmqClient: Redis,
  ) {}

  async onModuleDestroy(): Promise<void> {
    await Promise.allSettled([this.cacheClient.quit(), this.bullmqClient.quit()]);
  }
}
