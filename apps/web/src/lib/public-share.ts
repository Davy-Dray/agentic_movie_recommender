import type { components } from "@movie-app/api-client";
import { cache } from "react";
import { getApiBaseUrl } from "@/lib/api";

export type PublicShareDetail = components["schemas"]["PublicShareDetailDto"];

export type FetchPublicShareResult =
  | { kind: "ok"; share: PublicShareDetail }
  | { kind: "not_found" }
  | { kind: "error"; message: string };

const SHARE_SLUG_REGEX = /^[A-Za-z0-9_-]{6,32}$/;
const SSR_TIMEOUT_MS = 8_000;

export const fetchPublicShareBySlug = cache(
  async (slug: string): Promise<FetchPublicShareResult> => {
    if (!SHARE_SLUG_REGEX.test(slug)) {
      return { kind: "not_found" };
    }

    const baseUrl = getApiBaseUrl().replace(/\/$/, "");
    const url = `${baseUrl}/v1/shares/public/${encodeURIComponent(slug)}`;

    try {
      const res = await fetch(url, {
        cache: "no-store",
        signal: AbortSignal.timeout(SSR_TIMEOUT_MS),
      });

      if (res.status === 400 || res.status === 404) {
        return { kind: "not_found" };
      }
      if (!res.ok) {
        return {
          kind: "error",
          message: "Could not load this shared list right now. Please try again in a moment.",
        };
      }

      const share = (await res.json()) as PublicShareDetail;
      return { kind: "ok", share };
    } catch {
      return {
        kind: "error",
        message: "Could not reach Reel right now. Please try again in a moment.",
      };
    }
  },
);
