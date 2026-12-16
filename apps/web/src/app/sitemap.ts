import type { components } from "@movie-app/api-client";
import type { MetadataRoute } from "next";
import { getApiBaseUrl } from "@/lib/api";
import { getSiteUrl } from "@/lib/site";

type CuratedVibeListResponse = components["schemas"]["CuratedVibeListResponseDto"];
type MovieSitemapResponse = components["schemas"]["MovieSitemapResponseDto"];

export const dynamic = "force-dynamic";

const SITEMAP_TIMEOUT_MS = 8_000;
const SITEMAP_REVALIDATE_SECONDS = 3_600;

async function fetchJson<T>(url: string): Promise<T | null> {
  const res = await fetch(url, {
    next: { revalidate: SITEMAP_REVALIDATE_SECONDS },
    signal: AbortSignal.timeout(SITEMAP_TIMEOUT_MS),
  });
  if (!res.ok) {
    return null;
  }
  return (await res.json()) as T;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const siteUrl = getSiteUrl();
  const apiBase = getApiBaseUrl().replace(/\/$/, "");

  const [vibesResult, moviesResult] = await Promise.allSettled([
    fetchJson<CuratedVibeListResponse>(`${apiBase}/v1/vibes/curated`),
    fetchJson<MovieSitemapResponse>(`${apiBase}/v1/movies/sitemap`),
  ]);

  const entries: MetadataRoute.Sitemap = [
    {
      url: `${siteUrl}/`,
      changeFrequency: "daily",
      priority: 1,
    },
    {
      url: `${siteUrl}/vibes`,
      changeFrequency: "weekly",
      priority: 0.9,
    },
    {
      url: `${siteUrl}/privacy`,
      changeFrequency: "monthly",
      priority: 0.3,
    },
    {
      url: `${siteUrl}/terms`,
      changeFrequency: "monthly",
      priority: 0.3,
    },
    {
      url: `${siteUrl}/cookies`,
      changeFrequency: "monthly",
      priority: 0.3,
    },
  ];

  if (vibesResult.status === "fulfilled" && vibesResult.value?.items) {
    for (const vibe of vibesResult.value.items) {
      entries.push({
        url: `${siteUrl}/vibes/${vibe.slug}`,
        lastModified: vibe.updatedAt,
        changeFrequency: "weekly",
        priority: 0.8,
      });
    }
  }

  if (moviesResult.status === "fulfilled" && moviesResult.value?.items) {
    for (const movie of moviesResult.value.items) {
      entries.push({
        url: `${siteUrl}/movies/${movie.slug}`,
        lastModified: movie.updatedAt,
        changeFrequency: "weekly",
        priority: 0.7,
      });
    }
  }

  return entries;
}
