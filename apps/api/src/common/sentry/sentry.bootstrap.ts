import type { Breadcrumb, ErrorEvent } from "@sentry/nestjs";
import * as Sentry from "@sentry/nestjs";
import { type Job, UnrecoverableError } from "bullmq";
import type { Request } from "express";

const SENSITIVE_HEADER_KEYS = new Set(["authorization", "cookie", "set-cookie", "x-api-key"]);
const SENSITIVE_DATA_KEYS = /email|password|token|secret|cookie|authorization|prompt|csv|file/i;
const EMAIL_PATTERN = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;

let sentryActive = false;

function stripQueryString(rawUrl: string | undefined): string | undefined {
  if (!rawUrl) {
    return rawUrl;
  }
  const idx = rawUrl.indexOf("?");
  return idx >= 0 ? rawUrl.slice(0, idx) : rawUrl;
}

function scrubText(value: string): string {
  return value.replace(EMAIL_PATTERN, "[FilteredEmail]");
}

function scrubHeaders(
  headers: Record<string, string> | undefined,
): Record<string, string> | undefined {
  if (!headers) {
    return headers;
  }
  const cleaned: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    cleaned[key] = SENSITIVE_HEADER_KEYS.has(key.toLowerCase()) ? "[Filtered]" : value;
  }
  return cleaned;
}

function scrubRecord(
  record: Record<string, unknown> | undefined,
): Record<string, unknown> | undefined {
  if (!record) {
    return record;
  }
  const cleaned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    if (SENSITIVE_DATA_KEYS.test(key)) {
      cleaned[key] = "[Filtered]";
    } else if (typeof value === "string") {
      cleaned[key] = scrubText(value);
    } else {
      cleaned[key] = value;
    }
  }
  return cleaned;
}

function scrubBreadcrumbs(breadcrumbs: Breadcrumb[] | undefined): Breadcrumb[] | undefined {
  if (!breadcrumbs) {
    return breadcrumbs;
  }
  return breadcrumbs.map((crumb) => {
    const nextData = crumb.data ? scrubRecord({ ...crumb.data }) : undefined;
    if (nextData && typeof nextData.url === "string") {
      nextData.url = stripQueryString(nextData.url);
    }
    return {
      ...crumb,
      ...(crumb.message ? { message: scrubText(crumb.message) } : {}),
      ...(nextData ? { data: nextData } : {}),
    };
  });
}

export function scrubApiSentryErrorEvent(event: ErrorEvent): ErrorEvent {
  if (event.user) {
    const { id } = event.user;
    event.user = id ? { id } : undefined;
  }

  if (event.request) {
    event.request.url = stripQueryString(event.request.url);
    event.request.query_string = undefined;
    event.request.cookies = undefined;
    event.request.headers = scrubHeaders(event.request.headers);
    if (event.request.data && typeof event.request.data === "object") {
      event.request.data = scrubRecord(event.request.data as Record<string, unknown>);
    } else if (typeof event.request.data === "string") {
      event.request.data = "[Filtered]";
    }
  }

  if (event.extra) {
    event.extra = scrubRecord(event.extra);
  }

  if (event.breadcrumbs) {
    event.breadcrumbs = scrubBreadcrumbs(event.breadcrumbs);
  }

  if (event.exception?.values) {
    for (const ex of event.exception.values) {
      if (ex.value) {
        ex.value = scrubText(ex.value);
      }
    }
  }
  return event;
}

export function scrubApiSentrySpan<
  T extends { name?: string; attributes?: Record<string, unknown> },
>(span: T): T {
  if (typeof span.name === "string" && span.name.includes("?")) {
    span.name = stripQueryString(span.name);
  }
  if (span.attributes) {
    for (const [key, value] of Object.entries(span.attributes)) {
      if (SENSITIVE_DATA_KEYS.test(key) || key.toLowerCase().includes("query")) {
        delete span.attributes[key];
      } else if (typeof value === "string" && value.includes("?")) {
        span.attributes[key] = stripQueryString(value);
      }
    }
  }
  return span;
}

export function initBackendSentry(service: "api" | "worker"): void {
  const dsn = process.env.SENTRY_DSN?.trim();
  if (!dsn) {
    sentryActive = false;
    return;
  }

  Sentry.init({
    dsn,
    environment: process.env.RAILWAY_ENVIRONMENT ?? process.env.NODE_ENV,
    release: process.env.RAILWAY_GIT_COMMIT_SHA,
    tracesSampleRate: 0.1,
    initialScope: {
      tags: { service },
    },
    beforeSend: scrubApiSentryErrorEvent,
    beforeSendSpan: scrubApiSentrySpan,
  });

  sentryActive = true;
}

export function captureApiServerError(exception: unknown, request: Request): void {
  if (!sentryActive) {
    return;
  }
  Sentry.withScope((scope) => {
    scope.setTag("http.method", request.method);
    scope.setTag("http.path", stripQueryString(request.url) ?? request.path);
    const maybeUser = (request as { user?: { id?: string } }).user;
    if (maybeUser?.id) {
      scope.setUser({ id: maybeUser.id });
    }
    Sentry.captureException(exception);
  });
}

export interface ReportWorkerFailureOptions {
  ignoredMessages?: readonly string[];
  ignoredErrorNames?: readonly string[];
}

export function reportTerminalWorkerFailure(
  job: Job | undefined,
  error: Error,
  options?: ReportWorkerFailureOptions,
): void {
  if (!sentryActive) {
    return;
  }

  const maxAttempts = job?.opts.attempts ?? 1;
  const attemptsMade = job?.attemptsMade ?? maxAttempts;
  const isUnrecoverable = error instanceof UnrecoverableError;
  const retriesExhausted = attemptsMade >= maxAttempts;

  if (!isUnrecoverable && !retriesExhausted) {
    return;
  }

  if (options?.ignoredErrorNames?.includes(error.name)) {
    return;
  }

  if (options?.ignoredMessages?.some((msg) => error.message.includes(msg))) {
    return;
  }

  Sentry.withScope((scope) => {
    if (job?.name) {
      scope.setTag("bullmq.job_name", job.name);
    }
    if (job?.id !== undefined) {
      scope.setTag("bullmq.job_id", String(job.id));
    }
    if (job?.queueName) {
      scope.setTag("bullmq.queue", job.queueName);
    }

    const maybeData = job?.data as { userId?: unknown } | undefined;
    if (typeof maybeData?.userId === "string" && maybeData.userId.length > 0) {
      scope.setTag("userId", maybeData.userId);
      scope.setUser({ id: maybeData.userId });
    }

    Sentry.captureException(error);
  });
}
