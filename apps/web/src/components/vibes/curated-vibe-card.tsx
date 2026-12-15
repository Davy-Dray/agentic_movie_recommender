import type { components } from "@movie-app/api-client";
import { ArrowRight, Film } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";

type CuratedVibeSummary = components["schemas"]["CuratedVibeSummaryDto"];

export interface CuratedVibeCardProps {
  vibe: CuratedVibeSummary;
  imageBaseUrl: string;
}

const COLLAGE_SLOTS = ["slot-1", "slot-2", "slot-3", "slot-4"] as const;

export function CuratedVibeCard({ vibe, imageBaseUrl }: CuratedVibeCardProps) {
  const base = imageBaseUrl.replace(/\/+$/, "");
  const posterSlots = COLLAGE_SLOTS.map((slotId, idx) => ({
    slotId,
    posterPath: vibe.previewPosters[idx] ?? null,
  }));
  const countLabel = `${vibe.movieCount} ${vibe.movieCount === 1 ? "film" : "films"}`;

  return (
    <article className="group relative flex flex-col overflow-hidden rounded-xl border border-border-subtle bg-surface transition-colors hover:border-border-strong">
      <div className="grid aspect-[16/9] grid-cols-4 gap-1 bg-elevated p-1.5" aria-hidden="true">
        {posterSlots.map(({ slotId, posterPath }) =>
          posterPath ? (
            <div
              key={`${vibe.id}-${posterPath}`}
              className="relative overflow-hidden rounded-md bg-canvas"
            >
              {/* biome-ignore lint/performance/noImgElement: decorative TMDB poster collage thumbnails match unoptimized image strategy */}
              <img
                src={`${base}/w342${posterPath}`}
                alt=""
                loading="lazy"
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
              />
            </div>
          ) : (
            <div
              key={`${vibe.id}-${slotId}`}
              className="flex items-center justify-center rounded-md bg-canvas/70 text-ink-muted"
            >
              <Film className="h-5 w-5 opacity-40" />
            </div>
          ),
        )}
      </div>

      <div className="flex flex-1 flex-col gap-2.5 p-5">
        <div className="flex items-center justify-between gap-2">
          <Badge variant="outline">{countLabel}</Badge>
          <span className="inline-flex items-center gap-1 text-xs font-medium text-accent">
            Explore
            <ArrowRight
              className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5"
              aria-hidden="true"
            />
          </span>
        </div>

        <h3 className="font-display text-lg font-semibold leading-snug text-ink">
          <Link
            href={`/vibes/${vibe.slug}`}
            prefetch={false}
            className="rounded-sm after:absolute after:inset-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
          >
            {vibe.title}
          </Link>
        </h3>

        <p className="line-clamp-2 text-sm leading-relaxed text-ink-secondary">
          {vibe.description}
        </p>
      </div>
    </article>
  );
}
