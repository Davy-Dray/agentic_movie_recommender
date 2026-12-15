export const DAILY_VIBE_SEARCH_LIMIT = 10;
export const VIBE_CANDIDATE_COUNT = 16;
export const VIBE_MAX_VISIBLE_RESULTS = 12;
export const VIBE_MIN_PROMPT_LENGTH = 3;
export const VIBE_MAX_PROMPT_LENGTH = 300;
export const VIBE_MAX_REASON_LENGTH = 180;
export const VIBE_GEMINI_TIMEOUT_MS = 12_000;
export const VIBE_CACHE_KEY_PREFIX = "vibe:cache:v1:";
export const VIBE_CACHE_TTL_SECONDS = 86_400;
export const VIBE_INFLIGHT_KEY_PREFIX = "vibe:inflight:";
export const VIBE_INFLIGHT_TTL_SECONDS = 45;
export const VIBE_CACHE_MODEL_PREFIX = "cache:";
export const VIBE_DEFAULT_HISTORY_LIMIT = 10;
export const VIBE_MAX_HISTORY_LIMIT = 20;
export const VIBE_RESOLUTION_BATCH_SIZE = 5;

export const RELEASE_VIBE_LOCK_LUA = `
if redis.call("get", KEYS[1]) == ARGV[1] then
  return redis.call("del", KEYS[1])
else
  return 0
end
`;
