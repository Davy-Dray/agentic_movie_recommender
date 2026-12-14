export const LETTERBOXD_IMPORT_QUEUE = "letterboxd-import";
export const LETTERBOXD_IMPORT_JOB = "letterboxd-import";

export const MAX_CSV_FILE_BYTES = 2 * 1024 * 1024; // 2 MiB
export const MAX_RATED_ROWS_PER_IMPORT = 500;
export const DAILY_IMPORT_LIMIT = 5;
export const STALE_IMPORT_TIMEOUT_MINUTES = 10;
export const MIN_MATCHED_FOR_AUTO_ONBOARDING = 5;

export const IMPORT_LOCK_DURATION_MS = 300_000;
export const IMPORT_ENQUEUE_TIMEOUT_MS = 2_000;
export const IMPORT_RESOLVE_BATCH_SIZE = 5;

export const SAFE_IMPORT_ERRORS = {
  STALE_TIMEOUT: "Previous Letterboxd import timed out. Please try uploading again.",
  QUEUE_UNAVAILABLE: "Could not queue your Letterboxd import. Please try again.",
  INVALID_CSV_SYNTAX:
    "Could not parse this CSV file. Export ratings.csv or diary.csv from Letterboxd and try again.",
  MISSING_HEADERS:
    "Missing required Letterboxd columns (Name and Rating). Please upload ratings.csv or diary.csv.",
  NO_RATED_ROWS:
    "No rated movies were found in this CSV file. Please upload ratings.csv or a diary.csv with star ratings.",
  TOO_MANY_ROWS:
    "This CSV has more than 500 unique rated films. Please trim it to 500 or fewer rows and try again.",
  CATALOG_UNAVAILABLE:
    "Our movie catalog is temporarily unavailable. Please try importing again shortly.",
  USER_INACTIVE: "Account is no longer active.",
} as const;
