import { Sparkles } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/feedback/empty-state";
import { JsonLd } from "@/components/seo/json-ld";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CuratedVibeCard } from "@/components/vibes/curated-vibe-card";
import { CuratedVibeError } from "@/components/vibes/curated-vibe-error";
import { buildCuratedVibesDirectoryJsonLd } from "@/lib/json-ld";
import { fetchCuratedVibes } from "@/lib/public-vibes";
import { buildPageMetadata } from "@/lib/seo";
import { getSiteUrl } from "@/lib/site";

export const dynamic = "force-dynamic";

export const metadata: Metadata = buildPageMetadata({
  title: "Curated Movie Vibes · Reel",
  description:
    "Explore handpicked movie collections organized by mood, setting, and feeling with clear reasons to watch.",
  canonicalPath: "/vibes",
});

export default async function CuratedVibesPage() {
  const result = await fetchCuratedVibes();

  if (result.kind === "error") {
    return <CuratedVibeError description={result.message} />;
  }

  const { items, imageBaseUrl } = result.data;
  const siteUrl = getSiteUrl();

  return (
    <div className="space-y-10 py-2">
      <JsonLd data={buildCuratedVibesDirectoryJsonLd(items, siteUrl)} />

      <header className="space-y-4 rounded-2xl border border-border-subtle bg-surface p-6 sm:p-8">
        <Badge variant="default" className="gap-1.5">
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          Curated collections
        </Badge>
        <div className="space-y-2">
          <h1 className="font-display text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
            Curated movie vibes for tonight
          </h1>
          <p className="max-w-2xl text-base leading-relaxed text-ink-secondary">
            Browse mood first film lists with specific reasons why each pick fits. Sign in anytime
            to build your own personalized recommendation feed or run custom vibe searches.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <Button asChild size="lg" className="min-h-11">
            <Link href="/sign-up" prefetch={false}>
              Get personalized picks
            </Link>
          </Button>
          <Button asChild variant="outline" size="lg" className="min-h-11">
            <Link href="/vibe" prefetch={false}>
              Open Vibe search
            </Link>
          </Button>
        </div>
      </header>

      {items.length === 0 ? (
        <EmptyState
          icon={<Sparkles className="h-6 w-6" />}
          title="No curated vibes published yet"
          description="Check back soon for handpicked movie collections, or create an account to search any mood directly."
          action={
            <Button asChild size="lg" className="min-h-11">
              <Link href="/sign-up" prefetch={false}>
                Get started
              </Link>
            </Button>
          }
        />
      ) : (
        <section aria-label="Curated vibe collections">
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((vibe) => (
              <CuratedVibeCard key={vibe.id} vibe={vibe} imageBaseUrl={imageBaseUrl} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
