"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bookmark, Copy, ExternalLink, Link2, Loader2, Sparkles, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useSupabaseUser } from "@/components/auth/use-auth-session";
import { ErrorState } from "@/components/feedback/error-state";
import { type ShareLinksList, sharesQueryKey } from "@/components/shares/share-link-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { getAuthedApiClient } from "@/lib/api";

function extractApiError(error: unknown, fallback: string): string {
  if (typeof error === "object" && error !== null && "message" in error) {
    return String((error as { message: unknown }).message);
  }
  return fallback;
}

export function SharedLinksCard() {
  const queryClient = useQueryClient();
  const { user } = useSupabaseUser();

  const sharesQuery = useQuery<ShareLinksList>({
    queryKey: sharesQueryKey(user?.id),
    enabled: Boolean(user?.id),
    queryFn: async () => {
      const client = getAuthedApiClient();
      const { data, error } = await client.GET("/v1/shares");
      if (error || !data) {
        throw new Error(extractApiError(error, "Could not load your shared links"));
      }
      return data;
    },
  });

  const revokeMutation = useMutation({
    mutationFn: async (shareId: string) => {
      const client = getAuthedApiClient();
      const { error } = await client.DELETE("/v1/shares/{id}", {
        params: { path: { id: shareId } },
      });
      if (error) {
        throw new Error(extractApiError(error, "Could not revoke share link"));
      }
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: sharesQueryKey(user?.id) });
      toast.success("Share link revoked.");
    },
    onError: (err: Error) => {
      toast.error(err.message);
    },
  });

  const handleCopy = async (slug: string) => {
    const url =
      typeof window !== "undefined" ? `${window.location.origin}/s/${slug}` : `/s/${slug}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copied to clipboard.");
    } catch {
      toast.error("Could not copy automatically. Open the link to copy it from the address bar.");
    }
  };

  const links = sharesQuery.data?.links ?? [];
  const maxActive = sharesQuery.data?.maxActiveLinks ?? 50;

  return (
    <section
      aria-labelledby="shared-links-heading"
      className="rounded-xl border border-border-subtle bg-surface p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="shared-links-heading" className="font-display text-xl font-semibold text-ink">
            Shared links
          </h2>
          <p className="mt-1 text-sm text-ink-secondary">
            Manage public read only links you have created for your watchlist or vibe searches.
          </p>
        </div>
        {sharesQuery.data ? (
          <Badge variant="outline" className="tabular-nums">
            <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
            {links.length}/{maxActive} active
          </Badge>
        ) : null}
      </div>

      <div className="mt-5">
        {sharesQuery.isPending ? (
          <div className="space-y-3">
            <Skeleton className="h-14 w-full rounded-lg" />
            <Skeleton className="h-14 w-full rounded-lg" />
          </div>
        ) : sharesQuery.isError ? (
          <ErrorState
            title="Could not load shared links"
            description={sharesQuery.error.message}
            onRetry={() => void sharesQuery.refetch()}
          />
        ) : links.length === 0 ? (
          <p className="text-sm text-ink-muted">
            You have no active share links. Use the Share button on your Watchlist or a Vibe search
            result to create one.
          </p>
        ) : (
          <ul className="divide-y divide-border-subtle rounded-xl border border-border-subtle bg-canvas/40">
            {links.map((link) => {
              const isVibe = link.targetType === "vibe_search";
              const isRevoking = revokeMutation.isPending && revokeMutation.variables === link.id;
              return (
                <li
                  key={link.id}
                  className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline">
                        {isVibe ? (
                          <Sparkles className="h-3 w-3 text-accent" aria-hidden="true" />
                        ) : (
                          <Bookmark className="h-3 w-3 text-accent" aria-hidden="true" />
                        )}
                        {isVibe ? "Vibe" : "Watchlist"}
                      </Badge>
                      <span className="truncate text-sm font-medium text-ink">{link.title}</span>
                    </div>
                    <p className="text-xs text-ink-muted">
                      /s/{link.slug} · Created {new Date(link.createdAt).toLocaleDateString()}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void handleCopy(link.slug)}
                    >
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      Copy
                    </Button>
                    <Button asChild variant="outline" size="sm">
                      <a href={`/s/${link.slug}`} target="_blank" rel="noopener noreferrer">
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        Open
                      </a>
                    </Button>
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      disabled={isRevoking}
                      onClick={() => revokeMutation.mutate(link.id)}
                    >
                      {isRevoking ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      Revoke
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
