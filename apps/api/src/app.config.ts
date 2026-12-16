import { type INestApplication, ValidationPipe } from "@nestjs/common";
import {
  GlobalHttpExceptionFilter,
  type ServerErrorReporter,
} from "./common/filters/http-exception.filter";

export interface ConfigureAppOptions {
  onServerError?: ServerErrorReporter;
}

/**
 * Shared HTTP app configuration used by both `src/main.ts` and `src/openapi.ts`
 * so the generated OpenAPI spec always matches runtime routing and validation.
 */
export function configureApp(app: INestApplication, options?: ConfigureAppOptions): void {
  app.setGlobalPrefix("v1");
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalFilters(new GlobalHttpExceptionFilter(options?.onServerError));
}

/**
 * Parses `WEB_ORIGIN` into an Express CORS origin matcher.
 * Supports comma separated origins and `/regex/` patterns for preview deploys.
 */
export function parseCorsOrigins(rawOrigin?: string): (string | RegExp)[] {
  const input = rawOrigin?.trim() || "http://localhost:3000";
  return input
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      if (entry.startsWith("/") && entry.endsWith("/") && entry.length > 2) {
        return new RegExp(entry.slice(1, -1));
      }
      return entry;
    });
}
