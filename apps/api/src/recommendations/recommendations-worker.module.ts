import { Module } from "@nestjs/common";
import { AnalyticsModule } from "../common/analytics/analytics.module";
import { GeminiRecommendationsService } from "./gemini-recommendations.service";
import { RecommendationRefreshProcessor } from "./recommendation-refresh.processor";
import { RecommendationsCoreModule } from "./recommendations-core.module";

@Module({
  imports: [AnalyticsModule, RecommendationsCoreModule.register({ withQueue: true })],
  providers: [GeminiRecommendationsService, RecommendationRefreshProcessor],
})
export class RecommendationsWorkerModule {}
