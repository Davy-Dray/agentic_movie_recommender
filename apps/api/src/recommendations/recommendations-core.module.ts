import { BullModule } from "@nestjs/bullmq";
import { type DynamicModule, Module } from "@nestjs/common";
import { CatalogCoreModule } from "../catalog/catalog-core.module";
import { JobsService } from "./jobs.service";
import { OnboardingService } from "./onboarding.service";
import { RECOMMENDATION_REFRESH_QUEUE } from "./recommendations.constants";
import { RecommendationsRepository } from "./recommendations.repository";
import { RecommendationsService } from "./recommendations.service";

@Module({})
// biome-ignore lint/complexity/noStaticOnlyClass: NestJS DynamicModule requires a static factory method on the module class
export class RecommendationsCoreModule {
  static register(options: { withQueue?: boolean } = {}): DynamicModule {
    const withQueue = options.withQueue ?? true;
    const queueImports = withQueue
      ? [BullModule.registerQueue({ name: RECOMMENDATION_REFRESH_QUEUE })]
      : [];

    return {
      module: RecommendationsCoreModule,
      imports: [CatalogCoreModule.register({ withQueue }), ...queueImports],
      providers: [
        RecommendationsRepository,
        RecommendationsService,
        OnboardingService,
        JobsService,
      ],
      exports: [
        ...queueImports,
        CatalogCoreModule,
        RecommendationsRepository,
        RecommendationsService,
        OnboardingService,
        JobsService,
      ],
    };
  }
}
