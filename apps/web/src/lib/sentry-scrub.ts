import type { Breadcrumb, ErrorEvent } from "@sentry/nextjs";

const SENSITIVE_HEADER_KEYS = new Set(["authorization", "cookie", "set-cookie", "x-api-key"]);
const SENSITIVE_DATA_KEYS = /email|password|token|secret|cookie|authorization|prompt|csv|file/i;
const EMAIL_PATTERN = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;

function stripQueryString(rawUrl: string | undefined): string | undefined {
  if (!rawUrl) {
    return rawUrl;
  }
  const idx = rawUrl.indexOf("?");
  return idx >= 0 ? rawUrl.slice(0, idx) : rawUrl;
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
      cleaned[key] = value.replace(EMAIL_PATTERN, "[FilteredEmail]");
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
    const nextData = crumb.data ? { ...crumb.data } : undefined;
    if (nextData) {
      if (typeof nextData.url === "string") {
        nextData.url = stripQueryString(nextData.url);
      }
      if (typeof nextData.from === "string") {
        nextData.from = stripQueryString(nextData.from);
      }
      if (typeof nextData.to === "string") {
        nextData.to = stripQueryString(nextData.to);
      }
      for (const key of Object.keys(nextData)) {
        if (SENSITIVE_DATA_KEYS.test(key)) {
          nextData[key] = "[Filtered]";
        }
      }
    }
    return {
      ...crumb,
      ...(nextData ? { data: nextData } : {}),
    };
  });
}

export function scrubWebSentryErrorEvent(event: ErrorEvent): ErrorEvent {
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

  return event;
}

export function scrubWebSentrySpan<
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
