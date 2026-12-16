"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import { Bookmark, CheckCircle2, Compass, EyeOff, Loader2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useSupabaseUser } from "@/components/auth/use-auth-session";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import {
  type LibraryMovieItem,
  type LibraryMoviesPage,
  type LibraryStatus,
  libraryQueryKey,
  useMovieLibraryMutation,
} from "@/components/library/use-movie-library-mutation";
import { MovieCard, MovieCardSkeleton } from "@/components/movie/movie-card";
import { ShareLinkDialog } from "@/components/shares/share-link-dialog";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getAuthedApiClient } from "@/lib/api";

type LibrarySort = "recent" | "title" | "year";

const PAGE_LIMIT = 24;

function extractApiError(error: unknown, fallback: string): string {
  if (typeof error === "object" && error !== null && "message" in error) {
    return String((error as { message: unknown }).message);
  }
  return fallback;
}

const EMPTY_STATES: Record<
  LibraryStatus,
  { title: string; description: string; ctaLabel: string }
> = {
  watchlist: {
    title: "Your watchlist is empty",
    description:
      "Save picks from your recommendation feed so you always have something great lined up for tonight.",
    ctaLabel: "Browse your feed",
  },
  watched: {
    title: "No watched films yet",
    description:
      "Mark films you have already seen on your feed, or import your Letterboxd ratings from Account settings.",
    ctaLabel: "Browse your feed",
  },
  dismissed: {
    title: "No dismissed films",
    description:
      "Films you hide as not interested appear here so you can restore them to your recommendations anytime.",
    ctaLabel: "Browse your feed",
  },
};

function EmptyTabIcon({ status }: { status: LibraryStatus }) {
  if (status === "watchlist") {
    return <Bookmark className="h-6 w-6" aria-hidden="true" />;
  }
  if (status === "watched") {
    return <CheckCircle2 className="h-6 w-6" aria-hidden="true" />;
  }
  return <EyeOff className="h-6 w-6" aria-hidden="true" />;
}

export function WatchlistView() {
  const { user, loading: authLoading } = useSupabaseUser();
  const [activeTab, setActiveTab] = useState<LibraryStatus>("watchlist");
  const [sort, setSort] = useState<LibrarySort>("recent");
  const { updateMovieStatus, isMoviePending } = useMovieLibraryMutation(user?.id, "watchlist");

  const listQuery = useInfiniteQuery<LibraryMoviesPage>({
    queryKey: libraryQueryKey(user?.id, activeTab, sort),
    enabled: Boolean(user?.id),
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const offset = typeof pageParam === "number" ? pageParam : 0;
      const client = getAuthedApiClient();
      const { data, error } = await client.GET("/v1/library/movies", {
        params: {
          query: {
            status: activeTab,
            sort,
            limit: PAGE_LIMIT,
            offset,
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiError(error, "Could not load your movie library"));
      }
      return data;
    },
    getNextPageParam: (lastPage, allPages) => {
      const seen = new Set<string>();
      for (const page of allPages) {
        for (const item of page.items) {
          seen.add(item.movie.id);
        }
      }
      return seen.size < lastPage.total ? seen.size : undefined;
    },
  });

  // Deduplicate items across pages by movie.id so offset shifts never duplicate keys
  const dedupedItems = useMemo<LibraryMovieItem[]>(() => {
    const pages = listQuery.data?.pages ?? [];
    const seen = new Set<string>();
    const items: LibraryMovieItem[] = [];
    for (const page of pages) {
      for (const item of page.items) {
        if (!seen.has(item.movie.id)) {
          seen.add(item.movie.id);
          items.push(item);
        }
      }
    }
    return items;
  }, [listQuery.data?.pages]);

  const latestPage = listQuery.data?.pages[listQuery.data.pages.length - 1];
  const counts = latestPage?.counts ?? { watchlist: 0, watched: 0, dismissed: 0 };
  const activeTotal = counts[activeTab];

  // If optimistic removal empties loaded items while more exist on the server, refetch
  useEffect(() => {
    if (
      !listQuery.isPending &&
      !listQuery.isFetching &&
      dedupedItems.length === 0 &&
      activeTotal > 0
    ) {
      void listQuery.refetch();
    }
  }, [activeTotal, dedupedItems.length, listQuery]);

  if (authLoading) {
    return (
      <section className="space-y-6 py-2 sm:py-4">
        <div className="space-y-2">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-4 w-72" />
        </div>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-6 lg:grid-cols-4 xl:grid-cols-5">
          {["w1", "w2", "w3", "w4", "w5"].map((key) => (
            <MovieCardSkeleton key={key} />
          ))}
        </div>
      </section>
    );
  }

  const emptyCopy = EMPTY_STATES[activeTab];
  const remainingCount = Math.max(0, activeTotal - dedupedItems.length);

  return (
    <section className="space-y-6 py-2 sm:py-4">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            Your library
          </h1>
          <p className="text-sm text-ink-secondary">
            Manage films saved to your watchlist, track what you have seen, or restore dismissed
            picks.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {activeTab === "watchlist" ? (
            <ShareLinkDialog
              targetType="watchlist"
              defaultTitle="My Watchlist"
              triggerLabel="Share watchlist"
              disabled={counts.watchlist === 0 || listQuery.isPending || listQuery.isError}
            />
          ) : null}
          <label htmlFor="watchlist-sort" className="text-xs font-medium text-ink-muted">
            Sort by
          </label>
          <select
            id="watchlist-sort"
            value={sort}
            onChange={(event) => setSort(event.target.value as LibrarySort)}
            className="min-h-11 rounded-lg border border-border-strong bg-surface px-3 text-sm text-ink transition-colors hover:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <option value="recent">Recently added</option>
            <option value="title">Title A to Z</option>
            <option value="year">Release year</option>
          </select>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={(value) => setActiveTab(value as LibraryStatus)}>
        <TabsList
          aria-label="Library lists"
          className="grid w-full grid-cols-3 sm:inline-flex sm:w-auto"
        >
          <TabsTrigger value="watchlist" className="gap-1.5 px-2 text-xs sm:px-3.5 sm:text-sm">
            <span>Watchlist</span>
            <span className="rounded-full bg-canvas/70 px-1.5 py-0.5 text-[11px] tabular-nums text-ink-muted">
              {counts.watchlist}
            </span>
          </TabsTrigger>
          <TabsTrigger value="watched" className="gap-1.5 px-2 text-xs sm:px-3.5 sm:text-sm">
            <span>Watched</span>
            <span className="rounded-full bg-canvas/70 px-1.5 py-0.5 text-[11px] tabular-nums text-ink-muted">
              {counts.watched}
            </span>
          </TabsTrigger>
          <TabsTrigger value="dismissed" className="gap-1.5 px-2 text-xs sm:px-3.5 sm:text-sm">
            <span>Dismissed</span>
            <span className="rounded-full bg-canvas/70 px-1.5 py-0.5 text-[11px] tabular-nums text-ink-muted">
              {counts.dismissed}
            </span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value={activeTab} className="mt-6">
          {listQuery.isPending ? (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-6 lg:grid-cols-4 xl:grid-cols-5">
              {["l1", "l2", "l3", "l4", "l5", "l6", "l7", "l8"].map((key) => (
                <MovieCardSkeleton key={key} />
              ))}
            </div>
          ) : listQuery.isError ? (
            <div className="mx-auto max-w-xl py-8">
              <ErrorState
                title="Could not load this list"
                description={listQuery.error?.message ?? "Please try again in a moment."}
                onRetry={() => void listQuery.refetch()}
              />
            </div>
          ) : dedupedItems.length === 0 && activeTotal === 0 ? (
            <div className="mx-auto max-w-xl py-8">
              <EmptyState
                icon={<EmptyTabIcon status={activeTab} />}
                title={emptyCopy.title}
                description={emptyCopy.description}
                action={
                  <Button asChild>
                    <Link href="/" prefetch={false}>
                      <Compass className="h-4 w-4" aria-hidden="true" />
                      {emptyCopy.ctaLabel}
                    </Link>
                  </Button>
                }
              />
            </div>
          ) : dedupedItems.length === 0 ? (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-6 lg:grid-cols-4 xl:grid-cols-5">
              {["r1", "r2", "r3", "r4"].map((key) => (
                <MovieCardSkeleton key={key} />
              ))}
            </div>
          ) : (
            <div className="space-y-8">
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-6 lg:grid-cols-4 xl:grid-cols-5">
                {dedupedItems.map((item) => (
                  <MovieCard
                    key={item.movie.id}
                    title={item.movie.title}
                    releaseYear={item.movie.releaseYear}
                    runtimeMinutes={item.movie.runtimeMinutes}
                    posterPath={item.movie.posterPath}
                    reason={null}
                    href={`/movies/${item.movie.slug}`}
                    status={item.status}
                    disabled={isMoviePending(item.movie.id)}
                    onStatusChange={(nextStatus) => {
                      void updateMovieStatus({
                        movieId: item.movie.id,
                        title: item.movie.title,
                        previousStatus: item.status,
                        nextStatus,
                        showUndoToast: true,
                      });
                    }}
                  />
                ))}
              </div>

              {listQuery.hasNextPage ? (
                <div className="flex justify-center pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={listQuery.isFetchingNextPage}
                    onClick={() => void listQuery.fetchNextPage()}
                    className="min-h-11 px-6"
                  >
                    {listQuery.isFetchingNextPage ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        Loading more...
                      </>
                    ) : (
                      `Load more (${remainingCount} remaining)`
                    )}
                  </Button>
                </div>
              ) : null}
            </div>
          )}
        </TabsContent>
      </Tabs>
    </section>
  );
}
