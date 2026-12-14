import { Module } from "@nestjs/common";
import { JobsController } from "./jobs.controller";
import { OnboardingController } from "./onboarding.controller";
import { RecommendationsController } from "./recommendations.controller";
import { RecommendationsCoreModule } from "./recommendations-core.module";

@Module({
  imports: [RecommendationsCoreModule.register({ withQueue: true })],
  controllers: [OnboardingController, RecommendationsController, JobsController],
  exports: [RecommendationsCoreModule],
})
export class RecommendationsHttpModule {}
