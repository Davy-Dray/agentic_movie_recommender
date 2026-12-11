import { Module } from "@nestjs/common";
import { CatalogCoreModule } from "./catalog-core.module";
import { GenresController } from "./genres.controller";
import { MoviesController } from "./movies.controller";

/**
 * HTTP catalog module for `ApiModule`: exposes catalog REST routes and
 * enqueues background refresh jobs without running BullMQ `@Processor` workers.
 */
@Module({
  imports: [CatalogCoreModule.register({ withQueue: true })],
  controllers: [GenresController, MoviesController],
  exports: [CatalogCoreModule],
})
export class CatalogHttpModule {}
