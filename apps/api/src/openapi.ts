import "reflect-metadata";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { AccountController } from "./account/account.controller";
import { AccountService } from "./account/account.service";
import { configureApp } from "./app.config";
import { CatalogService } from "./catalog/catalog.service";
import { GenresController } from "./catalog/genres.controller";
import { MoviesController } from "./catalog/movies.controller";
import { ErrorResponseDto } from "./common/dto/error-response.dto";
import { HealthController } from "./health/health.controller";
import { HealthService } from "./health/health.service";
import { ImportsController } from "./imports/imports.controller";
import { ImportsService } from "./imports/imports.service";
import { LibraryController } from "./library/library.controller";
import { LibraryService } from "./library/library.service";
import { JobsController } from "./recommendations/jobs.controller";
import { JobsService } from "./recommendations/jobs.service";
import { OnboardingController } from "./recommendations/onboarding.controller";
import { OnboardingService } from "./recommendations/onboarding.service";
import { RecommendationsController } from "./recommendations/recommendations.controller";
import {
  BackgroundJobProgressDto,
  BackgroundJobResultSummaryDto,
  LetterboxdImportProgressDto,
  LetterboxdImportResultSummaryDto,
} from "./recommendations/recommendations.dto";
import { RecommendationsService } from "./recommendations/recommendations.service";
import { SharesController } from "./shares/shares.controller";
import { SharesService } from "./shares/shares.service";
import { VibesController } from "./vibes/vibes.controller";
import { VibesService } from "./vibes/vibes.service";

/**
 * Metadata only module for OpenAPI generation.
 * Boots with mocked providers and no live DB, Redis, or runtime env checks
 * so `pnpm openapi:generate` runs cleanly in CI.
 */
@Module({
  controllers: [
    HealthController,
    AccountController,
    GenresController,
    MoviesController,
    OnboardingController,
    RecommendationsController,
    JobsController,
    ImportsController,
    LibraryController,
    VibesController,
    SharesController,
  ],
  providers: [
    {
      provide: HealthService,
      useValue: {},
    },
    {
      provide: AccountService,
      useValue: {},
    },
    {
      provide: CatalogService,
      useValue: {},
    },
    {
      provide: OnboardingService,
      useValue: {},
    },
    {
      provide: RecommendationsService,
      useValue: {},
    },
    {
      provide: JobsService,
      useValue: {},
    },
    {
      provide: ImportsService,
      useValue: {},
    },
    {
      provide: LibraryService,
      useValue: {},
    },
    {
      provide: VibesService,
      useValue: {},
    },
    {
      provide: SharesService,
      useValue: {},
    },
  ],
})
class OpenApiModule {}

async function generateOpenApi(): Promise<void> {
  const app = await NestFactory.create(OpenApiModule, { logger: false });
  configureApp(app);

  const config = new DocumentBuilder()
    .setTitle("Movie Recommendation App API")
    .setVersion("1.0.0")
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, config, {
    extraModels: [
      ErrorResponseDto,
      BackgroundJobProgressDto,
      LetterboxdImportProgressDto,
      BackgroundJobResultSummaryDto,
      LetterboxdImportResultSummaryDto,
    ],
  });

  const outputPath = resolve(__dirname, "..", "openapi.json");
  writeFileSync(outputPath, `${JSON.stringify(document, null, 2)}\n`, "utf-8");

  await app.close();
}

void generateOpenApi();
