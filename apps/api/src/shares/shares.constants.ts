export const SHARE_TARGET_TYPES = ["watchlist", "vibe_search"] as const;
export type ShareTargetType = (typeof SHARE_TARGET_TYPES)[number];

export const MAX_ACTIVE_SHARE_LINKS = 50;
export const SHARE_SLUG_LENGTH = 10;
export const SHARE_SLUG_ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-";
export const SHARE_SLUG_REGEX = /^[A-Za-z0-9_-]{6,32}$/;
export const MAX_SHARE_TITLE_LENGTH = 120;
export const MAX_SHARED_WATCHLIST_ITEMS = 100;
export const DEFAULT_WATCHLIST_SHARE_TITLE = "Shared Watchlist";
