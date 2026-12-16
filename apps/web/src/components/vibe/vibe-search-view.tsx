"use client";

import type { components } from "@movie-app/api-client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Clock, Eye, Loader2, Search, Sparkles } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { toast } from "sonner";
import { useSupabaseUser } from "@/components/auth/use-auth-session";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import {
  useMovieLibraryMutation,
  VIBE_QUERY_ROOT,
  type VibeSearchDetail,
} from "@/components/library/use-movie-library-mutation";
import { MovieCard, MovieCardSkeleton } from "@/components/movie/movie-card";
import { ShareLinkDialog } from "@/components/shares/share-link-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { captureEvent } from "@/lib/analytics";
import { getAuthedApiClient } from "@/lib/api";

type VibeHistoryResponse = components["schemas"]["VibeHistoryResponseDto"];

interface ApiError extends Error {
  code?: string;
  statusCode?: number;
}

const STARTER_VIBES = [
  "Rainy night neo noir in Tokyo",
  "Cozy autumn mysteries with zero gore",
  "Smart heist thrillers with twist endings",
  "Sun drenched European summer romance",
  "Lonely space sci-fi with philosophical stakes",
  "Found family road trips that feel bittersweet",
] as const;

const LOADING_STAGES = [
  "Reading the mood...",
  "Curating matching films...",
  "Checking catalog and posters...",
] as const;

const MAX_PROMPT_LENGTH = 300;
const MIN_PROMPT_LENGTH = 3;

function makeApiError(error: unknown, fallback: string, statusCode?: number): ApiError {
  const message =
    typeof error === "object" && error !== null && "message" in error
      ? String((error as { message: unknown }).message)
      : fallback;
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? String((error as { code: unknown }).code)
      : undefined;
  const err = new Error(message) as ApiError;
  err.code = code;
  err.statusCode = statusCode;
  return err;
}

export interface VibeSearchViewProps {
  initialPrompt?: string;
}

export function VibeSearchView({ initialPrompt = "" }: VibeSearchViewProps) {
  const queryClient = useQueryClient();
  const { user, loading: authLoading } = useSupabaseUser();
  const { updateMovieStatus, isMoviePending } = useMovieLibraryMutation(user?.id, "vibe");

  const [prompt, setPrompt] = useState(initialPrompt);
  const [excludeSeen, setExcludeSeen] = useState(true);
  const [activeSearchId, setActiveSearchId] = useState<string | null>(null);
  const [loadingStageIndex, setLoadingStageIndex] = useState(0);

  const historyQuery = useQuery<VibeHistoryResponse, ApiError>({
    queryKey: ["vibe-history", user?.id],
    enabled: Boolean(user?.id),
    queryFn: async () => {
      const client = getAuthedApiClient();
      const { data, error, response } = await client.GET("/v1/vibes/history", {
        params: { query: { limit: 10 } },
      });
      if (error || !data) {
        throw makeApiError(error, "Could not load your recent vibes", response?.status);
      }
      return data;
    },
  });

  const activeSearchQuery = useQuery<VibeSearchDetail, ApiError>({
    queryKey: [VIBE_QUERY_ROOT, user?.id, activeSearchId],
    enabled: Boolean(user?.id && activeSearchId),
    queryFn: async () => {
      const client = getAuthedApiClient();
      const { data, error, response } = await client.GET("/v1/vibes/{id}", {
        params: { path: { id: activeSearchId as string } },
      });
      if (error || !data) {
        throw makeApiError(error, "Could not load that vibe search", response?.status);
      }
      return data;
    },
  });

  const searchMutation = useMutation<
    VibeSearchDetail,
    ApiError,
    { prompt: string; excludeSeen: boolean; usedStarterChip: boolean }
  >({
    mutationFn: async (vars) => {
      const client = getAuthedApiClient();
      const { data, error, response } = await client.POST("/v1/vibes/search", {
        body: { prompt: vars.prompt, excludeSeen: vars.excludeSeen },
      });
      if (error || !data) {
        throw makeApiError(error, "Could not run vibe search right now", response?.status);
      }
      return data;
    },
    onSuccess: (data, vars) => {
      captureEvent("vibe_search_submitted", {
        usedStarterChip: vars.usedStarterChip,
        excludeSeen: vars.excludeSeen,
        resultCount: data.items.length,
      });
      setActiveSearchId(data.id);
      queryClient.setQueryData<VibeSearchDetail>([VIBE_QUERY_ROOT, user?.id, data.id], data);
      void queryClient.invalidateQueries({ queryKey: ["vibe-history", user?.id] });
    },
    onError: (err) => {
      if (err.code === "VIBE_QUOTA_EXCEEDED") {
        toast.error("You have used all 10 new vibe searches for today.");
      } else if (err.code === "VIBE_SEARCH_IN_PROGRESS") {
        toast.error("Another vibe search is already running. Please wait a second.");
      } else if (err.statusCode === 429) {
        toast.error("Too many requests. Please pause a moment and try again.");
      } else {
        toast.error(err.message);
      }
    },
  });

  // Cycle staged loading copy every 1.5s while a vibe search is running
  useEffect(() => {
    if (!searchMutation.isPending) {
      setLoadingStageIndex(0);
      return;
    }
    const timer = setInterval(() => {
      setLoadingStageIndex((prev) => (prev + 1) % LOADING_STAGES.length);
    }, 1_500);
    return () => clearInterval(timer);
  }, [searchMutation.isPending]);

  const runSearch = (rawPrompt: string, nextExcludeSeen: boolean, usedStarterChip = false) => {
    const trimmed = rawPrompt.trim();
    if (trimmed.length < MIN_PROMPT_LENGTH) {
      toast.error(`Describe your vibe in at least ${MIN_PROMPT_LENGTH} characters.`);
      return;
    }
    searchMutation.mutate({ prompt: trimmed, excludeSeen: nextExcludeSeen, usedStarterChip });
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    runSearch(prompt, excludeSeen, false);
  };

  const handleStarterChip = (chip: string) => {
    setPrompt(chip);
    runSearch(chip, excludeSeen, true);
  };

  const handleShowWatchedToo = () => {
    const targetPrompt = activeSearch?.prompt ?? prompt;
    setExcludeSeen(false);
    runSearch(targetPrompt, false, false);
  };

  if (authLoading) {
    return (
      <section className="space-y-6 py-4">
        <Skeleton className="h-9 w-64" />
        <Skeleton className="h-32 w-full rounded-2xl" />
      </section>
    );
  }

  const activeSearch = activeSearchQuery.data ?? searchMutation.data ?? null;
  const remainingToday =
    activeSearch?.searchesRemainingToday ?? historyQuery.data?.searchesRemainingToday ?? 10;
  const dailyLimit = activeSearch?.dailySearchLimit ?? historyQuery.data?.dailySearchLimit ?? 10;
  const trimmedLength = prompt.trim().length;
  const canSubmit =
    !searchMutation.isPending &&
    trimmedLength >= MIN_PROMPT_LENGTH &&
    trimmedLength <= MAX_PROMPT_LENGTH;

  return (
    <section className="space-y-8 py-2 sm:py-4">
      {/* Header & quota badge */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            Search by vibe
          </h1>
          <p className="text-sm text-ink-secondary">
            Describe a mood, setting, or feeling in plain words and Reel will curate matching films.
          </p>
        </div>

        <Badge variant="outline" className="w-fit tabular-nums">
          <Sparkles className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
          {remainingToday}/{dailyLimit} new AI searches left today
        </Badge>
      </div>

      {/* Editorial prompt form */}
      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-2xl border border-border-subtle bg-surface p-4 sm:p-6"
      >
        <div className="space-y-2">
          <label htmlFor="vibe-prompt" className="text-sm font-medium text-ink">
            What kind of movie night are you in the mood for?
          </label>
          <textarea
            id="vibe-prompt"
            rows={2}
            maxLength={MAX_PROMPT_LENGTH}
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            placeholder="e.g. Rainy night neo noir in Tokyo, slow burn tension, neon reflections..."
            className="w-full resize-none rounded-xl border border-border-strong bg-canvas px-4 py-3 text-sm text-ink placeholder:text-ink-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:text-base"
          />
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
            <span>
              {remainingToday === 0
                ? "Daily new AI limit reached, cached prompts and starter vibes still work."
                : "Describe atmosphere, pacing, era, or films you want a similar feeling to."}
            </span>
            <span className="tabular-nums">
              {prompt.length}/{MAX_PROMPT_LENGTH}
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <label className="inline-flex min-h-11 cursor-pointer items-center gap-2.5 text-sm text-ink-secondary select-none">
            <input
              type="checkbox"
              checked={excludeSeen}
              onChange={(event) => setExcludeSeen(event.target.checked)}
              className="h-4 w-4 rounded border-border-strong accent-accent"
            />
            <span>Hide movies I have watched or dismissed</span>
          </label>

          <Button type="submit" disabled={!canSubmit} className="min-h-11 px-6">
            {searchMutation.isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Searching...
              </>
            ) : (
              <>
                <Search className="h-4 w-4" aria-hidden="true" />
                Find matching films
              </>
            )}
          </Button>
        </div>

        {/* Starter vibe chips */}
        <div className="space-y-2 border-t border-border-subtle pt-4">
          <p className="text-xs font-medium tracking-wider text-ink-muted uppercase">
            Try a starter vibe
          </p>
          <div className="flex flex-wrap gap-2">
            {STARTER_VIBES.map((chip) => (
              <button
                key={chip}
                type="button"
                disabled={searchMutation.isPending}
                onClick={() => handleStarterChip(chip)}
                className="min-h-9 cursor-pointer rounded-full border border-border-subtle bg-elevated px-3.5 py-1.5 text-xs font-medium text-ink-secondary transition-colors hover:border-accent hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:pointer-events-none disabled:opacity-50"
              >
                {chip}
              </button>
            ))}
          </div>
        </div>
      </form>

      {/* Staged loading state */}
      {searchMutation.isPending ? (
        <div className="space-y-5">
          <output
            aria-live="polite"
            className="flex items-center gap-3 rounded-xl border border-border-strong bg-elevated px-4 py-3 text-sm text-ink"
          >
            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-accent" aria-hidden="true" />
            <span>{LOADING_STAGES[loadingStageIndex] ?? LOADING_STAGES[0]}</span>
          </output>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-6 lg:grid-cols-4 xl:grid-cols-5">
            {["v1", "v2", "v3", "v4", "v5"].map((key) => (
              <MovieCardSkeleton key={key} />
            ))}
          </div>
        </div>
      ) : searchMutation.isError && !activeSearch ? (
        <div className="mx-auto max-w-xl py-4">
          <ErrorState
            title={
              searchMutation.error.code === "VIBE_QUOTA_EXCEEDED"
                ? "Daily vibe search limit reached"
                : "Could not complete your vibe search"
            }
            description={searchMutation.error.message}
            onRetry={
              searchMutation.error.code === "VIBE_QUOTA_EXCEEDED"
                ? undefined
                : () => runSearch(prompt, excludeSeen)
            }
          />
        </div>
      ) : activeSearchQuery.isPending && activeSearchId ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-6 lg:grid-cols-4 xl:grid-cols-5">
          {["r1", "r2", "r3", "r4", "r5"].map((key) => (
            <MovieCardSkeleton key={key} />
          ))}
        </div>
      ) : activeSearch ? (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-0.5">
              <h2 className="font-display text-xl font-semibold text-ink">
                &ldquo;{activeSearch.prompt}&rdquo;
              </h2>
              <p className="text-xs text-ink-muted">
                {activeSearch.items.length}{" "}
                {activeSearch.items.length === 1 ? "matching film" : "matching films"}
                {activeSearch.filteredOutCount > 0
                  ? ` · ${activeSearch.filteredOutCount} already seen hidden`
                  : ""}
                {activeSearch.cached ? " · Instant cache hit" : ""}
              </p>
            </div>
            {activeSearch.items.length > 0 ? (
              <ShareLinkDialog
                targetType="vibe_search"
                vibeSearchId={activeSearch.id}
                defaultTitle={activeSearch.prompt}
                triggerLabel="Share vibe"
              />
            ) : null}
          </div>

          {activeSearch.items.length > 0 ? (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-6 lg:grid-cols-4 xl:grid-cols-5">
              {activeSearch.items.map((item) => (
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
                      showUndoToast: true,
                    });
                  }}
                />
              ))}
            </div>
          ) : activeSearch.filteredOutCount > 0 ? (
            <div className="mx-auto max-w-xl py-6">
              <EmptyState
                icon={<Eye className="h-6 w-6" aria-hidden="true" />}
                title="You have already seen all picks for this vibe"
                description={`We hid ${activeSearch.filteredOutCount} films you previously marked watched or dismissed.`}
                action={
                  <Button type="button" onClick={handleShowWatchedToo}>
                    Show watched films too
                  </Button>
                }
              />
            </div>
          ) : (
            <div className="mx-auto max-w-xl py-6">
              <EmptyState
                icon={<Sparkles className="h-6 w-6" aria-hidden="true" />}
                title="No movies matched that vibe"
                description="Try describing the mood, setting, or era in a different way."
              />
            </div>
          )}
        </div>
      ) : null}

      {/* Recent vibes history strip */}
      {historyQuery.data && historyQuery.data.searches.length > 0 ? (
        <div className="space-y-3 border-t border-border-subtle pt-6">
          <div className="flex items-center gap-2 text-xs font-medium tracking-wider text-ink-muted uppercase">
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Recent vibes</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {historyQuery.data.searches.map((entry) => {
              const isSelected = entry.id === activeSearchId;
              return (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => {
                    setPrompt(entry.prompt);
                    setActiveSearchId(entry.id);
                  }}
                  className={`inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border px-3.5 py-2 text-left text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                    isSelected
                      ? "border-accent bg-elevated text-accent"
                      : "border-border-subtle bg-surface text-ink-secondary hover:border-border-strong hover:text-ink"
                  }`}
                >
                  <span className="max-w-[240px] truncate">{entry.prompt}</span>
                  <span className="rounded-full bg-canvas/80 px-1.5 py-0.5 text-[11px] tabular-nums text-ink-muted">
                    {entry.resultCount}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
    </section>
  );
}
