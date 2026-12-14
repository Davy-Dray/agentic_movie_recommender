import { Module } from "@nestjs/common";
import { GeminiRecommendationsService } from "./gemini-recommendations.service";
import { RecommendationRefreshProcessor } from "./recommendation-refresh.processor";
import { RecommendationsCoreModule } from "./recommendations-core.module";

@Module({
  imports: [RecommendationsCoreModule.register({ withQueue: true })],
  providers: [GeminiRecommendationsService, RecommendationRefreshProcessor],
})
export class RecommendationsWorkerModule {}
