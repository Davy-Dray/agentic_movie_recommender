export const RECOMMENDATION_REFRESH_QUEUE = "recommendation-refresh";
export const RECOMMENDATION_REFRESH_JOB = "recommendation-refresh";

export const MIN_ONBOARDING_NON_SKIP_SWIPES = 5;
export const DAILY_REFRESH_LIMIT = 5;
export const STALE_JOB_TIMEOUT_MINUTES = 5;
export const RECENT_FAILED_JOB_HOURS = 24;

export const GEMINI_CANDIDATE_COUNT = 25;
export const MIN_RESOLVED_RECOMMENDATIONS = 5;
export const MAX_SAVED_RECOMMENDATIONS = 20;
export const MAX_TASTE_SIGNALS_IN_PROMPT = 60;
export const MAX_REASON_LENGTH = 240;

export const DEFAULT_GEMINI_MODEL = "gemini-3.8-flash";
export const DEFAULT_GEMINI_FALLBACK_MODEL = "gemini-3.5-flash-lite";
export const GEMINI_TIMEOUT_MS = 30_000;
export const RECOMMENDATION_LOCK_DURATION_MS = 120_000;
export const RECOMMENDATION_ENQUEUE_TIMEOUT_MS = 2_000;

export const SAFE_JOB_ERRORS = {
  STALE_TIMEOUT: "Previous recommendation refresh timed out. Please try again.",
  QUEUE_UNAVAILABLE: "Could not queue your recommendation refresh. Please try again.",
  GEMINI_FAILED: "We could not generate recommendations right now. Please try again in a moment.",
  TOO_FEW_MATCHES:
    "We could not match enough verified movies for your taste right now. Please try refreshing again.",
  CATALOG_UNAVAILABLE: "Our movie catalog is temporarily unavailable. Please try again shortly.",
  USER_INACTIVE: "Account is no longer active.",
} as const;
