import { Module } from "@nestjs/common";
import { CatalogCoreModule } from "../catalog/catalog-core.module";
import { AnalyticsModule } from "../common/analytics/analytics.module";
import { RecommendationsCoreModule } from "../recommendations/recommendations-core.module";
import { ImportsCoreModule } from "./imports-core.module";
import { LetterboxdImportProcessor } from "./letterboxd-import.processor";

@Module({
  imports: [
    AnalyticsModule,
    ImportsCoreModule.register({ withQueue: true }),
    CatalogCoreModule.register({ withQueue: true }),
    RecommendationsCoreModule.register({ withQueue: true }),
  ],
  providers: [LetterboxdImportProcessor],
})
export class ImportsWorkerModule {}
