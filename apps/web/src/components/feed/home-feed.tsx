"use client";

import type { components } from "@movie-app/api-client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Bookmark, Compass, Film, Loader2, RefreshCw, Sparkles } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useMeQuery, useSupabaseUser } from "@/components/auth/use-auth-session";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import {
  type RecommendationsFeedData,
  useMovieLibraryMutation,
} from "@/components/library/use-movie-library-mutation";
import { MovieCard, MovieCardSkeleton } from "@/components/movie/movie-card";
import { PosterImage } from "@/components/movie/poster-image";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { CuratedVibeCard } from "@/components/vibes/curated-vibe-card";
import { getAuthedApiClient, getPublicApiClient } from "@/lib/api";

type OnboardingPreviewResponse = components["schemas"]["OnboardingPreviewResponseDto"];
type CuratedVibeListResponse = components["schemas"]["CuratedVibeListResponseDto"];
type BackgroundJob = components["schemas"]["BackgroundJobDto"];

export interface HomeFeedProps {
  initialHasSession?: boolean;
  initialPreview?: OnboardingPreviewResponse | null;
  initialCuratedVibes?: CuratedVibeListResponse | null;
}

const STAGE_LABELS: Record<string, string> = {
  queued: "Preparing your taste profile...",
  profiling: "Analyzing your taste...",
  generating: "Picking films for you...",
  resolving: "Verifying catalog matches...",
  saving: "Saving your feed...",
};

function getStageLabel(job: BackgroundJob | null | undefined): string {
  if (!job) {
    return STAGE_LABELS.queued ?? "Preparing your taste profile...";
  }
  if (job.status === "queued" || !job.progress || job.progress.type !== "recommendation_refresh") {
    return STAGE_LABELS.queued ?? "Preparing your taste profile...";
  }
  return STAGE_LABELS[job.progress.stage] ?? "Building your personalized feed...";
}

function extractApiError(error: unknown, fallback: string): string {
  if (typeof error === "object" && error !== null && "message" in error) {
    return String((error as { message: unknown }).message);
  }
  return fallback;
}

export function HomeFeed({
  initialHasSession = false,
  initialPreview = null,
  initialCuratedVibes = null,
}: HomeFeedProps = {}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, loading: authLoading } = useSupabaseUser();
  const meQuery = useMeQuery(user?.id, Boolean(user));
  const isOnboarded = Boolean(user && meQuery.data?.onboardingCompletedAt);
  const { updateMovieStatus, isMoviePending } = useMovieLibraryMutation(user?.id, "feed");

  const [pollingJobId, setPollingJobId] = useState<string | null>(null);
  const handledJobIdsRef = useRef<Set<string>>(new Set());

  // Redirect signed in users who have not completed onboarding yet
  useEffect(() => {
    if (!authLoading && user && meQuery.data && !meQuery.data.onboardingCompletedAt) {
      router.replace("/onboarding");
    }
  }, [authLoading, user, meQuery.data, router]);

  const hasInitialPreview = Boolean(initialPreview && initialPreview.movies.length > 0);
  // Public starter deck preview for signed out visitors (hydrated from SSR when available)
  const previewQuery = useQuery<OnboardingPreviewResponse>({
    queryKey: ["onboarding-preview"],
    enabled: !authLoading && !user,
    initialData: hasInitialPreview && initialPreview ? initialPreview : undefined,
    initialDataUpdatedAt: hasInitialPreview ? undefined : 0,
    queryFn: async () => {
      const client = getPublicApiClient();
      const { data, error } = await client.GET("/v1/onboarding/preview");
      if (error || !data) {
        return { movies: [], imageBaseUrl: "https://image.tmdb.org/t/p/" };
      }
      return data;
    },
  });

  // Personalized feed for signed in onboarded users
  const feedQuery = useQuery<RecommendationsFeedData>({
    queryKey: ["recommendations", user?.id],
    enabled: isOnboarded,
    queryFn: async () => {
      const client = getAuthedApiClient();
      const { data, error } = await client.GET("/v1/recommendations");
      if (error || !data) {
        throw new Error(extractApiError(error, "Could not load your recommendations"));
      }
      return data;
    },
  });

  // Adopt server-reported activeJob automatically on load (ignoring already handled jobs)
  useEffect(() => {
    const serverActiveId = feedQuery.data?.activeJob?.id;
    if (serverActiveId && !pollingJobId && !handledJobIdsRef.current.has(serverActiveId)) {
      setPollingJobId(serverActiveId);
    }
  }, [feedQuery.data?.activeJob?.id, pollingJobId]);

  // Poll active recommendation_refresh job every 2 seconds
  const jobQuery = useQuery<BackgroundJob>({
    queryKey: ["job", user?.id, pollingJobId],
    enabled: Boolean(user?.id && pollingJobId),
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      if (status === "completed" || status === "failed") {
        return false;
      }
      return 2_000;
    },
    queryFn: async () => {
      const client = getAuthedApiClient();
      const { data, error } = await client.GET("/v1/jobs/{jobId}", {
        params: { path: { jobId: pollingJobId as string } },
      });
      if (error || !data) {
        throw new Error(extractApiError(error, "Could not check refresh progress"));
      }
      return data;
    },
  });

  // React to job completion or failure once per jobId
  useEffect(() => {
    const job = jobQuery.data;
    if (!job || !pollingJobId || job.id !== pollingJobId) {
      return;
    }
    if (job.status === "completed" || job.status === "failed") {
      if (handledJobIdsRef.current.has(job.id)) {
        return;
      }
      handledJobIdsRef.current.add(job.id);
      setPollingJobId(null);
      queryClient.setQueryData<RecommendationsFeedData | undefined>(
        ["recommendations", user?.id],
        (prev) => (prev ? { ...prev, activeJob: null } : prev),
      );
      void queryClient.invalidateQueries({ queryKey: ["recommendations", user?.id] });
      if (job.status === "completed") {
        toast.success("Your personalized feed is ready.");
      } else {
        toast.error(job.errorMessage ?? "Could not refresh your recommendations.");
      }
    }
  }, [jobQuery.data, pollingJobId, queryClient, user?.id]);

  const refreshMutation = useMutation({
    mutationFn: async () => {
      const client = getAuthedApiClient();
      const { data, error } = await client.POST("/v1/recommendations/refresh");
      if (error || !data) {
        throw new Error(extractApiError(error, "Could not start a recommendation refresh"));
      }
      return data;
    },
    onSuccess: (data) => {
      setPollingJobId(data.jobId);
      void queryClient.invalidateQueries({ queryKey: ["recommendations", user?.id] });
    },
    onError: (err: Error) => {
      toast.error(err.message);
    },
  });

  // 1. Signed in loading skeleton (avoids flashing the signed out hero for authenticated users,
  // while signed out visitors and crawlers still get immediate SSR editorial landing HTML)
  if ((initialHasSession && authLoading) || (user && meQuery.isPending)) {
    return (
      <section className="space-y-6 py-4">
        <div className="space-y-2">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-4 w-80" />
        </div>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-6 lg:grid-cols-4 xl:grid-cols-5">
          {["s1", "s2", "s3", "s4", "s5"].map((key) => (
            <MovieCardSkeleton key={key} />
          ))}
        </div>
      </section>
    );
  }

  // 2. Profile load error
  if (user && meQuery.isError) {
    return (
      <div className="mx-auto max-w-xl py-10">
        <ErrorState
          title="Could not load your profile"
          description={meQuery.error?.message ?? "Please check your connection and try again."}
          onRetry={() => void meQuery.refetch()}
        />
      </div>
    );
  }

  // 3. Signed out editorial landing (rendered immediately on SSR and initial paint for crawlers)
  if (!user) {
    const previewMovies = previewQuery.data?.movies ?? initialPreview?.movies ?? [];
    const featuredVibes = (initialCuratedVibes?.items ?? []).slice(0, 4);
    const curatedImageBaseUrl = initialCuratedVibes?.imageBaseUrl ?? "https://image.tmdb.org/t/p/";

    return (
      <section className="space-y-12 py-6 sm:py-12">
        <div className="max-w-2xl space-y-5">
          <Badge variant="default">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Curated by your taste
          </Badge>
          <h1 className="font-display text-3xl leading-tight font-semibold tracking-tight text-ink sm:text-5xl">
            Find tonight&apos;s film with reasons that actually fit your taste.
          </h1>
          <p className="text-base leading-relaxed text-ink-secondary sm:text-lg">
            Swipe through a handful of films you love (or cannot stand), and Reel builds a
            personalized watchlist with clear, spoiler free reasons grounded in real cinema.
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Button asChild size="lg" className="min-h-11">
              <Link href="/sign-in" prefetch={false}>
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                Sign in to personalize
              </Link>
            </Button>
            <Button asChild variant="outline" size="lg" className="min-h-11">
              <Link href="/sign-up" prefetch={false}>
                Create free account
              </Link>
            </Button>
            <Button asChild variant="ghost" size="lg" className="min-h-11">
              <Link href="/vibes" prefetch={false}>
                Browse curated vibes
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
          </div>
        </div>

        {featuredVibes.length > 0 ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div className="space-y-1">
                <p className="text-xs font-medium tracking-wider text-ink-muted uppercase">
                  Curated movie vibes
                </p>
                <h2 className="font-display text-2xl font-semibold tracking-tight text-ink">
                  Start with a mood
                </h2>
              </div>
              <Link
                href="/vibes"
                prefetch={false}
                className="inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-accent underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                Browse all curated vibes
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {featuredVibes.map((vibe) => (
                <CuratedVibeCard key={vibe.id} vibe={vibe} imageBaseUrl={curatedImageBaseUrl} />
              ))}
            </div>
          </div>
        ) : null}

        {previewMovies.length > 0 ? (
          <div className="space-y-3">
            <p className="text-xs font-medium tracking-wider text-ink-muted uppercase">
              From the starter deck
            </p>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-8">
              {previewMovies.map((movie) => (
                <Link
                  key={movie.id}
                  href={`/movies/${movie.slug}`}
                  prefetch={false}
                  aria-label={`View details for ${movie.title}`}
                  className="block overflow-hidden rounded-xl border border-border-subtle bg-surface transition-colors hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <PosterImage
                    posterPath={movie.posterPath}
                    title={movie.title}
                    releaseYear={movie.releaseYear}
                  />
                </Link>
              ))}
            </div>
          </div>
        ) : null}
      </section>
    );
  }

  // 4. Signed in but awaiting redirect to /onboarding
  if (!meQuery.data?.onboardingCompletedAt) {
    return (
      <section className="space-y-4 py-8">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-40 w-full rounded-xl" />
      </section>
    );
  }

  // 5. Signed in and onboarded: personalized feed
  if (feedQuery.isPending) {
    return (
      <section className="space-y-6 py-4">
        <div className="space-y-2">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-4 w-72" />
        </div>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-6 lg:grid-cols-4 xl:grid-cols-5">
          {["f1", "f2", "f3", "f4", "f5", "f6", "f7", "f8", "f9", "f10"].map((key) => (
            <MovieCardSkeleton key={key} />
          ))}
        </div>
      </section>
    );
  }

  if (feedQuery.isError || !feedQuery.data) {
    return (
      <div className="mx-auto max-w-xl py-10">
        <ErrorState
          title="Could not load your feed"
          description={feedQuery.error?.message ?? "Please try again in a moment."}
          onRetry={() => void feedQuery.refetch()}
        />
      </div>
    );
  }

  const feed = feedQuery.data;
  const activeJob =
    pollingJobId &&
    jobQuery.data &&
    (jobQuery.data.status === "queued" || jobQuery.data.status === "running")
      ? jobQuery.data
      : feed.activeJob;
  const isRefreshing = Boolean(pollingJobId || activeJob || refreshMutation.isPending);
  const canRefresh = feed.refreshesRemainingToday > 0 && !isRefreshing;
  const allPicksCleared = feed.items.length === 0 && feed.totalGeneratedCount > 0;

  return (
    <section className="space-y-6 py-2 sm:py-4">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            Picked for you
          </h1>
          <p className="text-sm text-ink-secondary">
            Tailored recommendations grounded in your taste signals.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button asChild variant="outline" size="sm" className="min-h-10">
            <Link href="/onboarding" prefetch={false}>
              <Compass className="h-4 w-4" aria-hidden="true" />
              Swipe more films
            </Link>
          </Button>

          <Button
            type="button"
            size="sm"
            disabled={!canRefresh}
            onClick={() => refreshMutation.mutate()}
            className="min-h-10"
          >
            <RefreshCw
              className={`h-4 w-4 ${isRefreshing ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            {isRefreshing
              ? "Refreshing..."
              : `Refresh picks (${feed.refreshesRemainingToday}/${feed.dailyRefreshLimit} left)`}
          </Button>
        </div>
      </div>

      {/* Live stage progress banner */}
      {isRefreshing ? (
        <output
          aria-live="polite"
          className="flex items-center gap-3 rounded-xl border border-border-strong bg-elevated px-4 py-3 text-sm text-ink"
        >
          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-accent" aria-hidden="true" />
          <span>{getStageLabel(activeJob)}</span>
        </output>
      ) : null}

      {/* Feed grid, or empty/error states when no items yet */}
      {feed.items.length > 0 ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-6 lg:grid-cols-4 xl:grid-cols-5">
          {feed.items.map((item) => (
            <MovieCard
              key={item.id}
              title={item.movie.title}
              releaseYear={item.movie.releaseYear}
              runtimeMinutes={item.movie.runtimeMinutes}
              posterPath={item.movie.posterPath}
              reason={item.reason}
              href={`/movies/${item.movie.slug}`}
              status={item.libraryStatus}
              disabled={isMoviePending(item.movie.id)}
              onStatusChange={(nextStatus) => {
                void updateMovieStatus({
                  movieId: item.movie.id,
                  title: item.movie.title,
                  previousStatus: item.libraryStatus,
                  nextStatus,
                  showUndoToast: nextStatus === "watched" || nextStatus === "dismissed",
                });
              }}
            />
          ))}
        </div>
      ) : isRefreshing ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-6 lg:grid-cols-4 xl:grid-cols-5">
          {["l1", "l2", "l3", "l4", "l5", "l6", "l7", "l8", "l9", "l10"].map((key) => (
            <MovieCardSkeleton key={key} />
          ))}
        </div>
      ) : allPicksCleared ? (
        <div className="mx-auto max-w-xl py-8">
          <EmptyState
            icon={<Sparkles className="h-6 w-6" aria-hidden="true" />}
            title="You have worked through your current picks"
            description={
              feed.refreshesRemainingToday > 0
                ? "Refresh your feed for a fresh batch of recommendations, or head to your watchlist to pick tonight's film."
                : "You have used all daily refreshes for today. Check back tomorrow for new picks, or browse your watchlist now."
            }
            action={
              <div className="flex flex-wrap items-center justify-center gap-3">
                <Button disabled={!canRefresh} onClick={() => refreshMutation.mutate()}>
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  {feed.refreshesRemainingToday > 0
                    ? `Refresh picks (${feed.refreshesRemainingToday}/${feed.dailyRefreshLimit} left)`
                    : "Daily refresh limit reached"}
                </Button>
                <Button asChild variant="outline">
                  <Link href="/watchlist" prefetch={false}>
                    <Bookmark className="h-4 w-4" aria-hidden="true" />
                    View watchlist
                  </Link>
                </Button>
              </div>
            }
          />
        </div>
      ) : feed.latestFailedJob ? (
        <div className="mx-auto max-w-xl py-8">
          <ErrorState
            title="Could not build your feed"
            description={
              feed.latestFailedJob.errorMessage ??
              "Something went wrong while generating your recommendations."
            }
            onRetry={() => refreshMutation.mutate()}
          />
        </div>
      ) : (
        <div className="mx-auto max-w-xl py-8">
          <EmptyState
            icon={<Film className="h-6 w-6" aria-hidden="true" />}
            title="No recommendations yet"
            description="Generate your personalized movie feed based on your taste signals."
            action={
              <Button disabled={!canRefresh} onClick={() => refreshMutation.mutate()}>
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                Build my feed
              </Button>
            }
          />
        </div>
      )}
    </section>
  );
}
