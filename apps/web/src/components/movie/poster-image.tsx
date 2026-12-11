"use client";

import { Film } from "lucide-react";
import Image from "next/image";
import { useState } from "react";
import { cn } from "@/lib/utils";

export type PosterSize = "w185" | "w342" | "w500";

export interface PosterImageProps {
  posterPath: string | null;
  title: string;
  releaseYear?: number | null;
  size?: PosterSize;
  alt?: string;
  priority?: boolean;
  className?: string;
}

function buildPosterSrc(posterPath: string, size: PosterSize): string {
  if (posterPath.startsWith("http://") || posterPath.startsWith("https://")) {
    return posterPath;
  }
  const normalized = posterPath.startsWith("/") ? posterPath : `/${posterPath}`;
  return `https://image.tmdb.org/t/p/${size}${normalized}`;
}

export function PosterImage({
  posterPath,
  title,
  releaseYear,
  size = "w342",
  alt,
  priority = false,
  className,
}: PosterImageProps) {
  const [failedPath, setFailedPath] = useState<string | null>(null);
  const showFallback = !posterPath || failedPath === posterPath;

  return (
    <div className={cn("relative aspect-[2/3] w-full overflow-hidden bg-elevated", className)}>
      {showFallback ? (
        <div
          role="img"
          aria-label={alt ?? `${title} poster`}
          className="flex h-full w-full flex-col justify-between bg-gradient-to-b from-elevated via-surface to-canvas p-4 text-ink"
        >
          <div className="flex items-center justify-between text-ink-muted">
            <Film className="h-5 w-5 text-accent" aria-hidden="true" />
            {releaseYear ? <span className="text-xs font-medium">{releaseYear}</span> : null}
          </div>
          <div className="space-y-1">
            <p className="line-clamp-3 font-display text-base leading-snug font-semibold text-ink">
              {title}
            </p>
            <p className="text-xs text-ink-muted">Poster unavailable</p>
          </div>
        </div>
      ) : (
        <Image
          src={buildPosterSrc(posterPath, size)}
          alt={alt ?? `${title} poster`}
          fill
          unoptimized
          priority={priority}
          sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 20vw"
          className="object-cover"
          onError={() => setFailedPath(posterPath)}
        />
      )}
    </div>
  );
}
