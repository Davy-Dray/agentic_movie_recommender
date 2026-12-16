"use client";

import type { components } from "@movie-app/api-client";
import { type InfiniteData, useQueryClient } from "@tanstack/react-query";
import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";
import type { MovieLibraryStatus } from "@/components/movie/movie-card";
import { type AnalyticsSurface, captureEvent } from "@/lib/analytics";
import { getAuthedApiClient } from "@/lib/api";

export type LibraryStatus = components["schemas"]["LibraryMovieItemDto"]["status"];
export type LibraryMovieItem = components["schemas"]["LibraryMovieItemDto"];
export type LibraryMoviesPage = components["schemas"]["LibraryMoviesResponseDto"];
export type MovieLibraryState = components["schemas"]["MovieLibraryStateResponseDto"];
export type RecommendationsFeedData = components["schemas"]["RecommendationsFeedResponseDto"];
export type RecommendationItem = components["schemas"]["RecommendationItemDto"];
export type VibeSearchDetail = components["schemas"]["VibeSearchDetailDto"];

export const LIBRARY_QUERY_ROOT = "library";
export const LIBRARY_MOVIE_QUERY_ROOT = "library-movie";
export const VIBE_QUERY_ROOT = "vibe";

export function libraryQueryKey(
  userId: string | undefined,
  status: LibraryStatus,
  sort: "recent" | "title" | "year",
) {
  return [LIBRARY_QUERY_ROOT, userId, status, sort] as const;
}

export function libraryMovieQueryKey(userId: string | undefined, movieId: string) {
  return [LIBRARY_MOVIE_QUERY_ROOT, userId, movieId] as const;
}

function extractApiError(error: unknown, fallback: string): string {
  if (typeof error === "object" && error !== null && "message" in error) {
    return String((error as { message: unknown }).message);
  }
  return fallback;
}

function buildSuccessMessage(
  title: string,
  previousStatus: MovieLibraryStatus | null,
  nextStatus: MovieLibraryStatus | null,
): string {
  if (nextStatus === "watchlist") {
    return `Saved "${title}" to your watchlist.`;
  }
  if (nextStatus === "watched") {
    return `Marked "${title}" as watched.`;
  }
  if (nextStatus === "dismissed") {
    return `Dismissed "${title}".`;
  }
  if (previousStatus === "watchlist") {
    return `Removed "${title}" from your watchlist.`;
  }
  if (previousStatus === "watched") {
    return `Removed "${title}" from watched.`;
  }
  return `Restored "${title}".`;
}

export interface UpdateMovieStatusParams {
  movieId: string;
  title: string;
  previousStatus: MovieLibraryStatus | null;
  nextStatus: MovieLibraryStatus | null;
  showUndoToast?: boolean;
  isUndo?: boolean;
}

export function useMovieLibraryMutation(
  userId: string | undefined,
  surface: AnalyticsSurface = "feed",
) {
  const queryClient = useQueryClient();
  const pendingRef = useRef<Set<string>>(new Set());
  const [pendingMovieIds, setPendingMovieIds] = useState<ReadonlySet<string>>(() => new Set());

  const setMoviePending = useCallback((movieId: string, pending: boolean) => {
    if (pending) {
      pendingRef.current.add(movieId);
    } else {
      pendingRef.current.delete(movieId);
    }
    setPendingMovieIds(new Set(pendingRef.current));
  }, []);

  const isMoviePending = useCallback(
    (movieId: string) => pendingMovieIds.has(movieId),
    [pendingMovieIds],
  );

  const patchCachesOptimistically = useCallback(
    (
      movieId: string,
      previousStatus: MovieLibraryStatus | null,
      nextStatus: MovieLibraryStatus | null,
    ) => {
      if (!userId) {
        return;
      }

      // 1. Single movie patch on recommendations feed (never overwrites concurrent cards)
      queryClient.setQueryData<RecommendationsFeedData | undefined>(
        ["recommendations", userId],
        (prev) => {
          if (!prev) {
            return prev;
          }
          if (nextStatus === "watched" || nextStatus === "dismissed") {
            return {
              ...prev,
              items: prev.items.filter((item) => item.movie.id !== movieId),
            };
          }
          return {
            ...prev,
            items: prev.items.map((item) =>
              item.movie.id === movieId ? { ...item, libraryStatus: nextStatus } : item,
            ),
          };
        },
      );

      // 2. Single movie patch across all loaded /watchlist infinite queries
      const cachedQueries = queryClient.getQueriesData<InfiniteData<LibraryMoviesPage>>({
        queryKey: [LIBRARY_QUERY_ROOT, userId],
      });

      for (const [key, data] of cachedQueries) {
        if (!data) {
          continue;
        }
        const tabStatus = key[2] as LibraryStatus | undefined;
        if (!tabStatus) {
          continue;
        }

        const updatedPages = data.pages.map((page) => {
          const nextCounts = { ...page.counts };
          if (previousStatus) {
            nextCounts[previousStatus] = Math.max(0, nextCounts[previousStatus] - 1);
          }
          if (nextStatus) {
            nextCounts[nextStatus] = nextCounts[nextStatus] + 1;
          }

          const filteredItems =
            tabStatus !== nextStatus
              ? page.items.filter((item) => item.movie.id !== movieId)
              : page.items;

          return {
            ...page,
            counts: nextCounts,
            total: nextCounts[tabStatus],
            items: filteredItems,
          };
        });

        queryClient.setQueryData<InfiniteData<LibraryMoviesPage>>(key, {
          ...data,
          pages: updatedPages,
        });
      }

      // 3. Single movie detail state patch
      queryClient.setQueryData<MovieLibraryState | undefined>(
        libraryMovieQueryKey(userId, movieId),
        (prev) => (prev ? { ...prev, status: nextStatus } : prev),
      );

      // 4. In place status patch across any cached /vibe search detail queries
      const cachedVibes = queryClient.getQueriesData<VibeSearchDetail>({
        queryKey: [VIBE_QUERY_ROOT, userId],
      });
      for (const [key, data] of cachedVibes) {
        if (!data) {
          continue;
        }
        queryClient.setQueryData<VibeSearchDetail>(key, {
          ...data,
          items: data.items.map((item) =>
            item.movie.id === movieId ? { ...item, libraryStatus: nextStatus } : item,
          ),
        });
      }
    },
    [queryClient, userId],
  );

  const updateMovieStatus = useCallback(
    async ({
      movieId,
      title,
      previousStatus,
      nextStatus,
      showUndoToast = false,
      isUndo = false,
    }: UpdateMovieStatusParams): Promise<void> => {
      if (!userId || pendingRef.current.has(movieId)) {
        return;
      }

      setMoviePending(movieId, true);
      patchCachesOptimistically(movieId, previousStatus, nextStatus);

      try {
        const client = getAuthedApiClient();
        if (nextStatus === null) {
          const { error } = await client.DELETE("/v1/library/movies/{movieId}", {
            params: { path: { movieId } },
          });
          if (error) {
            throw new Error(extractApiError(error, "Could not update movie status"));
          }
        } else {
          const { error } = await client.PUT("/v1/library/movies/{movieId}", {
            params: { path: { movieId } },
            body: { status: nextStatus },
          });
          if (error) {
            throw new Error(extractApiError(error, "Could not update movie status"));
          }
        }

        // Release per movie lock before showing Undo so Undo is immediately clickable
        setMoviePending(movieId, false);

        if (!isUndo) {
          captureEvent("movie_library_updated", {
            action: nextStatus ?? "removed",
            surface,
          });
        }

        void queryClient.invalidateQueries({ queryKey: ["recommendations", userId] });
        void queryClient.invalidateQueries({ queryKey: [LIBRARY_QUERY_ROOT, userId] });
        void queryClient.invalidateQueries({ queryKey: libraryMovieQueryKey(userId, movieId) });
        void queryClient.invalidateQueries({ queryKey: [VIBE_QUERY_ROOT, userId] });

        const message = buildSuccessMessage(title, previousStatus, nextStatus);
        if (showUndoToast) {
          toast(message, {
            action: {
              label: "Undo",
              onClick: () => {
                void updateMovieStatus({
                  movieId,
                  title,
                  previousStatus: nextStatus,
                  nextStatus: previousStatus,
                  showUndoToast: false,
                  isUndo: true,
                });
              },
            },
          });
        } else {
          toast.success(message);
        }
      } catch (err) {
        setMoviePending(movieId, false);
        // Roll back the single movie detail state immediately before reconciling from server
        queryClient.setQueryData<MovieLibraryState | undefined>(
          libraryMovieQueryKey(userId, movieId),
          (prev) => (prev ? { ...prev, status: previousStatus } : prev),
        );
        // Roll back any cached /vibe search detail queries in place
        const cachedVibes = queryClient.getQueriesData<VibeSearchDetail>({
          queryKey: [VIBE_QUERY_ROOT, userId],
        });
        for (const [key, data] of cachedVibes) {
          if (!data) {
            continue;
          }
          queryClient.setQueryData<VibeSearchDetail>(key, {
            ...data,
            items: data.items.map((item) =>
              item.movie.id === movieId ? { ...item, libraryStatus: previousStatus } : item,
            ),
          });
        }
        // Reconcile list caches from server instead of restoring a whole list snapshot
        void queryClient.invalidateQueries({ queryKey: ["recommendations", userId] });
        void queryClient.invalidateQueries({ queryKey: [LIBRARY_QUERY_ROOT, userId] });
        void queryClient.invalidateQueries({ queryKey: libraryMovieQueryKey(userId, movieId) });
        void queryClient.invalidateQueries({ queryKey: [VIBE_QUERY_ROOT, userId] });
        toast.error(err instanceof Error ? err.message : "Could not update movie status");
      }
    },
    [patchCachesOptimistically, queryClient, setMoviePending, surface, userId],
  );

  return {
    updateMovieStatus,
    isMoviePending,
  };
}
