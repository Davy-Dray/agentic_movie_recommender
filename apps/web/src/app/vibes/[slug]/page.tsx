import { ArrowLeft, Sparkles } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EmptyState } from "@/components/feedback/empty-state";
import { MovieCard } from "@/components/movie/movie-card";
import { JsonLd } from "@/components/seo/json-ld";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CuratedVibeCta } from "@/components/vibes/curated-vibe-cta";
import { CuratedVibeError } from "@/components/vibes/curated-vibe-error";
import { buildCuratedVibeDetailJsonLd } from "@/lib/json-ld";
import { fetchCuratedVibeBySlug } from "@/lib/public-vibes";
import { buildPageMetadata } from "@/lib/seo";
import { getSiteUrl } from "@/lib/site";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const result = await fetchCuratedVibeBySlug(slug);

  if (result.kind !== "ok") {
    return {
      title: "Curated Vibe · Reel",
      description: "Explore curated movie vibes and handpicked film recommendations on Reel.",
    };
  }

  const { vibe } = result;
  return buildPageMetadata({
    title: `${vibe.title} · Reel`,
    description: vibe.description,
    canonicalPath: `/vibes/${vibe.slug}`,
  });
}

export default async function CuratedVibeDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const result = await fetchCuratedVibeBySlug(slug);

  if (result.kind === "not_found") {
    notFound();
  }

  if (result.kind === "error") {
    return (
      <CuratedVibeError title="Could not load this curated vibe" description={result.message} />
    );
  }

  const { vibe } = result;
  const siteUrl = getSiteUrl();
  const countLabel = `${vibe.items.length} ${vibe.items.length === 1 ? "film" : "films"}`;

  return (
    <article className="space-y-8 py-2">
      <JsonLd data={buildCuratedVibeDetailJsonLd(vibe, siteUrl)} />

      <div>
        <Link
          href="/vibes"
          prefetch={false}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-lg text-sm font-medium text-ink-secondary transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          All curated vibes
        </Link>
      </div>

      <header className="space-y-4 rounded-2xl border border-border-subtle bg-surface p-6 sm:p-8">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="default" className="gap-1.5">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Curated vibe
          </Badge>
          <Badge variant="outline">{countLabel}</Badge>
        </div>

        <div className="space-y-2">
          <h1 className="font-display text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
            {vibe.title}
          </h1>
          <p className="max-w-2xl text-base leading-relaxed text-ink-secondary">
            {vibe.description}
          </p>
        </div>

        <CuratedVibeCta slug={vibe.slug} prompt={vibe.prompt} />
      </header>

      {vibe.items.length === 0 ? (
        <EmptyState
          icon={<Sparkles className="h-6 w-6" />}
          title="No films in this collection yet"
          description="Explore other curated movie vibes or run your own mood search."
          action={
            <Button asChild size="lg" className="min-h-11">
              <Link href="/vibes" prefetch={false}>
                Browse curated vibes
              </Link>
            </Button>
          }
        />
      ) : (
        <section aria-label={`Films in ${vibe.title}`}>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {vibe.items.map((item) => (
              <MovieCard
                key={item.movie.id}
                title={item.movie.title}
                releaseYear={item.movie.releaseYear}
                runtimeMinutes={item.movie.runtimeMinutes}
                posterPath={item.movie.posterPath}
                reason={item.reason}
                href={`/movies/${item.movie.slug}`}
              />
            ))}
          </div>
        </section>
      )}
    </article>
  );
}
