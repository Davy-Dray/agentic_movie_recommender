import type { components } from "@movie-app/api-client";
import type { Metadata } from "next";
import { HomeFeed } from "@/components/feed/home-feed";
import { JsonLd } from "@/components/seo/json-ld";
import { getApiBaseUrl } from "@/lib/api";
import { buildWebsiteJsonLd } from "@/lib/json-ld";
import { buildPageMetadata } from "@/lib/seo";
import { getSiteUrl } from "@/lib/site";

type OnboardingPreviewResponse = components["schemas"]["OnboardingPreviewResponseDto"];
type CuratedVibeListResponse = components["schemas"]["CuratedVibeListResponseDto"];

export const dynamic = "force-dynamic";

const LANDING_TIMEOUT_MS = 8_000;
const LANDING_REVALIDATE_SECONDS = 3_600;

export const metadata: Metadata = buildPageMetadata({
  title: "Reel · Personalized Movie Recommendations",
  description:
    "Find tonight's film with clear, spoiler free reasons tailored to your taste, plus curated movie vibes and streaming availability.",
  canonicalPath: "/",
});

async function fetchLandingJson<T>(url: string): Promise<T | null> {
  const res = await fetch(url, {
    next: { revalidate: LANDING_REVALIDATE_SECONDS },
    signal: AbortSignal.timeout(LANDING_TIMEOUT_MS),
  });
  if (!res.ok) {
    return null;
  }
  return (await res.json()) as T;
}

export default async function HomePage() {
  const apiBase = getApiBaseUrl().replace(/\/$/, "");
  const [previewResult, curatedResult] = await Promise.allSettled([
    fetchLandingJson<OnboardingPreviewResponse>(`${apiBase}/v1/onboarding/preview`),
    fetchLandingJson<CuratedVibeListResponse>(`${apiBase}/v1/vibes/curated`),
  ]);

  const initialPreview =
    previewResult.status === "fulfilled" && previewResult.value ? previewResult.value : null;
  const initialCuratedVibes =
    curatedResult.status === "fulfilled" && curatedResult.value ? curatedResult.value : null;
  const siteUrl = getSiteUrl();

  return (
    <>
      <JsonLd data={buildWebsiteJsonLd(siteUrl)} />
      <HomeFeed initialPreview={initialPreview} initialCuratedVibes={initialCuratedVibes} />
    </>
  );
}
