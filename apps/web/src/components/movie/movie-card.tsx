"use client";

import { Bookmark, Check, X } from "lucide-react";
import Link from "next/link";
import { PosterImage } from "@/components/movie/poster-image";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export type MovieLibraryStatus = "watchlist" | "watched" | "dismissed";

export interface MovieCardProps {
  title: string;
  releaseYear?: number | null;
  runtimeMinutes?: number | null;
  posterPath: string | null;
  reason?: string | null;
  href?: string;
  status?: MovieLibraryStatus | null;
  onStatusChange?: (nextStatus: MovieLibraryStatus | null) => void;
  disabled?: boolean;
  className?: string;
}

function formatRuntime(runtimeMinutes?: number | null): string | null {
  if (!runtimeMinutes || runtimeMinutes <= 0) {
    return null;
  }
  const hours = Math.floor(runtimeMinutes / 60);
  const minutes = runtimeMinutes % 60;
  if (hours === 0) {
    return `${minutes}m`;
  }
  if (minutes === 0) {
    return `${hours}h`;
  }
  return `${hours}h ${minutes}m`;
}

export function MovieCard({
  title,
  releaseYear,
  runtimeMinutes,
  posterPath,
  reason,
  href,
  status = null,
  onStatusChange,
  disabled = false,
  className,
}: MovieCardProps) {
  const formattedRuntime = formatRuntime(runtimeMinutes);
  const metaParts = [releaseYear ? String(releaseYear) : null, formattedRuntime].filter(Boolean);

  const handleToggle = (target: MovieLibraryStatus) => {
    if (!onStatusChange || disabled) {
      return;
    }
    onStatusChange(status === target ? null : target);
  };

  return (
    <article
      className={cn(
        "group relative flex flex-col overflow-hidden rounded-xl border border-border-subtle bg-surface transition-colors hover:border-border-strong has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-accent",
        className,
      )}
    >
      <PosterImage posterPath={posterPath} title={title} releaseYear={releaseYear} />

      <div className="flex flex-1 flex-col gap-1.5 p-3">
        <h3 className="line-clamp-1 text-base leading-snug font-semibold text-ink">
          {href ? (
            <Link
              href={href}
              prefetch={false}
              className="rounded-sm after:absolute after:inset-0 focus-visible:outline-none"
            >
              {title}
            </Link>
          ) : (
            title
          )}
        </h3>

        {metaParts.length > 0 ? (
          <p className="text-xs text-ink-muted">{metaParts.join(" · ")}</p>
        ) : null}

        {reason ? (
          <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-ink-secondary">{reason}</p>
        ) : null}
      </div>

      {onStatusChange ? (
        <div className="relative z-10 mt-auto grid grid-cols-3 divide-x divide-border-subtle border-t border-border-subtle">
          <button
            type="button"
            disabled={disabled}
            aria-pressed={status === "watchlist"}
            aria-label={
              status === "watchlist"
                ? `Remove ${title} from watchlist`
                : `Add ${title} to watchlist`
            }
            onClick={() => handleToggle("watchlist")}
            className={cn(
              "inline-flex min-h-11 w-full cursor-pointer items-center justify-center transition-colors hover:bg-elevated disabled:pointer-events-none disabled:opacity-50",
              status === "watchlist"
                ? "bg-elevated text-accent"
                : "text-ink-secondary hover:text-ink",
            )}
          >
            <Bookmark
              className={cn("h-4 w-4", status === "watchlist" && "fill-current")}
              aria-hidden="true"
            />
          </button>

          <button
            type="button"
            disabled={disabled}
            aria-pressed={status === "watched"}
            aria-label={
              status === "watched" ? `Unmark ${title} as watched` : `Mark ${title} as watched`
            }
            onClick={() => handleToggle("watched")}
            className={cn(
              "inline-flex min-h-11 w-full cursor-pointer items-center justify-center transition-colors hover:bg-elevated disabled:pointer-events-none disabled:opacity-50",
              status === "watched"
                ? "bg-elevated text-positive"
                : "text-ink-secondary hover:text-ink",
            )}
          >
            <Check
              className={cn("h-4 w-4", status === "watched" && "stroke-[2.75]")}
              aria-hidden="true"
            />
          </button>

          <button
            type="button"
            disabled={disabled}
            aria-pressed={status === "dismissed"}
            aria-label={
              status === "dismissed" ? `Restore ${title}` : `Dismiss ${title} as not interested`
            }
            onClick={() => handleToggle("dismissed")}
            className={cn(
              "inline-flex min-h-11 w-full cursor-pointer items-center justify-center transition-colors hover:bg-elevated disabled:pointer-events-none disabled:opacity-50",
              status === "dismissed"
                ? "bg-elevated text-danger"
                : "text-ink-secondary hover:text-ink",
            )}
          >
            <X
              className={cn("h-4 w-4", status === "dismissed" && "stroke-[2.75]")}
              aria-hidden="true"
            />
          </button>
        </div>
      ) : null}
    </article>
  );
}

export function MovieCardSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="flex flex-col overflow-hidden rounded-xl border border-border-subtle bg-surface"
    >
      <Skeleton className="aspect-[2/3] w-full rounded-none" />
      <div className="space-y-2 p-3">
        <Skeleton className="h-4 w-4/5" />
        <Skeleton className="h-3 w-1/2" />
        <Skeleton className="h-3 w-full" />
        <Skeleton className="h-3 w-3/4" />
      </div>
      <div className="grid grid-cols-3 divide-x divide-border-subtle border-t border-border-subtle">
        <Skeleton className="h-11 w-full rounded-none" />
        <Skeleton className="h-11 w-full rounded-none" />
        <Skeleton className="h-11 w-full rounded-none" />
      </div>
    </div>
  );
}
