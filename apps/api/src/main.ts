import "reflect-metadata";
import { captureApiServerError, initBackendSentry } from "./common/sentry/sentry.bootstrap";

initBackendSentry("api");

import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { Logger } from "nestjs-pino";
import { ApiModule } from "./api.module";
import { configureApp, parseCorsOrigins } from "./app.config";

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(ApiModule, {
    bufferLogs: true,
  });

  app.useLogger(app.get(Logger));
  app.set("trust proxy", 1);
  app.enableCors({
    origin: parseCorsOrigins(process.env.WEB_ORIGIN),
    credentials: true,
  });

  configureApp(app, { onServerError: captureApiServerError });
  app.enableShutdownHooks();

  const port = Number(process.env.PORT ?? 3001);
  await app.listen(port);
}

void bootstrap();
