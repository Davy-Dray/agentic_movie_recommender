"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Heart, RotateCcw, SkipForward, Sparkles, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type PointerEvent, useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  ME_QUERY_ROOT,
  type MeProfile,
  meQueryKey,
  useSupabaseUser,
} from "@/components/auth/use-auth-session";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { PosterImage } from "@/components/movie/poster-image";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { captureEvent } from "@/lib/analytics";
import { getAuthedApiClient } from "@/lib/api";
import { cn } from "@/lib/utils";

type SwipeSentiment = "like" | "dislike" | "skip";

interface OnboardingGenre {
  id: string;
  tmdbId: number;
  name: string;
  slug: string;
}

interface OnboardingMovie {
  id: string;
  tmdbId: number;
  slug: string;
  title: string;
  releaseYear: number | null;
  runtimeMinutes: number | null;
  posterPath: string | null;
  overview: string | null;
  genres: OnboardingGenre[];
}

interface LastSwipedMovie {
  movieId: string;
  title: string;
  posterPath: string | null;
  sentiment: SwipeSentiment;
}

interface OnboardingDeckData {
  movies: OnboardingMovie[];
  nonSkipCount: number;
  totalSwiped: number;
  skippedCount: number;
  minRequired: number;
  canComplete: boolean;
  onboardingCompletedAt: string | null;
  lastSwipedMovie: LastSwipedMovie | null;
  imageBaseUrl: string;
}

const DRAG_THRESHOLD_PX = 96;

function onboardingDeckKey(userId: string | null | undefined) {
  return ["onboarding-deck", userId ?? "anonymous"] as const;
}

function formatRuntime(minutes: number | null): string | null {
  if (!minutes || minutes <= 0) {
    return null;
  }
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

function extractApiError(error: unknown, fallback: string): string {
  if (typeof error === "object" && error !== null && "message" in error) {
    return String((error as { message: unknown }).message);
  }
  return fallback;
}

export function SwipeDeck() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, loading: authLoading } = useSupabaseUser();

  const [dragOffsetX, setDragOffsetX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef<{ pointerId: number; x: number } | null>(null);
  const prefersReducedMotionRef = useRef(false);

  useEffect(() => {
    if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
      const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
      prefersReducedMotionRef.current = mq.matches;
      const onChange = (event: MediaQueryListEvent) => {
        prefersReducedMotionRef.current = event.matches;
      };
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    }
  }, []);

  const deckQuery = useQuery<OnboardingDeckData>({
    queryKey: onboardingDeckKey(user?.id),
    enabled: Boolean(user?.id),
    queryFn: async () => {
      const client = getAuthedApiClient();
      const { data, error } = await client.GET("/v1/onboarding/deck");
      if (error || !data) {
        throw new Error(extractApiError(error, "Could not load your starter deck"));
      }
      return data as OnboardingDeckData;
    },
  });

  const swipeMutation = useMutation({
    mutationFn: async (input: { movie: OnboardingMovie; sentiment: SwipeSentiment }) => {
      const client = getAuthedApiClient();
      const { data, error } = await client.POST("/v1/onboarding/swipes", {
        body: { movieId: input.movie.id, sentiment: input.sentiment },
      });
      if (error || !data) {
        throw new Error(extractApiError(error, "Could not save your swipe"));
      }
      return { response: data, movie: input.movie, sentiment: input.sentiment };
    },
    onSuccess: ({ response, movie, sentiment }) => {
      queryClient.setQueryData<OnboardingDeckData>(onboardingDeckKey(user?.id), (prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          movies: prev.movies.filter((m) => m.id !== movie.id),
          nonSkipCount: response.nonSkipCount,
          totalSwiped: response.totalSwiped,
          skippedCount: response.skippedCount,
          canComplete: response.canComplete,
          lastSwipedMovie: {
            movieId: movie.id,
            title: movie.title,
            posterPath: movie.posterPath,
            sentiment,
          },
        };
      });
    },
    onError: (err: Error) => {
      toast.error(err.message);
    },
  });

  const undoMutation = useMutation({
    mutationFn: async (movieId: string) => {
      const client = getAuthedApiClient();
      const { data, error } = await client.DELETE("/v1/onboarding/swipes/{movieId}", {
        params: { path: { movieId } },
      });
      if (error || !data) {
        throw new Error(extractApiError(error, "Could not undo your last swipe"));
      }
      return data;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: onboardingDeckKey(user?.id) });
    },
    onError: (err: Error) => {
      toast.error(err.message);
    },
  });

  const resetSkipsMutation = useMutation({
    mutationFn: async () => {
      const client = getAuthedApiClient();
      const { data, error } = await client.POST("/v1/onboarding/swipes/reset-skips");
      if (error || !data) {
        throw new Error(extractApiError(error, "Could not reset skipped films"));
      }
      return data;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: onboardingDeckKey(user?.id) });
    },
    onError: (err: Error) => {
      toast.error(err.message);
    },
  });

  const completeMutation = useMutation({
    mutationFn: async () => {
      const client = getAuthedApiClient();
      const { data, error } = await client.POST("/v1/onboarding/complete");
      if (error || !data) {
        throw new Error(extractApiError(error, "Could not start building your feed"));
      }
      return data;
    },
    onSuccess: async (data) => {
      captureEvent("onboarding_completed", {
        source: "swipe",
        swipeCount: deckQuery.data?.nonSkipCount ?? 0,
      });
      queryClient.setQueryData<MeProfile | undefined>(meQueryKey(user?.id), (prev) =>
        prev
          ? {
              ...prev,
              onboardingCompletedAt: data.onboardingCompletedAt,
            }
          : prev,
      );
      await queryClient.invalidateQueries({ queryKey: ME_QUERY_ROOT });
      await queryClient.invalidateQueries({ queryKey: ["recommendations", user?.id] });
      router.push("/");
    },
    onError: (err: Error) => {
      toast.error(err.message);
    },
  });

  const deck = deckQuery.data;
  const currentMovie = deck?.movies[0] ?? null;
  const isBusy =
    swipeMutation.isPending ||
    undoMutation.isPending ||
    resetSkipsMutation.isPending ||
    completeMutation.isPending;

  const triggerSwipe = useCallback(
    (sentiment: SwipeSentiment) => {
      if (!currentMovie || isBusy) {
        return;
      }
      setDragOffsetX(0);
      setIsDragging(false);
      swipeMutation.mutate({ movie: currentMovie, sentiment });
    },
    [currentMovie, isBusy, swipeMutation],
  );

  const triggerUndo = useCallback(() => {
    if (!deck?.lastSwipedMovie || isBusy) {
      return;
    }
    undoMutation.mutate(deck.lastSwipedMovie.movieId);
  }, [deck?.lastSwipedMovie, isBusy, undoMutation]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }

      if (event.key === "ArrowLeft") {
        event.preventDefault();
        triggerSwipe("dislike");
      } else if (event.key === "ArrowDown") {
        event.preventDefault();
        triggerSwipe("skip");
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        triggerSwipe("like");
      } else if (event.key === "Backspace" || event.key.toLowerCase() === "z") {
        event.preventDefault();
        triggerUndo();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [triggerSwipe, triggerUndo]);

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!currentMovie || isBusy || event.button !== 0) {
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    dragStartRef.current = { pointerId: event.pointerId, x: event.clientX };
    setIsDragging(true);
    setDragOffsetX(0);
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current || dragStartRef.current.pointerId !== event.pointerId) {
      return;
    }
    setDragOffsetX(event.clientX - dragStartRef.current.x);
  };

  const finishPointerDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current || dragStartRef.current.pointerId !== event.pointerId) {
      return;
    }
    const deltaX = event.clientX - dragStartRef.current.x;
    dragStartRef.current = null;
    setIsDragging(false);

    if (deltaX >= DRAG_THRESHOLD_PX) {
      triggerSwipe("like");
    } else if (deltaX <= -DRAG_THRESHOLD_PX) {
      triggerSwipe("dislike");
    } else {
      setDragOffsetX(0);
    }
  };

  if (authLoading || deckQuery.isPending) {
    return (
      <div className="mx-auto flex max-w-md flex-col gap-4 py-4">
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-2 w-full rounded-full" />
        <Skeleton className="aspect-[2/3] max-h-[420px] w-full rounded-xl" />
        <div className="grid grid-cols-3 gap-3">
          <Skeleton className="h-12 w-full rounded-lg" />
          <Skeleton className="h-12 w-full rounded-lg" />
          <Skeleton className="h-12 w-full rounded-lg" />
        </div>
      </div>
    );
  }

  if (deckQuery.isError || !deck) {
    return (
      <div className="mx-auto max-w-md py-8">
        <ErrorState
          title="Could not load starter deck"
          description={deckQuery.error?.message ?? "Please try again in a moment."}
          onRetry={() => void deckQuery.refetch()}
        />
      </div>
    );
  }

  const progressRatio = Math.min(1, deck.nonSkipCount / deck.minRequired);
  const remainingNeeded = Math.max(0, deck.minRequired - deck.nonSkipCount);
  const dragCue =
    dragOffsetX >= DRAG_THRESHOLD_PX * 0.5
      ? "like"
      : dragOffsetX <= -DRAG_THRESHOLD_PX * 0.5
        ? "dislike"
        : null;
  const cardTransform =
    prefersReducedMotionRef.current || dragOffsetX === 0
      ? undefined
      : `translateX(${dragOffsetX}px) rotate(${Math.max(-10, Math.min(10, dragOffsetX / 24))}deg)`;

  return (
    <section className="mx-auto flex max-w-md flex-col gap-4 py-2 sm:py-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-ink">
            Seed your taste
          </h1>
          <p className="text-sm text-ink-secondary">
            {deck.canComplete
              ? "Feed unlocked. Keep swiping to sharpen your picks, or build your feed now."
              : `Rate ${remainingNeeded} more ${remainingNeeded === 1 ? "film" : "films"} (Like or Dislike) to unlock your feed.`}
          </p>
        </div>
        {deck.onboardingCompletedAt ? (
          <Button asChild variant="ghost" size="sm">
            <Link href="/" prefetch={false}>
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back to feed
            </Link>
          </Button>
        ) : null}
      </div>

      {/* Progress bar */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs text-ink-muted">
          <span>
            {Math.min(deck.nonSkipCount, deck.minRequired)} of {deck.minRequired} picks
          </span>
          <span>{deck.totalSwiped} swiped</span>
        </div>
        <div
          role="progressbar"
          aria-label="Onboarding taste progress"
          aria-valuemin={0}
          aria-valuemax={deck.minRequired}
          aria-valuenow={Math.min(deck.nonSkipCount, deck.minRequired)}
          className="h-2 w-full overflow-hidden rounded-full bg-elevated"
        >
          <div
            className="h-full rounded-full bg-accent transition-all duration-300"
            style={{ width: `${Math.round(progressRatio * 100)}%` }}
          />
        </div>
      </div>

      {/* Swipe Card or Empty Deck Recovery */}
      {currentMovie ? (
        <div
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishPointerDrag}
          onPointerCancel={finishPointerDrag}
          style={{ transform: cardTransform, touchAction: "pan-y" }}
          className={cn(
            "relative flex cursor-grab flex-col overflow-hidden rounded-xl border border-border-subtle bg-surface shadow-lg select-none active:cursor-grabbing",
            !isDragging && "transition-transform duration-200",
          )}
        >
          <div className="relative mx-auto w-full max-w-[260px] pt-3 sm:max-w-[280px]">
            <PosterImage
              posterPath={currentMovie.posterPath}
              title={currentMovie.title}
              releaseYear={currentMovie.releaseYear}
              className="rounded-lg"
            />

            {dragCue === "like" ? (
              <div className="pointer-events-none absolute top-6 left-4 rounded-full border border-positive bg-canvas/90 px-3 py-1 text-xs font-semibold tracking-wide text-positive uppercase">
                Like
              </div>
            ) : null}
            {dragCue === "dislike" ? (
              <div className="pointer-events-none absolute top-6 right-4 rounded-full border border-danger bg-canvas/90 px-3 py-1 text-xs font-semibold tracking-wide text-danger uppercase">
                Dislike
              </div>
            ) : null}
          </div>

          <div className="space-y-2 p-4">
            <div className="space-y-0.5">
              <h2 className="font-display text-xl leading-snug font-semibold text-ink">
                {currentMovie.title}
              </h2>
              <p className="text-xs text-ink-muted">
                {[currentMovie.releaseYear, formatRuntime(currentMovie.runtimeMinutes)]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>

            {currentMovie.genres.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {currentMovie.genres.slice(0, 3).map((genre) => (
                  <Badge key={genre.id} variant="secondary">
                    {genre.name}
                  </Badge>
                ))}
              </div>
            ) : null}

            {currentMovie.overview ? (
              <p className="line-clamp-3 text-sm leading-relaxed text-ink-secondary">
                {currentMovie.overview}
              </p>
            ) : null}
          </div>
        </div>
      ) : (
        <EmptyState
          title={
            deck.canComplete
              ? "You have swiped the entire starter deck!"
              : "No unswiped starter films left"
          }
          description={
            deck.canComplete
              ? "You have plenty of taste signals ready. Build your personalized recommendation feed now."
              : deck.skippedCount > 0
                ? "Review the films you skipped so you can mark at least 5 as Like or Dislike."
                : "Seed the local movie catalog first, then reload this page."
          }
          action={
            !deck.canComplete && deck.skippedCount > 0 ? (
              <Button
                onClick={() => resetSkipsMutation.mutate()}
                disabled={resetSkipsMutation.isPending}
              >
                Review skipped films ({deck.skippedCount})
              </Button>
            ) : undefined
          }
        />
      )}

      {/* Accessible Swipe Action Bar */}
      {currentMovie ? (
        <div className="grid grid-cols-3 gap-2.5">
          <Button
            type="button"
            variant="outline"
            disabled={isBusy}
            aria-label={`Dislike ${currentMovie.title}`}
            onClick={() => triggerSwipe("dislike")}
            className="min-h-11 border-border-strong text-danger hover:bg-elevated"
          >
            <X className="h-4 w-4" aria-hidden="true" />
            Dislike
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={isBusy}
            aria-label={`Skip ${currentMovie.title}`}
            onClick={() => triggerSwipe("skip")}
            className="min-h-11 text-ink-secondary"
          >
            <SkipForward className="h-4 w-4" aria-hidden="true" />
            Skip
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={isBusy}
            aria-label={`Like ${currentMovie.title}`}
            onClick={() => triggerSwipe("like")}
            className="min-h-11 border-border-strong text-positive hover:bg-elevated"
          >
            <Heart className="h-4 w-4" aria-hidden="true" />
            Like
          </Button>
        </div>
      ) : null}

      {/* Undo + Build my feed footer */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={!deck.lastSwipedMovie || isBusy}
          onClick={triggerUndo}
          className="min-h-11 justify-center sm:justify-start"
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          {deck.lastSwipedMovie ? `Undo "${deck.lastSwipedMovie.title}"` : "Undo last swipe"}
        </Button>

        <Button
          type="button"
          disabled={!deck.canComplete || isBusy}
          onClick={() => completeMutation.mutate()}
          className="min-h-11 w-full sm:w-auto"
        >
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          {completeMutation.isPending ? "Starting your feed..." : "Build my feed"}
        </Button>
      </div>

      <p className="hidden text-center text-xs text-ink-muted md:block">
        Shortcuts: Left arrow to Dislike, Down arrow to Skip, Right arrow to Like, Z to Undo.
      </p>
    </section>
  );
}
