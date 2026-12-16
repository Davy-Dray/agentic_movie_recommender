"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { LogOut, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import { toast } from "sonner";
import { meQueryKey, useMeQuery, useSupabaseUser } from "@/components/auth/use-auth-session";
import { ErrorState } from "@/components/feedback/error-state";
import { LetterboxdImportCard } from "@/components/imports/letterboxd-import-card";
import { useCookieConsent } from "@/components/legal/cookie-consent-provider";
import { SharedLinksCard } from "@/components/shares/shared-links-card";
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
import { getAuthedApiClient } from "@/lib/api";
import { SUPPORTED_REGIONS } from "@/lib/regions";

const REGION_OPTIONS = SUPPORTED_REGIONS;

export function AccountSettings() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, loading: authLoading, signOutLocal } = useSupabaseUser();
  const { status: consentStatus, saving: consentSaving, setConsent } = useCookieConsent();
  const meQuery = useMeQuery(user?.id, Boolean(user));

  const [displayName, setDisplayName] = useState("");
  const [region, setRegion] = useState("US");
  const [isDirty, setIsDirty] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleteConfirmation, setDeleteConfirmation] = useState("");

  useEffect(() => {
    if (meQuery.data && !isDirty) {
      setDisplayName(meQuery.data.displayName ?? "");
      setRegion(meQuery.data.region);
    }
  }, [meQuery.data, isDirty]);

  const updateMutation = useMutation({
    mutationFn: async () => {
      const client = getAuthedApiClient();
      const { data, error } = await client.PATCH("/v1/me", {
        body: {
          displayName: displayName.trim().length > 0 ? displayName.trim() : null,
          region,
        },
      });
      if (error || !data) {
        throw new Error(
          typeof error === "object" && error !== null && "message" in error
            ? String((error as { message: unknown }).message)
            : "Could not save profile changes",
        );
      }
      return data;
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(meQueryKey(user?.id), updated);
      setIsDirty(false);
      toast.success("Profile settings saved.");
    },
    onError: (err: Error) => {
      toast.error(err.message);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async () => {
      const client = getAuthedApiClient();
      const { data, error } = await client.DELETE("/v1/me", {
        body: { confirmation: "DELETE" },
      });
      if (error || !data) {
        throw new Error(
          typeof error === "object" && error !== null && "message" in error
            ? String((error as { message: unknown }).message)
            : "Could not schedule account deletion",
        );
      }
      return data;
    },
    onSuccess: async () => {
      setDeleteDialogOpen(false);
      await signOutLocal();
      toast.success("Account scheduled for deletion in 30 days.");
      router.push("/sign-in");
      router.refresh();
    },
    onError: (err: Error) => {
      toast.error(err.message);
    },
  });

  const handleProfileSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    updateMutation.mutate();
  };

  const handleSignOut = async () => {
    try {
      await signOutLocal();
      router.push("/sign-in");
      router.refresh();
    } catch {
      toast.error("Could not sign out right now. Please try again.");
    }
  };

  if (authLoading || meQuery.isLoading) {
    return (
      <div className="mx-auto max-w-2xl space-y-6 py-4">
        <Skeleton className="h-9 w-48" />
        <Skeleton className="h-64 w-full rounded-xl" />
        <Skeleton className="h-40 w-full rounded-xl" />
      </div>
    );
  }

  if (meQuery.isError) {
    return (
      <div className="mx-auto max-w-2xl py-8">
        <ErrorState
          title="Could not load account settings"
          description={meQuery.error.message}
          onRetry={() => meQuery.refetch()}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-8 py-4">
      <header className="space-y-2 border-b border-border-subtle pb-6">
        <h1 className="font-display text-3xl font-semibold tracking-tight text-ink">Account</h1>
        <p className="text-sm text-ink-secondary">
          Manage your profile, streaming region, session, and privacy controls.
        </p>
      </header>

      <section
        aria-labelledby="profile-heading"
        className="rounded-xl border border-border-subtle bg-surface p-6"
      >
        <h2 id="profile-heading" className="font-display text-xl font-semibold text-ink">
          Profile &amp; region
        </h2>
        <p className="mt-1 text-sm text-ink-secondary">
          Your region controls which streaming providers appear on movie cards and detail pages.
        </p>

        <form onSubmit={handleProfileSubmit} className="mt-5 space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="account-email" className="block text-sm font-medium text-ink">
              Email
            </label>
            <Input
              id="account-email"
              type="email"
              value={meQuery.data?.email ?? user?.email ?? ""}
              disabled
              readOnly
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="account-display-name" className="block text-sm font-medium text-ink">
              Display name
            </label>
            <Input
              id="account-display-name"
              maxLength={80}
              value={displayName}
              onChange={(e) => {
                setDisplayName(e.target.value);
                setIsDirty(true);
              }}
              placeholder="Optional name shown on shared lists"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="account-region" className="block text-sm font-medium text-ink">
              Streaming region
            </label>
            <select
              id="account-region"
              value={region}
              onChange={(e) => {
                setRegion(e.target.value);
                setIsDirty(true);
              }}
              className="flex min-h-11 w-full rounded-lg border border-border-strong bg-surface px-3.5 py-2 text-sm text-ink transition-colors"
            >
              {!REGION_OPTIONS.some((opt) => opt.code === region) ? (
                <option value={region}>{region}</option>
              ) : null}
              {REGION_OPTIONS.map((opt) => (
                <option key={opt.code} value={opt.code}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-between pt-2">
            <Button type="submit" disabled={updateMutation.isPending}>
              {updateMutation.isPending ? "Saving..." : "Save changes"}
            </Button>
            <Button type="button" variant="outline" onClick={handleSignOut}>
              <LogOut className="h-4 w-4" aria-hidden="true" />
              Sign out
            </Button>
          </div>
        </form>
      </section>

      <LetterboxdImportCard variant="account" />

      <SharedLinksCard />

      <section
        aria-labelledby="privacy-heading"
        className="rounded-xl border border-border-subtle bg-surface p-6"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <h2 id="privacy-heading" className="font-display text-xl font-semibold text-ink">
              Privacy and analytics
            </h2>
            <p className="text-sm leading-relaxed text-ink-secondary">
              Opt in to PostHog EU product analytics so we can measure onboarding, watchlist saves,
              and vibe search health. We never send your email, vibe prompts, or CSV contents.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={consentStatus === "accepted"}
            aria-labelledby="privacy-heading"
            disabled={consentSaving}
            onClick={async () => {
              const nextAccepted = consentStatus !== "accepted";
              const ok = await setConsent(nextAccepted, { fromAccount: true });
              if (ok) {
                toast.success(
                  nextAccepted ? "Product analytics enabled." : "Product analytics disabled.",
                );
              }
            }}
            className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-60 ${
              consentStatus === "accepted"
                ? "border-accent bg-accent"
                : "border-border-strong bg-elevated"
            }`}
          >
            <span className="sr-only">Toggle product analytics</span>
            <span
              aria-hidden="true"
              className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-surface shadow transition-transform ${
                consentStatus === "accepted" ? "translate-x-6" : "translate-x-1"
              }`}
            />
          </button>
        </div>
      </section>

      <section
        aria-labelledby="danger-heading"
        className="rounded-xl border border-danger/30 bg-surface p-6"
      >
        <h2 id="danger-heading" className="font-display text-xl font-semibold text-danger">
          Delete account
        </h2>
        <p className="mt-1 text-sm leading-relaxed text-ink-secondary">
          Deleting your account immediately hides your profile and share links. You have 30 days to
          sign back in and restore your data before everything is permanently purged.
        </p>

        <div className="mt-5">
          <Dialog
            open={deleteDialogOpen}
            onOpenChange={(open) => {
              setDeleteDialogOpen(open);
              if (!open) {
                setDeleteConfirmation("");
              }
            }}
          >
            <DialogTrigger asChild>
              <Button type="button" variant="destructive">
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                Delete my account
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Schedule account deletion</DialogTitle>
                <DialogDescription>
                  Type <strong className="text-ink">DELETE</strong> below to schedule permanent
                  deletion in 30 days. You will be signed out immediately and your public share
                  links will stop working.
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-1.5">
                <label
                  htmlFor="delete-confirm-input"
                  className="block text-sm font-medium text-ink"
                >
                  Confirmation
                </label>
                <Input
                  id="delete-confirm-input"
                  value={deleteConfirmation}
                  onChange={(e) => setDeleteConfirmation(e.target.value)}
                  placeholder="Type DELETE"
                  autoComplete="off"
                />
              </div>

              <DialogFooter>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setDeleteDialogOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  disabled={deleteConfirmation !== "DELETE" || deleteMutation.isPending}
                  onClick={() => deleteMutation.mutate()}
                >
                  {deleteMutation.isPending ? "Scheduling..." : "Confirm deletion"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      </section>
    </div>
  );
}
