import type { components } from "@movie-app/api-client";
import { cache } from "react";
import { getApiBaseUrl } from "@/lib/api";

export type CuratedVibeListResponse = components["schemas"]["CuratedVibeListResponseDto"];
export type CuratedVibeSummary = components["schemas"]["CuratedVibeSummaryDto"];
export type CuratedVibeDetail = components["schemas"]["CuratedVibeDetailDto"];

export type FetchCuratedVibesResult =
  | { kind: "ok"; data: CuratedVibeListResponse }
  | { kind: "error"; message: string };

export type FetchCuratedVibeDetailResult =
  | { kind: "ok"; vibe: CuratedVibeDetail }
  | { kind: "not_found" }
  | { kind: "error"; message: string };

const SSR_TIMEOUT_MS = 8_000;
const CURATED_VIBES_REVALIDATE_SECONDS = 3_600;

export const fetchCuratedVibes = cache(async (): Promise<FetchCuratedVibesResult> => {
  const baseUrl = getApiBaseUrl().replace(/\/$/, "");
  const url = `${baseUrl}/v1/vibes/curated`;

  try {
    const res = await fetch(url, {
      next: { revalidate: CURATED_VIBES_REVALIDATE_SECONDS },
      signal: AbortSignal.timeout(SSR_TIMEOUT_MS),
    });

    if (!res.ok) {
      return {
        kind: "error",
        message: "Curated movie vibes are temporarily unavailable. Please try again shortly.",
      };
    }

    const data = (await res.json()) as CuratedVibeListResponse;
    return { kind: "ok", data };
  } catch {
    return {
      kind: "error",
      message: "Could not reach Reel right now. Please try again in a moment.",
    };
  }
});

export const fetchCuratedVibeBySlug = cache(
  async (slug: string): Promise<FetchCuratedVibeDetailResult> => {
    const baseUrl = getApiBaseUrl().replace(/\/$/, "");
    const url = `${baseUrl}/v1/vibes/curated/${encodeURIComponent(slug)}`;

    try {
      const res = await fetch(url, {
        next: { revalidate: CURATED_VIBES_REVALIDATE_SECONDS },
        signal: AbortSignal.timeout(SSR_TIMEOUT_MS),
      });

      if (res.status === 400 || res.status === 404) {
        return { kind: "not_found" };
      }

      if (!res.ok) {
        return {
          kind: "error",
          message: "This curated vibe collection is temporarily unavailable. Please try again.",
        };
      }

      const vibe = (await res.json()) as CuratedVibeDetail;
      return { kind: "ok", vibe };
    } catch {
      return {
        kind: "error",
        message: "Could not reach Reel right now. Please try again in a moment.",
      };
    }
  },
);
