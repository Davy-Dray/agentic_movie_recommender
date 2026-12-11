import "reflect-metadata";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { AccountController } from "./account/account.controller";
import { AccountService } from "./account/account.service";
import { configureApp } from "./app.config";
import { ErrorResponseDto } from "./common/dto/error-response.dto";
import { HealthController } from "./health/health.controller";
import { HealthService } from "./health/health.service";

/**
 * Metadata only module for OpenAPI generation.
 * Boots with mocked providers and no live DB, Redis, or runtime env checks
 * so `pnpm openapi:generate` runs cleanly in CI.
 */
@Module({
  controllers: [HealthController, AccountController],
  providers: [
    {
      provide: HealthService,
      useValue: {},
    },
    {
      provide: AccountService,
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
    extraModels: [ErrorResponseDto],
  });

  const outputPath = resolve(__dirname, "..", "openapi.json");
  writeFileSync(outputPath, `${JSON.stringify(document, null, 2)}\n`, "utf-8");

  await app.close();
}

void generateOpenApi();
