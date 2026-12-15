import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SharedListError } from "@/components/shares/shared-list-error";
import { SharedListView } from "@/components/shares/shared-list-view";
import { fetchPublicShareBySlug } from "@/lib/public-share";

export const dynamic = "force-dynamic";

function truncate(text: string, max: number): string {
  if (text.length <= max) {
    return text;
  }
  return `${text.slice(0, max - 1).trimEnd()}…`;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const result = await fetchPublicShareBySlug(slug);

  if (result.kind !== "ok") {
    return {
      title: "Shared list · Reel",
      description: "Browse shared movie watchlists and vibe recommendations on Reel.",
      robots: {
        index: false,
        follow: false,
      },
    };
  }

  const { share } = result;
  const displayTitle = truncate(share.title, 70);
  const owner = share.ownerDisplayName?.trim() || "A Reel member";
  const countLabel = `${share.totalCount} ${share.totalCount === 1 ? "film" : "films"}`;
  const description =
    share.targetType === "vibe_search"
      ? `${owner} shared ${countLabel} matching a movie vibe on Reel.`
      : `${owner} shared a watchlist of ${countLabel} on Reel.`;

  return {
    title: `${displayTitle} · Reel`,
    description,
    robots: {
      index: false,
      follow: false,
    },
    openGraph: {
      siteName: "Reel",
      title: `${displayTitle} · Reel`,
      description,
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title: `${displayTitle} · Reel`,
      description,
    },
  };
}

export default async function PublicSharePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const result = await fetchPublicShareBySlug(slug);

  if (result.kind === "not_found") {
    notFound();
  }

  if (result.kind === "error") {
    return <SharedListError description={result.message} />;
  }

  return <SharedListView share={result.share} />;
}
