"use client";

import type { components } from "@movie-app/api-client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, ExternalLink, Loader2, Share2, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useSupabaseUser } from "@/components/auth/use-auth-session";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { captureEvent } from "@/lib/analytics";
import { getAuthedApiClient } from "@/lib/api";

export type ShareLink = components["schemas"]["ShareLinkDto"];
export type ShareLinksList = components["schemas"]["ShareLinksListResponseDto"];

export const SHARES_QUERY_ROOT = "shares";

export function sharesQueryKey(userId: string | undefined) {
  return [SHARES_QUERY_ROOT, userId] as const;
}

interface ApiError extends Error {
  code?: string;
  statusCode?: number;
}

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

export interface ShareLinkDialogProps {
  targetType: "watchlist" | "vibe_search";
  vibeSearchId?: string;
  defaultTitle?: string;
  disabled?: boolean;
  triggerLabel?: string;
}

export function ShareLinkDialog({
  targetType,
  vibeSearchId,
  defaultTitle,
  disabled = false,
  triggerLabel = "Share",
}: ShareLinkDialogProps) {
  const queryClient = useQueryClient();
  const { user } = useSupabaseUser();
  const [open, setOpen] = useState(false);
  const [customTitle, setCustomTitle] = useState("");
  const [copied, setCopied] = useState(false);

  const sharesQuery = useQuery<ShareLinksList, ApiError>({
    queryKey: sharesQueryKey(user?.id),
    enabled: Boolean(user?.id && open),
    queryFn: async () => {
      const client = getAuthedApiClient();
      const { data, error, response } = await client.GET("/v1/shares");
      if (error || !data) {
        throw makeApiError(error, "Could not load your share links", response?.status);
      }
      return data;
    },
  });

  const existingLink =
    sharesQuery.data?.links.find((link) =>
      targetType === "watchlist"
        ? link.targetType === "watchlist"
        : link.targetType === "vibe_search" && link.vibeSearchId === vibeSearchId,
    ) ?? null;

  useEffect(() => {
    if (!open) {
      setCopied(false);
      setCustomTitle("");
    }
  }, [open]);

  const createMutation = useMutation<ShareLink, ApiError>({
    mutationFn: async () => {
      const client = getAuthedApiClient();
      const trimmedTitle = customTitle.trim();
      const { data, error, response } = await client.POST("/v1/shares", {
        body: {
          targetType,
          ...(targetType === "vibe_search" && vibeSearchId ? { vibeSearchId } : {}),
          ...(trimmedTitle.length > 0 ? { title: trimmedTitle } : {}),
        },
      });
      if (error || !data) {
        throw makeApiError(error, "Could not create share link", response?.status);
      }
      return data;
    },
    onSuccess: () => {
      captureEvent("share_link_created", {
        type: targetType === "vibe_search" ? "vibe" : "watchlist",
      });
      void queryClient.invalidateQueries({ queryKey: sharesQueryKey(user?.id) });
      toast.success("Public share link ready.");
    },
    onError: (err) => {
      if (err.code === "SHARE_LIMIT_EXCEEDED") {
        toast.error(err.message);
      } else {
        toast.error(err.message || "Could not create share link.");
      }
    },
  });

  const revokeMutation = useMutation<void, ApiError, string>({
    mutationFn: async (shareId) => {
      const client = getAuthedApiClient();
      const { error, response } = await client.DELETE("/v1/shares/{id}", {
        params: { path: { id: shareId } },
      });
      if (error) {
        throw makeApiError(error, "Could not revoke share link", response?.status);
      }
    },
    onSuccess: () => {
      setCopied(false);
      void queryClient.invalidateQueries({ queryKey: sharesQueryKey(user?.id) });
      toast.success("Share link revoked.");
    },
    onError: (err) => {
      toast.error(err.message || "Could not revoke share link.");
    },
  });

  const shareUrl =
    existingLink && typeof window !== "undefined"
      ? `${window.location.origin}/s/${existingLink.slug}`
      : existingLink
        ? `/s/${existingLink.slug}`
        : "";

  const handleCopy = async () => {
    if (!shareUrl) {
      return;
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      toast.success("Link copied to clipboard.");
      setTimeout(() => setCopied(false), 2_000);
    } catch {
      toast.error("Could not copy automatically. Select and copy the link manually.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" disabled={disabled} className="min-h-10">
          <Share2 className="h-4 w-4" aria-hidden="true" />
          {triggerLabel}
        </Button>
      </DialogTrigger>

      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {targetType === "watchlist" ? "Share your watchlist" : "Share this vibe"}
          </DialogTitle>
          <DialogDescription>
            {targetType === "watchlist"
              ? "Anyone with this link can view your current watchlist in read only mode without signing in. Your email is never shown."
              : "Anyone with this link can view these matching films and reasons in read only mode without signing in."}
          </DialogDescription>
        </DialogHeader>

        {sharesQuery.isPending ? (
          <div className="space-y-3 py-2">
            <Skeleton className="h-11 w-full rounded-lg" />
            <Skeleton className="h-9 w-36 rounded-lg" />
          </div>
        ) : sharesQuery.isError ? (
          <div className="space-y-3 py-2 text-sm text-ink-secondary">
            <p>{sharesQuery.error.message}</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void sharesQuery.refetch()}
            >
              Try again
            </Button>
          </div>
        ) : existingLink ? (
          <div className="space-y-4 py-1">
            <div className="space-y-1.5">
              <label htmlFor="share-link-url" className="block text-xs font-medium text-ink-muted">
                Public read only link
              </label>
              <div className="flex items-center gap-2">
                <Input
                  id="share-link-url"
                  value={shareUrl}
                  readOnly
                  onFocus={(e) => e.currentTarget.select()}
                  className="font-mono text-xs"
                />
                <Button type="button" onClick={() => void handleCopy()} className="min-h-11">
                  {copied ? (
                    <>
                      <Check className="h-4 w-4" aria-hidden="true" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4" aria-hidden="true" />
                      Copy
                    </>
                  )}
                </Button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <a
                href={shareUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-accent underline-offset-4 hover:underline"
              >
                Open preview
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>

              <Button
                type="button"
                variant="destructive"
                size="sm"
                disabled={revokeMutation.isPending}
                onClick={() => revokeMutation.mutate(existingLink.id)}
              >
                {revokeMutation.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                )}
                Revoke link
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4 py-1">
            <div className="space-y-1.5">
              <label htmlFor="share-custom-title" className="block text-sm font-medium text-ink">
                Optional title
              </label>
              <Input
                id="share-custom-title"
                maxLength={120}
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder={defaultTitle ?? "e.g. Friday night watchlist"}
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button
                type="button"
                disabled={createMutation.isPending}
                onClick={() => createMutation.mutate()}
              >
                {createMutation.isPending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Creating...
                  </>
                ) : (
                  <>
                    <Share2 className="h-4 w-4" aria-hidden="true" />
                    Create share link
                  </>
                )}
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
