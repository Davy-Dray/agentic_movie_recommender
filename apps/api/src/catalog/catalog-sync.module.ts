import { Module } from "@nestjs/common";
import { CatalogCoreModule } from "./catalog-core.module";
import { CatalogSyncProcessor } from "./catalog-sync.processor";

/**
 * Worker catalog module for `WorkerModule`: consumes `catalog-sync` BullMQ jobs
 * without mounting any HTTP controllers.
 */
@Module({
  imports: [CatalogCoreModule.register({ withQueue: true })],
  providers: [CatalogSyncProcessor],
})
export class CatalogSyncModule {}
