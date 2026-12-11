"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { meQueryKey } from "@/components/auth/use-auth-session";
import { Button } from "@/components/ui/button";
import { getAuthedApiClient } from "@/lib/api";

export interface AccountScheduledForDeletionProps {
  userId: string;
  purgeAfter: string | null;
  onSignOut: () => Promise<void>;
}

function formatPurgeDate(purgeAfter: string | null): string {
  if (!purgeAfter) {
    return "within 30 days";
  }
  const date = new Date(purgeAfter);
  if (Number.isNaN(date.getTime())) {
    return purgeAfter;
  }
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "long",
    timeStyle: "short",
  }).format(date);
}

export function AccountScheduledForDeletion({
  userId,
  purgeAfter,
  onSignOut,
}: AccountScheduledForDeletionProps) {
  const queryClient = useQueryClient();
  const router = useRouter();

  const restoreMutation = useMutation({
    mutationFn: async () => {
      const client = getAuthedApiClient();
      const { data, error } = await client.POST("/v1/me/restore");
      if (error || !data) {
        const code =
          typeof error === "object" && error !== null && "code" in error
            ? String((error as { code: unknown }).code)
            : undefined;
        const message =
          typeof error === "object" && error !== null && "message" in error
            ? String((error as { message: unknown }).message)
            : "Could not restore your account";
        const err = new Error(message) as Error & { code?: string };
        err.code = code;
        throw err;
      }
      return data;
    },
    onSuccess: (restored) => {
      queryClient.setQueryData(meQueryKey(userId), restored);
      toast.success("Welcome back! Your account has been restored.");
      router.refresh();
    },
    onError: (err: Error & { code?: string }) => {
      if (err.code === "ACCOUNT_ALREADY_ACTIVE") {
        void queryClient.invalidateQueries({ queryKey: meQueryKey(userId) });
        toast.success("Your account is already active.");
      } else if (err.code === "ACCOUNT_PURGE_EXPIRED") {
        toast.error("The 30 day recovery window has expired and your account is being purged.");
      } else {
        toast.error(err.message);
      }
    },
  });

  const handleSignOut = async () => {
    try {
      await onSignOut();
      router.push("/sign-in");
      router.refresh();
    } catch {
      toast.error("Could not sign out right now. Please try again.");
    }
  };

  return (
    <section
      aria-labelledby="recovery-heading"
      className="mx-auto my-12 max-w-lg rounded-xl border border-danger/30 bg-surface p-6 text-center shadow-xl sm:p-8"
    >
      <div
        aria-hidden="true"
        className="mx-auto mb-4 inline-flex h-12 w-12 items-center justify-center rounded-full bg-elevated text-danger"
      >
        <AlertTriangle className="h-6 w-6" />
      </div>
      <h1
        id="recovery-heading"
        className="font-display text-2xl font-semibold tracking-tight text-ink sm:text-3xl"
      >
        Account scheduled for deletion
      </h1>
      <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
        Your profile, watchlist, taste signals, and share links are currently hidden and scheduled
        for permanent deletion on{" "}
        <span className="font-medium text-ink">{formatPurgeDate(purgeAfter)}</span>.
      </p>
      <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
        Restore your account now to cancel deletion and pick up right where you left off, or sign
        out to leave it scheduled.
      </p>
      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
        <Button
          type="button"
          disabled={restoreMutation.isPending}
          onClick={() => restoreMutation.mutate()}
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          {restoreMutation.isPending ? "Restoring..." : "Restore my account"}
        </Button>
        <Button type="button" variant="outline" onClick={handleSignOut}>
          Sign out
        </Button>
      </div>
    </section>
  );
}
