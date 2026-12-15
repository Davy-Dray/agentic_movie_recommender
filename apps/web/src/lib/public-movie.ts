import type { components } from "@movie-app/api-client";
import { cache } from "react";
import { getApiBaseUrl } from "@/lib/api";

export type MovieDetail = components["schemas"]["MovieDetailDto"];

export type FetchMovieResult =
  | { kind: "ok"; movie: MovieDetail }
  | { kind: "not_found" }
  | { kind: "error"; message: string };

const SSR_TIMEOUT_MS = 8_000;

export const fetchMovieBySlug = cache(async (slug: string): Promise<FetchMovieResult> => {
  const baseUrl = getApiBaseUrl().replace(/\/$/, "");
  const url = `${baseUrl}/v1/movies/${encodeURIComponent(slug)}?region=US`;

  try {
    const res = await fetch(url, {
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(SSR_TIMEOUT_MS),
    });

    if (res.status === 404) {
      return { kind: "not_found" };
    }
    if (!res.ok) {
      return {
        kind: "error",
        message: "The movie catalog is temporarily unavailable. Please try again shortly.",
      };
    }

    const movie = (await res.json()) as MovieDetail;
    return { kind: "ok", movie };
  } catch {
    return {
      kind: "error",
      message: "Could not reach the movie catalog right now. Please try again in a moment.",
    };
  }
});
