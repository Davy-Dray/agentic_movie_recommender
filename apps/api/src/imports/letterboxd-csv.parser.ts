import { normalizeTitleForMatch } from "../catalog/catalog.constants";
import { MAX_RATED_ROWS_PER_IMPORT, SAFE_IMPORT_ERRORS } from "./imports.constants";

export interface ParsedLetterboxdRow {
  title: string;
  year: number | undefined;
  rating: number;
  watchedOn: string | null;
}

export interface ParsedLetterboxdCsv {
  rows: ParsedLetterboxdRow[];
  skippedCount: number;
}

export class LetterboxdCsvValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LetterboxdCsvValidationError";
  }
}

const STRICT_HALF_STAR_REGEX = /^(?:[0-4](?:\.[05])?|5(?:\.0+)?|0?\.[5])$/;
const ISO_DATE_PARTS_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Validates calendar existence (e.g. rejects 2024-02-30 which would crash Postgres `date` with 22008).
 */
export function parseStrictCalendarDate(raw: string | undefined): string | null {
  if (!raw) {
    return null;
  }
  const trimmed = raw.trim();
  const match = ISO_DATE_PARTS_REGEX.exec(trimmed);
  if (!match) {
    return null;
  }
  const year = Number.parseInt(match[1] ?? "", 10);
  const month = Number.parseInt(match[2] ?? "", 10);
  const day = Number.parseInt(match[3] ?? "", 10);
  if (year < 1888 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const utc = new Date(Date.UTC(year, month - 1, day));
  if (
    utc.getUTCFullYear() !== year ||
    utc.getUTCMonth() !== month - 1 ||
    utc.getUTCDate() !== day
  ) {
    return null;
  }
  return trimmed;
}

export function parseStrictHalfStarRating(raw: string | undefined): number | null {
  if (!raw) {
    return null;
  }
  const trimmed = raw.trim();
  if (!STRICT_HALF_STAR_REGEX.test(trimmed)) {
    return null;
  }
  const value = Number(trimmed);
  if (!Number.isFinite(value) || value < 0.5 || value > 5.0) {
    return null;
  }
  return Math.round(value * 10) / 10;
}

/**
 * Zero-dependency RFC 4180 CSV parser handling UTF-8 BOM, quoted fields with commas,
 * escaped double quotes (`""`), CRLF/LF line endings, and trailing blank lines.
 */
export function parseRfc4180Csv(rawText: string): string[][] {
  const text = rawText.charCodeAt(0) === 0xfeff ? rawText.slice(1) : rawText;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      if (field.length === 0) {
        inQuotes = true;
      } else {
        throw new LetterboxdCsvValidationError(SAFE_IMPORT_ERRORS.INVALID_CSV_SYNTAX);
      }
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\r") {
      row.push(field);
      field = "";
      rows.push(row);
      row = [];
      if (text[i + 1] === "\n") {
        i += 1;
      }
    } else if (ch === "\n") {
      row.push(field);
      field = "";
      rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }

  if (inQuotes) {
    throw new LetterboxdCsvValidationError(SAFE_IMPORT_ERRORS.INVALID_CSV_SYNTAX);
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  // Drop completely blank lines (common trailing newline at EOF)
  return rows.filter((cells) => cells.some((c) => c.trim().length > 0));
}

/**
 * Parses and validates a Letterboxd `ratings.csv` or `diary.csv` export.
 * Deduplicates by `(normalizeTitleForMatch(title), year)` keeping the most recent valid `watchedOn`
 * date (breaking ties by later row index), and enforces `1 <= totalRows <= 500`.
 */
export function parseLetterboxdCsv(csvText: string): ParsedLetterboxdCsv {
  const matrix = parseRfc4180Csv(csvText);
  const headerRow = matrix[0];
  if (!headerRow || headerRow.length === 0) {
    throw new LetterboxdCsvValidationError(SAFE_IMPORT_ERRORS.MISSING_HEADERS);
  }

  const headerIndex = new Map<string, number>();
  for (let i = 0; i < headerRow.length; i++) {
    const key = (headerRow[i] ?? "").trim().toLowerCase();
    if (key && !headerIndex.has(key)) {
      headerIndex.set(key, i);
    }
  }

  const nameIdx = headerIndex.get("name");
  const ratingIdx = headerIndex.get("rating");
  if (nameIdx === undefined || ratingIdx === undefined) {
    throw new LetterboxdCsvValidationError(SAFE_IMPORT_ERRORS.MISSING_HEADERS);
  }

  const yearIdx = headerIndex.get("year");
  const watchedDateIdx = headerIndex.get("watched date");
  const dateIdx = headerIndex.get("date");

  let skippedCount = 0;
  const deduped = new Map<string, { row: ParsedLetterboxdRow; index: number }>();

  for (let r = 1; r < matrix.length; r++) {
    const cells = matrix[r];
    if (!cells) {
      continue;
    }

    const title = (cells[nameIdx] ?? "").trim();
    const rating = parseStrictHalfStarRating(cells[ratingIdx]);

    if (!title || rating === null) {
      skippedCount += 1;
      continue;
    }

    let year: number | undefined;
    if (yearIdx !== undefined) {
      const rawYear = (cells[yearIdx] ?? "").trim();
      if (/^\d{4}$/.test(rawYear)) {
        const parsedYear = Number.parseInt(rawYear, 10);
        if (parsedYear >= 1888 && parsedYear <= 2100) {
          year = parsedYear;
        }
      }
    }

    const rawWatchedDate = watchedDateIdx !== undefined ? (cells[watchedDateIdx] ?? "").trim() : "";
    const rawDate = dateIdx !== undefined ? (cells[dateIdx] ?? "").trim() : "";
    const watchedOn = parseStrictCalendarDate(rawWatchedDate || rawDate);

    const normTitle = normalizeTitleForMatch(title);
    if (!normTitle) {
      skippedCount += 1;
      continue;
    }

    const dedupeKey = `${normTitle}|${year ?? ""}`;
    const candidate: ParsedLetterboxdRow = { title, year, rating, watchedOn };
    const existing = deduped.get(dedupeKey);

    if (!existing) {
      deduped.set(dedupeKey, { row: candidate, index: r });
    } else {
      skippedCount += 1;
      const shouldReplace =
        (candidate.watchedOn && !existing.row.watchedOn) ||
        (candidate.watchedOn &&
          existing.row.watchedOn &&
          candidate.watchedOn > existing.row.watchedOn) ||
        candidate.watchedOn === existing.row.watchedOn;
      if (shouldReplace) {
        deduped.set(dedupeKey, { row: candidate, index: r });
      }
    }
  }

  const rows = [...deduped.values()].map((v) => v.row);
  if (rows.length === 0) {
    throw new LetterboxdCsvValidationError(SAFE_IMPORT_ERRORS.NO_RATED_ROWS);
  }
  if (rows.length > MAX_RATED_ROWS_PER_IMPORT) {
    throw new LetterboxdCsvValidationError(SAFE_IMPORT_ERRORS.TOO_MANY_ROWS);
  }

  return { rows, skippedCount };
}
