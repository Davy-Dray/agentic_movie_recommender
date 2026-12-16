import "reflect-metadata";
import { initBackendSentry } from "./common/sentry/sentry.bootstrap";

initBackendSentry("worker");

import { NestFactory } from "@nestjs/core";
import { Logger } from "nestjs-pino";
import { WorkerModule } from "./worker.module";

async function bootstrap(): Promise<void> {
  const app = await NestFactory.createApplicationContext(WorkerModule, {
    bufferLogs: true,
  });

  const logger = app.get(Logger);
  app.useLogger(logger);
  app.enableShutdownHooks();

  logger.log("Worker process started and listening for BullMQ jobs");
}

void bootstrap();
