"use client";

import { Bookmark, Film, Sparkles } from "lucide-react";
import Link from "next/link";
import { useSupabaseUser } from "@/components/auth/use-auth-session";
import { EmptyState } from "@/components/feedback/empty-state";
import { MovieCard } from "@/components/movie/movie-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { PublicShareDetail } from "@/lib/public-share";

export interface SharedListViewProps {
  share: PublicShareDetail;
}

export function SharedListView({ share }: SharedListViewProps) {
  const { user, loading: authLoading } = useSupabaseUser();
  const ownerLabel = share.ownerDisplayName?.trim() || "A Reel member";
  const isVibe = share.targetType === "vibe_search";
  const showPromptSubtitle =
    isVibe &&
    share.prompt &&
    share.prompt.trim().toLowerCase() !== share.title.trim().toLowerCase();
  const isTruncated = share.totalCount > share.items.length;

  return (
    <section className="space-y-8 py-2 sm:py-4">
      <header className="space-y-4 rounded-2xl border border-border-subtle bg-surface p-5 sm:p-8">
        <div className="flex flex-wrap items-center gap-2.5">
          <Badge variant="default">
            {isVibe ? (
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {isVibe ? "Shared vibe" : "Shared watchlist"}
          </Badge>
          <span className="text-xs text-ink-muted">
            Shared by <span className="font-medium text-ink-secondary">{ownerLabel}</span> ·{" "}
            {share.totalCount} {share.totalCount === 1 ? "film" : "films"}
          </span>
        </div>

        <div className="space-y-2">
          <h1 className="font-display text-2xl leading-tight font-semibold tracking-tight text-ink sm:text-4xl">
            {share.title}
          </h1>
          {showPromptSubtitle ? (
            <p className="text-sm leading-relaxed text-ink-secondary sm:text-base">
              Vibe prompt: &ldquo;{share.prompt}&rdquo;
            </p>
          ) : null}
          {isTruncated ? (
            <p className="text-xs text-ink-muted">
              Showing the {share.items.length} most recently added of {share.totalCount} films.
            </p>
          ) : null}
        </div>
      </header>

      {share.items.length > 0 ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-6 lg:grid-cols-4 xl:grid-cols-5">
          {share.items.map((item) => (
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
      ) : (
        <div className="mx-auto max-w-xl py-6">
          <EmptyState
            icon={<Film className="h-6 w-6" aria-hidden="true" />}
            title="This shared list has no films right now"
            description="The owner has not added any movies to this list yet."
          />
        </div>
      )}

      {!authLoading && !user ? (
        <aside className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-accent/30 bg-elevated p-5 sm:flex-row sm:items-center sm:p-6">
          <div className="space-y-1">
            <h2 className="font-display text-lg font-semibold text-ink">
              Build your own movie taste feed on Reel
            </h2>
            <p className="text-sm text-ink-secondary">
              Swipe films you love, search movies by mood, and share your own watchlists.
            </p>
          </div>
          <Button asChild size="lg" className="min-h-11 shrink-0">
            <Link href={`/sign-up?next=${encodeURIComponent(`/s/${share.slug}`)}`} prefetch={false}>
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              Create free account
            </Link>
          </Button>
        </aside>
      ) : null}
    </section>
  );
}
