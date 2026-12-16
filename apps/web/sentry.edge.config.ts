import * as Sentry from "@sentry/nextjs";
import { scrubWebSentryErrorEvent, scrubWebSentrySpan } from "./src/lib/sentry-scrub";

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN?.trim();

if (dsn) {
  Sentry.init({
    dsn,
    environment: process.env.VERCEL_ENV ?? process.env.NODE_ENV,
    release: process.env.VERCEL_GIT_COMMIT_SHA,
    tracesSampleRate: 0.1,
    beforeSend: scrubWebSentryErrorEvent,
    beforeSendSpan: scrubWebSentrySpan,
  });
}
