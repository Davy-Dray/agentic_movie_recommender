import { type DbConnection, eq, schema } from "@movie-app/db";
import { Inject, Injectable, Logger, type OnApplicationShutdown } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PostHog } from "posthog-node";
import { DB_CONNECTION } from "../../infrastructure/database/database.module";

const DEFAULT_POSTHOG_HOST = "https://eu.i.posthog.com";
const SHUTDOWN_TIMEOUT_MS = 3_000;

export type WorkerAnalyticsEventMap = {
  letterboxd_import_completed: {
    matchedCount: number;
    unmatchedCount: number;
    skippedCount: number;
  };
  onboarding_completed: {
    source: "letterboxd";
  };
  recommendation_refresh_completed: {
    trigger: "onboarding" | "import" | "manual";
    recommendationCount: number;
  };
};

export type WorkerAnalyticsEventName = keyof WorkerAnalyticsEventMap;

@Injectable()
export class AnalyticsService implements OnApplicationShutdown {
  private readonly logger = new Logger(AnalyticsService.name);
  private readonly client: PostHog | null;

  constructor(
    @Inject(DB_CONNECTION) private readonly dbConn: DbConnection,
    configService: ConfigService,
  ) {
    const apiKey = configService.get<string>("POSTHOG_API_KEY")?.trim();
    const host = configService.get<string>("POSTHOG_HOST")?.trim() || DEFAULT_POSTHOG_HOST;

    if (!apiKey) {
      this.client = null;
      return;
    }

    const client = new PostHog(apiKey, {
      host,
      flushAt: 10,
      flushInterval: 5_000,
    });

    client.on("error", (err) => {
      this.logger.warn(
        `PostHog worker transport error (non fatal): ${err instanceof Error ? err.message : String(err)}`,
      );
    });

    this.client = client;
  }

  async captureForConsentedUser<K extends WorkerAnalyticsEventName>(
    userId: string,
    event: K,
    properties: WorkerAnalyticsEventMap[K],
  ): Promise<void> {
    if (!this.client) {
      return;
    }

    try {
      const [row] = await this.dbConn.db
        .select({ analyticsConsent: schema.users.analyticsConsent })
        .from(schema.users)
        .where(eq(schema.users.id, userId))
        .limit(1);

      if (!row?.analyticsConsent) {
        return;
      }

      this.client.capture({
        distinctId: userId,
        event,
        properties,
      });
    } catch (error) {
      this.logger.warn(
        `Skipped worker analytics event "${event}" for user ${userId}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  async onApplicationShutdown(): Promise<void> {
    if (!this.client) {
      return;
    }

    try {
      await Promise.race([
        this.client.shutdown(),
        new Promise<void>((resolve) => setTimeout(resolve, SHUTDOWN_TIMEOUT_MS)),
      ]);
    } catch (error) {
      this.logger.warn(
        `PostHog shutdown warning: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}
