"use client";

import type { components } from "@movie-app/api-client";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  Bookmark,
  Check,
  ExternalLink,
  LogIn,
  Sparkles,
  Star,
  Tv,
  X,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useMeQuery, useSupabaseUser } from "@/components/auth/use-auth-session";
import { ErrorState } from "@/components/feedback/error-state";
import {
  libraryMovieQueryKey,
  type MovieLibraryState,
  useMovieLibraryMutation,
} from "@/components/library/use-movie-library-mutation";
import type { MovieLibraryStatus } from "@/components/movie/movie-card";
import { PosterImage } from "@/components/movie/poster-image";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { getAuthedApiClient, getPublicApiClient } from "@/lib/api";
import { getRegionLabel, isSupportedRegion, SUPPORTED_REGIONS } from "@/lib/regions";
import { cn } from "@/lib/utils";

type MovieDetail = components["schemas"]["MovieDetailDto"];
type WatchProvider = components["schemas"]["MovieWatchProviderDto"];

interface HttpError extends Error {
  statusCode?: number;
}

function makeHttpError(message: string, statusCode?: number): HttpError {
  const err = new Error(message) as HttpError;
  if (statusCode !== undefined) {
    err.statusCode = statusCode;
  }
  return err;
}

function extractApiError(error: unknown, fallback: string): string {
  if (typeof error === "object" && error !== null && "message" in error) {
    return String((error as { message: unknown }).message);
  }
  return fallback;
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

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return "?";
  }
  if (parts.length === 1) {
    return (parts[0] ?? "?").slice(0, 2).toUpperCase();
  }
  return `${parts[0]?.[0] ?? ""}${parts[parts.length - 1]?.[0] ?? ""}`.toUpperCase();
}

function ProviderBadge({
  provider,
  imageBaseUrl,
}: {
  provider: WatchProvider;
  imageBaseUrl: string;
}) {
  const [logoError, setLogoError] = useState(false);
  const logoSrc = provider.logoPath && !logoError ? `${imageBaseUrl}w92${provider.logoPath}` : null;

  return (
    <div className="inline-flex items-center gap-2 rounded-lg border border-border-subtle bg-elevated px-2.5 py-1.5 text-xs font-medium text-ink">
      {logoSrc ? (
        <Image
          src={logoSrc}
          alt=""
          width={24}
          height={24}
          unoptimized
          onError={() => setLogoError(true)}
          className="h-6 w-6 rounded-md object-cover"
        />
      ) : (
        <span
          aria-hidden="true"
          className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-surface text-[10px] font-semibold text-ink-muted"
        >
          {getInitials(provider.providerName)}
        </span>
      )}
      <span>{provider.providerName}</span>
    </div>
  );
}

function CastCard({
  name,
  character,
  profilePath,
  imageBaseUrl,
}: {
  name: string;
  character: string;
  profilePath: string | null;
  imageBaseUrl: string;
}) {
  const [imgError, setImgError] = useState(false);
  const profileSrc = profilePath && !imgError ? `${imageBaseUrl}w185${profilePath}` : null;

  return (
    <div className="flex flex-col overflow-hidden rounded-xl border border-border-subtle bg-surface">
      <div className="relative aspect-[2/3] w-full overflow-hidden bg-elevated">
        {profileSrc ? (
          <Image
            src={profileSrc}
            alt={name}
            fill
            unoptimized
            onError={() => setImgError(true)}
            className="object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-elevated font-display text-xl font-semibold text-ink-muted">
            {getInitials(name)}
          </div>
        )}
      </div>
      <div className="space-y-0.5 p-2.5">
        <p className="line-clamp-1 text-xs font-semibold text-ink">{name}</p>
        {character.trim().length > 0 ? (
          <p className="line-clamp-1 text-[11px] text-ink-muted">{character}</p>
        ) : null}
      </div>
    </div>
  );
}

export interface MovieDetailViewProps {
  movie: MovieDetail;
}

export function MovieDetailView({ movie }: MovieDetailViewProps) {
  const router = useRouter();
  const { user, loading: authLoading } = useSupabaseUser();
  const meQuery = useMeQuery(user?.id, Boolean(user));
  const { updateMovieStatus, isMoviePending } = useMovieLibraryMutation(user?.id, "detail");

  const [backdropError, setBackdropError] = useState(false);
  const [selectedRegion, setSelectedRegion] = useState<string>(movie.region);
  const userSelectedRegionRef = useRef(false);

  // Sync default region to signed in user's profile region unless they manually switched first
  useEffect(() => {
    const profileRegion = meQuery.data?.region;
    if (profileRegion && !userSelectedRegionRef.current) {
      setSelectedRegion(profileRegion);
    }
  }, [meQuery.data?.region]);

  // Private library state + active AI recommendation reason for signed in users
  const libraryStateQuery = useQuery<MovieLibraryState, HttpError>({
    queryKey: libraryMovieQueryKey(user?.id, movie.id),
    enabled: Boolean(user?.id),
    queryFn: async () => {
      const client = getAuthedApiClient();
      const { data, error, response } = await client.GET("/v1/library/movies/{movieId}", {
        params: { path: { movieId: movie.id } },
      });
      if (error || !data) {
        throw makeHttpError(
          extractApiError(error, "Could not load your saved status for this film"),
          response?.status,
        );
      }
      return data;
    },
  });

  // Regional streaming availability query (runs only when region differs from SSR initial region)
  const regionQuery = useQuery<MovieDetail["availability"], HttpError>({
    queryKey: ["movie-availability", movie.slug, selectedRegion],
    enabled: selectedRegion !== movie.region,
    queryFn: async () => {
      const client = getPublicApiClient();
      const { data, error, response } = await client.GET("/v1/movies/{idOrSlug}", {
        params: {
          path: { idOrSlug: movie.slug },
          query: { region: selectedRegion },
        },
      });
      if (error || !data) {
        throw makeHttpError(
          extractApiError(error, "Could not load streaming availability for this region"),
          response?.status,
        );
      }
      return data.availability;
    },
  });

  const handleBack = () => {
    if (typeof window !== "undefined" && document.referrer) {
      try {
        const refUrl = new URL(document.referrer);
        if (refUrl.origin === window.location.origin) {
          router.back();
          return;
        }
      } catch {
        // Fallback to home feed
      }
    }
    router.push("/");
  };

  const handleStatusToggle = (target: MovieLibraryStatus) => {
    const currentStatus = libraryStateQuery.data?.status ?? null;
    const nextStatus = currentStatus === target ? null : target;
    void updateMovieStatus({
      movieId: movie.id,
      title: movie.title,
      previousStatus: currentStatus,
      nextStatus,
      showUndoToast: true,
    });
  };

  const formattedRuntime = formatRuntime(movie.runtimeMinutes);
  const showRating =
    movie.voteAverage !== null &&
    movie.voteAverage > 0 &&
    movie.voteCount !== null &&
    movie.voteCount > 0;
  const directors = movie.credits.directors.map((d) => d.name).filter(Boolean);
  const topCast = movie.credits.cast.slice(0, 10).map((member, idx) => ({
    ...member,
    castKey: `${member.tmdbId}-${member.character || idx}`,
  }));
  const backdropSrc =
    movie.backdropPath && !backdropError ? `${movie.imageBaseUrl}w1280${movie.backdropPath}` : null;

  const activeAvailability =
    selectedRegion === movie.region ? movie.availability : regionQuery.data;
  const providerGroups = activeAvailability
    ? [
        { key: "flatrate", label: "Stream", items: activeAvailability.providers.flatrate },
        { key: "free", label: "Free", items: activeAvailability.providers.free },
        { key: "rent", label: "Rent", items: activeAvailability.providers.rent },
        { key: "buy", label: "Buy", items: activeAvailability.providers.buy },
      ].filter((group) => group.items.length > 0)
    : [];

  const currentStatus = libraryStateQuery.data?.status ?? null;
  const recommendationReason = libraryStateQuery.data?.recommendationReason ?? null;
  const actionDisabled = isMoviePending(movie.id);
  const isSoftDeletedError = libraryStateQuery.error?.statusCode === 403;

  return (
    <article className="space-y-8 pb-10">
      {/* Back navigation */}
      <div>
        <button
          type="button"
          onClick={handleBack}
          className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-2 text-sm font-medium text-ink-secondary transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back
        </button>
      </div>

      {/* Editorial Hero */}
      <section className="relative overflow-hidden rounded-2xl border border-border-subtle bg-surface">
        {backdropSrc ? (
          <div className="pointer-events-none absolute inset-0" aria-hidden="true">
            <Image
              src={backdropSrc}
              alt=""
              fill
              unoptimized
              priority
              onError={() => setBackdropError(true)}
              className="object-cover object-top opacity-30"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-canvas via-canvas/85 to-canvas/45" />
          </div>
        ) : (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-br from-elevated/60 via-surface to-canvas"
          />
        )}

        <div className="relative z-10 grid gap-6 p-5 sm:grid-cols-[200px_1fr] sm:gap-8 sm:p-8 lg:grid-cols-[240px_1fr]">
          <div className="mx-auto w-44 shrink-0 overflow-hidden rounded-xl border border-border-strong shadow-lg sm:mx-0 sm:w-full">
            <PosterImage
              posterPath={movie.posterPath}
              title={movie.title}
              releaseYear={movie.releaseYear}
              priority
            />
          </div>

          <div className="flex flex-col justify-between gap-5">
            <div className="space-y-3">
              <h1 className="font-display text-3xl leading-tight font-semibold tracking-tight text-ink sm:text-4xl">
                {movie.title}
              </h1>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-ink-secondary">
                {movie.releaseYear ? <span>{movie.releaseYear}</span> : null}
                {formattedRuntime ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{formattedRuntime}</span>
                  </>
                ) : null}
                {showRating && movie.voteAverage !== null ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 font-medium text-ink">
                      <Star className="h-3.5 w-3.5 fill-accent text-accent" aria-hidden="true" />
                      {movie.voteAverage.toFixed(1)}/10
                    </span>
                  </>
                ) : null}
              </div>

              {directors.length > 0 ? (
                <p className="text-sm text-ink-secondary">
                  Directed by <span className="font-medium text-ink">{directors.join(", ")}</span>
                </p>
              ) : null}

              {movie.genres.length > 0 ? (
                <div className="flex flex-wrap gap-2 pt-1">
                  {movie.genres.map((genre) => (
                    <Badge key={genre.id} variant="outline">
                      {genre.name}
                    </Badge>
                  ))}
                </div>
              ) : null}
            </div>

            {/* Action bar */}
            <div className="pt-2">
              {authLoading || (user && libraryStateQuery.isPending) ? (
                <div className="flex flex-wrap gap-2.5" aria-hidden="true">
                  <Skeleton className="h-11 w-32 rounded-lg" />
                  <Skeleton className="h-11 w-28 rounded-lg" />
                  <Skeleton className="h-11 w-28 rounded-lg" />
                </div>
              ) : !user ? (
                <Button asChild size="lg" className="min-h-11">
                  <Link
                    href={`/sign-in?next=${encodeURIComponent(`/movies/${movie.slug}`)}`}
                    prefetch={false}
                  >
                    <LogIn className="h-4 w-4" aria-hidden="true" />
                    Sign in to save
                  </Link>
                </Button>
              ) : isSoftDeletedError ? (
                <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border-strong bg-elevated px-4 py-3 text-sm text-ink-secondary">
                  <span>Your account is scheduled for deletion. Restore it to save movies.</span>
                  <Button asChild variant="outline" size="sm">
                    <Link href="/account" prefetch={false}>
                      Go to account
                    </Link>
                  </Button>
                </div>
              ) : libraryStateQuery.isError ? (
                <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border-strong bg-elevated px-4 py-3 text-sm text-ink-secondary">
                  <span>Could not load your saved status right now.</span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void libraryStateQuery.refetch()}
                  >
                    Try again
                  </Button>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2.5">
                  <Button
                    type="button"
                    variant={currentStatus === "watchlist" ? "default" : "outline"}
                    disabled={actionDisabled}
                    aria-pressed={currentStatus === "watchlist"}
                    onClick={() => handleStatusToggle("watchlist")}
                    className="min-h-11"
                  >
                    <Bookmark
                      className={cn("h-4 w-4", currentStatus === "watchlist" && "fill-current")}
                      aria-hidden="true"
                    />
                    {currentStatus === "watchlist" ? "In watchlist" : "Watchlist"}
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    disabled={actionDisabled}
                    aria-pressed={currentStatus === "watched"}
                    onClick={() => handleStatusToggle("watched")}
                    className={cn(
                      "min-h-11",
                      currentStatus === "watched" &&
                        "border-positive/60 bg-elevated text-positive hover:text-positive",
                    )}
                  >
                    <Check
                      className={cn("h-4 w-4", currentStatus === "watched" && "stroke-[2.75]")}
                      aria-hidden="true"
                    />
                    {currentStatus === "watched" ? "Watched" : "Mark watched"}
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    disabled={actionDisabled}
                    aria-pressed={currentStatus === "dismissed"}
                    onClick={() => handleStatusToggle("dismissed")}
                    className={cn(
                      "min-h-11",
                      currentStatus === "dismissed" &&
                        "border-danger/60 bg-elevated text-danger hover:text-danger",
                    )}
                  >
                    <X
                      className={cn("h-4 w-4", currentStatus === "dismissed" && "stroke-[2.75]")}
                      aria-hidden="true"
                    />
                    {currentStatus === "dismissed" ? "Dismissed" : "Not interested"}
                  </Button>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Personalized AI reason callout (when this film is in the user's current picks) */}
      {recommendationReason ? (
        <section
          aria-label="Why Reel picked this film"
          className="flex items-start gap-3 rounded-xl border border-accent/30 bg-elevated p-4 sm:p-5"
        >
          <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-accent" aria-hidden="true" />
          <div className="space-y-1">
            <h2 className="text-xs font-semibold tracking-wider text-accent uppercase">
              Why Reel picked this for you
            </h2>
            <p className="text-sm leading-relaxed text-ink">{recommendationReason}</p>
          </div>
        </section>
      ) : null}

      {/* Synopsis */}
      <section className="space-y-2.5">
        <h2 className="font-display text-xl font-semibold text-ink">Synopsis</h2>
        <p className="max-w-3xl text-sm leading-relaxed text-ink-secondary sm:text-base">
          {movie.overview?.trim() || "No synopsis is available for this title yet."}
        </p>
      </section>

      {/* Where to watch */}
      <section className="space-y-4 rounded-2xl border border-border-subtle bg-surface p-5 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <Tv className="h-5 w-5 text-accent" aria-hidden="true" />
            <h2 className="font-display text-xl font-semibold text-ink">
              Where to watch in {getRegionLabel(selectedRegion)}
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="movie-region-select" className="text-xs font-medium text-ink-muted">
              Region
            </label>
            <select
              id="movie-region-select"
              value={selectedRegion}
              onChange={(event) => {
                userSelectedRegionRef.current = true;
                setSelectedRegion(event.target.value);
              }}
              className="min-h-11 rounded-lg border border-border-strong bg-canvas px-3 text-sm text-ink transition-colors hover:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              {!isSupportedRegion(selectedRegion) ? (
                <option value={selectedRegion}>{selectedRegion}</option>
              ) : null}
              {SUPPORTED_REGIONS.map((entry) => (
                <option key={entry.code} value={entry.code}>
                  {entry.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {selectedRegion !== movie.region && regionQuery.isPending ? (
          <div className="flex flex-wrap gap-2.5 py-2" aria-hidden="true">
            <Skeleton className="h-9 w-28 rounded-lg" />
            <Skeleton className="h-9 w-32 rounded-lg" />
            <Skeleton className="h-9 w-24 rounded-lg" />
          </div>
        ) : selectedRegion !== movie.region && regionQuery.isError ? (
          <ErrorState
            title="Could not load streaming providers"
            description={
              regionQuery.error?.message ??
              "Streaming data for this region is temporarily unavailable."
            }
            onRetry={() => void regionQuery.refetch()}
          />
        ) : providerGroups.length === 0 ? (
          <p className="text-sm text-ink-secondary">
            No streaming, rental, or purchase providers are currently listed for{" "}
            {getRegionLabel(selectedRegion)}.
          </p>
        ) : (
          <div className="space-y-4">
            {providerGroups.map((group) => (
              <div key={group.key} className="space-y-2">
                <h3 className="text-xs font-semibold tracking-wider text-ink-muted uppercase">
                  {group.label}
                </h3>
                <div className="flex flex-wrap gap-2">
                  {group.items.map((provider) => (
                    <ProviderBadge
                      key={`${group.key}-${provider.providerId}`}
                      provider={provider}
                      imageBaseUrl={movie.imageBaseUrl}
                    />
                  ))}
                </div>
              </div>
            ))}

            {activeAvailability?.tmdbLink ? (
              <div className="pt-1">
                <a
                  href={activeAvailability.tmdbLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-accent underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  View all watch options on TMDB / JustWatch
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              </div>
            ) : null}
          </div>
        )}
      </section>

      {/* Top billed cast */}
      {topCast.length > 0 ? (
        <section className="space-y-4">
          <h2 className="font-display text-xl font-semibold text-ink">Top cast</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
            {topCast.map((member) => (
              <CastCard
                key={member.castKey}
                name={member.name}
                character={member.character}
                profilePath={member.profilePath}
                imageBaseUrl={movie.imageBaseUrl}
              />
            ))}
          </div>
        </section>
      ) : null}

      {/* Required TMDB & JustWatch attribution */}
      <footer className="flex flex-col gap-3 border-t border-border-subtle pt-4 text-xs leading-relaxed text-ink-muted sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p>{movie.attribution.tmdb}</p>
          <p>{movie.attribution.justWatch}</p>
        </div>
        <Link
          href="/vibes"
          prefetch={false}
          className="inline-flex min-h-9 shrink-0 items-center text-xs font-medium text-accent underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          Explore curated movie vibes
        </Link>
      </footer>
    </article>
  );
}
