import * as Sentry from "@sentry/nextjs";
import { scrubWebSentryErrorEvent, scrubWebSentrySpan } from "./lib/sentry-scrub";

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN?.trim();

if (dsn) {
  Sentry.init({
    dsn,
    environment: process.env.NEXT_PUBLIC_VERCEL_ENV ?? process.env.NODE_ENV,
    release: process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA,
    tracesSampleRate: 0.1,
    replaysSessionSampleRate: 0,
    replaysOnErrorSampleRate: 0,
    beforeSend: scrubWebSentryErrorEvent,
    beforeSendSpan: scrubWebSentrySpan,
  });
}

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
