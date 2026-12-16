"use client";

import posthog from "posthog-js";

const DEFAULT_POSTHOG_HOST = "https://eu.i.posthog.com";
const OAUTH_INTENT_STORAGE_KEY = "reel_oauth_intent_v1";

export type AnalyticsSurface = "feed" | "detail" | "vibe" | "watchlist";

export type AnalyticsEventMap = {
  auth_signed_up: { method: "email" | "google" };
  auth_signed_in: { method: "email" | "google" };
  onboarding_completed: { source: "swipe"; swipeCount: number };
  movie_library_updated: {
    action: "watchlist" | "watched" | "dismissed" | "removed";
    surface: AnalyticsSurface;
  };
  vibe_search_submitted: {
    usedStarterChip: boolean;
    excludeSeen: boolean;
    resultCount: number;
  };
  share_link_created: { type: "watchlist" | "vibe" };
  curated_vibe_cta_clicked: { slug: string };
};

export type AnalyticsEventName = keyof AnalyticsEventMap;

let initialized = false;
let enabled = false;

function getPostHogKey(): string | null {
  const key = process.env.NEXT_PUBLIC_POSTHOG_KEY?.trim();
  return key ? key : null;
}

function getPostHogHost(): string {
  return process.env.NEXT_PUBLIC_POSTHOG_HOST?.trim() || DEFAULT_POSTHOG_HOST;
}

export function enableWebAnalytics(): void {
  const apiKey = getPostHogKey();
  if (!apiKey) {
    enabled = false;
    return;
  }

  try {
    if (!initialized) {
      posthog.init(apiKey, {
        api_host: getPostHogHost(),
        autocapture: false,
        capture_pageview: false,
        capture_pageleave: false,
        disable_session_recording: true,
        person_profiles: "identified_only",
        persistence: "localStorage+cookie",
      });
      initialized = true;
    }

    if (posthog.has_opted_out_capturing()) {
      posthog.opt_in_capturing();
    }
    enabled = true;
  } catch {
    enabled = false;
  }
}

export function disableWebAnalytics(): void {
  enabled = false;
  if (!initialized) {
    return;
  }
  try {
    posthog.opt_out_capturing();
    posthog.reset();
  } catch {
    // Ignore storage/client errors during opt out
  }
}

export function identifyAnalyticsUser(userId: string): void {
  if (!enabled || !initialized) {
    return;
  }
  try {
    posthog.identify(userId);
  } catch {
    // Ignore client errors
  }
}

export function resetAnalyticsUser(): void {
  if (!initialized) {
    return;
  }
  try {
    posthog.reset();
  } catch {
    // Ignore client errors
  }
}

export function capturePageView(pathname: string): void {
  if (!enabled || !initialized) {
    return;
  }
  try {
    const safePath = pathname.split("?")[0] || "/";
    posthog.capture("$pageview", {
      $current_url: `${window.location.origin}${safePath}`,
      pathname: safePath,
    });
  } catch {
    // Ignore client errors
  }
}

export function captureEvent<K extends AnalyticsEventName>(
  event: K,
  properties: AnalyticsEventMap[K],
): void {
  if (!enabled || !initialized) {
    return;
  }
  try {
    posthog.capture(event, properties);
  } catch {
    // Ignore client errors
  }
}

export function setOAuthAnalyticsIntent(intent: "sign_up" | "sign_in"): void {
  try {
    window.sessionStorage.setItem(OAUTH_INTENT_STORAGE_KEY, intent);
  } catch {
    // Storage blocked
  }
}

export function consumeOAuthAnalyticsIntent(): "sign_up" | "sign_in" | null {
  try {
    const value = window.sessionStorage.getItem(OAUTH_INTENT_STORAGE_KEY);
    window.sessionStorage.removeItem(OAUTH_INTENT_STORAGE_KEY);
    if (value === "sign_up" || value === "sign_in") {
      return value;
    }
    return null;
  } catch {
    return null;
  }
}
