import { BullModule } from "@nestjs/bullmq";
import { type DynamicModule, Module } from "@nestjs/common";
import { CATALOG_SYNC_QUEUE } from "./catalog.constants";
import { CatalogRepository } from "./catalog.repository";
import { CatalogService } from "./catalog.service";
import { TmdbClientService } from "./tmdb/tmdb-client.service";
import { TmdbRateLimiterService } from "./tmdb/tmdb-rate-limiter.service";

/**
 * Core catalog services without HTTP controllers or BullMQ `@Processor` consumers.
 * Pass `withQueue: false` in CLI seeders that do not boot BullMQ.
 */
@Module({})
// biome-ignore lint/complexity/noStaticOnlyClass: NestJS DynamicModule requires a static factory method on the module class
export class CatalogCoreModule {
  static register(options: { withQueue?: boolean } = {}): DynamicModule {
    const withQueue = options.withQueue ?? true;
    const queueImports = withQueue ? [BullModule.registerQueue({ name: CATALOG_SYNC_QUEUE })] : [];
    return {
      module: CatalogCoreModule,
      imports: queueImports,
      providers: [TmdbRateLimiterService, TmdbClientService, CatalogRepository, CatalogService],
      exports: [
        ...queueImports,
        TmdbRateLimiterService,
        TmdbClientService,
        CatalogRepository,
        CatalogService,
      ],
    };
  }
}
