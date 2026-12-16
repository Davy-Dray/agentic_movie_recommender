"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";
import {
  type MeProfile,
  meQueryKey,
  useMeQuery,
  useSupabaseUser,
} from "@/components/auth/use-auth-session";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  captureEvent,
  capturePageView,
  consumeOAuthAnalyticsIntent,
  disableWebAnalytics,
  enableWebAnalytics,
  identifyAnalyticsUser,
  resetAnalyticsUser,
} from "@/lib/analytics";
import { getAuthedApiClient } from "@/lib/api";
import { OPEN_COOKIE_PREFERENCES_EVENT } from "@/lib/legal";

export const COOKIE_CONSENT_STORAGE_KEY = "reel_cookie_consent_v1";

export type ConsentStatus = "undecided" | "accepted" | "declined";

interface CookieConsentContextValue {
  status: ConsentStatus;
  hydrated: boolean;
  saving: boolean;
  openPreferences: () => void;
  setConsent: (accepted: boolean, options?: { fromAccount?: boolean }) => Promise<boolean>;
}

const CookieConsentContext = createContext<CookieConsentContextValue | null>(null);

function readPersistedConsent(): { value: ConsentStatus; storageAvailable: boolean } {
  try {
    const raw = window.localStorage.getItem(COOKIE_CONSENT_STORAGE_KEY);
    if (raw === "accepted" || raw === "declined") {
      return { value: raw, storageAvailable: true };
    }
    // Verify storage write capability without mutating consent
    const probeKey = "__reel_storage_probe__";
    window.localStorage.setItem(probeKey, "1");
    window.localStorage.removeItem(probeKey);
    return { value: "undecided", storageAvailable: true };
  } catch {
    return { value: "undecided", storageAvailable: false };
  }
}

function writePersistedConsent(status: "accepted" | "declined"): boolean {
  try {
    window.localStorage.setItem(COOKIE_CONSENT_STORAGE_KEY, status);
    return true;
  } catch {
    return false;
  }
}

export function useCookieConsent(): CookieConsentContextValue {
  const ctx = useContext(CookieConsentContext);
  if (!ctx) {
    throw new Error("useCookieConsent must be used inside CookieConsentProvider");
  }
  return ctx;
}

export function CookieConsentProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const { user, loading: authLoading } = useSupabaseUser();
  const meQuery = useMeQuery(user?.id, Boolean(user));

  const [status, setStatus] = useState<ConsentStatus>("undecided");
  const [hydrated, setHydrated] = useState(false);
  const [storageAvailable, setStorageAvailable] = useState(true);
  const [preferencesOpen, setPreferencesOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const reconciledUserIdRef = useRef<string | null>(null);
  const previousUserIdRef = useRef<string | null>(null);
  const lastTrackedPathRef = useRef<string | null>(null);

  // 1. Hydrate localStorage choice on mount
  useEffect(() => {
    const persisted = readPersistedConsent();
    setStatus(persisted.value);
    setStorageAvailable(persisted.storageAvailable);
    setHydrated(true);
  }, []);

  // 2. Listen for global "Cookie preferences" footer / legal page triggers
  useEffect(() => {
    const onOpen = () => setPreferencesOpen(true);
    window.addEventListener(OPEN_COOKIE_PREFERENCES_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_COOKIE_PREFERENCES_EVENT, onOpen);
  }, []);

  // 3. Persist consent via PATCH /v1/me when signed in and not soft deleted
  const persistAccountConsent = useCallback(
    async (userId: string, accepted: boolean): Promise<MeProfile> => {
      const client = getAuthedApiClient();
      const { data, error } = await client.PATCH("/v1/me", {
        body: { analyticsConsent: accepted },
      });
      if (error || !data) {
        throw new Error("Could not save analytics preference.");
      }
      const nextProfile = data as MeProfile;
      queryClient.setQueryData<MeProfile>(meQueryKey(userId), nextProfile);
      return nextProfile;
    },
    [queryClient],
  );

  // 4. Reconcile signed in user consent with GET /v1/me and handle sign out reset
  useEffect(() => {
    if (!hydrated || authLoading) {
      return;
    }

    const currentUserId = user?.id ?? null;
    if (previousUserIdRef.current && !currentUserId) {
      resetAnalyticsUser();
      reconciledUserIdRef.current = null;
    }
    previousUserIdRef.current = currentUserId;

    if (!currentUserId || !meQuery.data) {
      return;
    }

    const profile = meQuery.data;
    if (reconciledUserIdRef.current === currentUserId) {
      return;
    }
    reconciledUserIdRef.current = currentUserId;

    const finishPostAuthAnalytics = (effectiveAccepted: boolean) => {
      if (effectiveAccepted) {
        enableWebAnalytics();
        identifyAnalyticsUser(currentUserId);
        const oauthIntent = consumeOAuthAnalyticsIntent();
        if (oauthIntent === "sign_up") {
          captureEvent("auth_signed_up", { method: "google" });
        } else if (oauthIntent === "sign_in") {
          captureEvent("auth_signed_in", { method: "google" });
        }
      } else {
        disableWebAnalytics();
        consumeOAuthAnalyticsIntent();
      }
    };

    if (profile.analyticsConsentUpdatedAt !== null) {
      const serverStatus: ConsentStatus = profile.analyticsConsent ? "accepted" : "declined";
      setStatus(serverStatus);
      writePersistedConsent(serverStatus);
      finishPostAuthAnalytics(profile.analyticsConsent);
      return;
    }

    // Account has no saved preference yet: sync persisted local choice if available and not soft deleted
    if (
      storageAvailable &&
      (status === "accepted" || status === "declined") &&
      profile.deletedAt === null
    ) {
      const accepted = status === "accepted";
      finishPostAuthAnalytics(accepted);
      void persistAccountConsent(currentUserId, accepted).catch(() => {
        // Non fatal background sync failure
      });
      return;
    }

    finishPostAuthAnalytics(false);
  }, [
    authLoading,
    hydrated,
    meQuery.data,
    persistAccountConsent,
    status,
    storageAvailable,
    user?.id,
  ]);

  // 5. Keep PostHog client synced for signed out visitors (wait for reconciliation when signed in)
  useEffect(() => {
    if (!hydrated || authLoading) {
      return;
    }
    if (user) {
      if (!meQuery.data || reconciledUserIdRef.current !== user.id) {
        return;
      }
    }

    if (status === "accepted") {
      enableWebAnalytics();
      if (user?.id) {
        identifyAnalyticsUser(user.id);
      }
    } else if (status === "declined") {
      disableWebAnalytics();
    }
  }, [authLoading, hydrated, meQuery.data, status, user]);

  // 6. Manual App Router pageview capture (pathname only, never query strings)
  useEffect(() => {
    if (!hydrated || status !== "accepted") {
      return;
    }
    if (user && (!meQuery.data || reconciledUserIdRef.current !== user.id)) {
      return;
    }
    if (lastTrackedPathRef.current === pathname) {
      return;
    }
    lastTrackedPathRef.current = pathname;
    capturePageView(pathname);
  }, [hydrated, meQuery.data, pathname, status, user]);

  const setConsent = useCallback(
    async (accepted: boolean, options?: { fromAccount?: boolean }): Promise<boolean> => {
      const previousStatus = status;
      const nextStatus: ConsentStatus = accepted ? "accepted" : "declined";

      setStatus(nextStatus);
      writePersistedConsent(nextStatus);

      if (accepted) {
        enableWebAnalytics();
        if (user?.id) {
          identifyAnalyticsUser(user.id);
        }
      } else {
        disableWebAnalytics();
      }

      if (user?.id && meQuery.data?.deletedAt === null) {
        setSaving(true);
        try {
          await persistAccountConsent(user.id, accepted);
        } catch {
          if (options?.fromAccount) {
            setStatus(previousStatus);
            if (previousStatus === "accepted" || previousStatus === "declined") {
              writePersistedConsent(previousStatus);
            }
            if (previousStatus === "accepted") {
              enableWebAnalytics();
              identifyAnalyticsUser(user.id);
            } else {
              disableWebAnalytics();
            }
            toast.error("Could not save analytics preference. Please try again.");
            setSaving(false);
            return false;
          }
        } finally {
          setSaving(false);
        }
      }

      return true;
    },
    [meQuery.data?.deletedAt, persistAccountConsent, status, user?.id],
  );

  const openPreferences = useCallback(() => {
    setPreferencesOpen(true);
  }, []);

  const showBanner = hydrated && status === "undecided" && !preferencesOpen;

  return (
    <CookieConsentContext.Provider
      value={{
        status,
        hydrated,
        saving,
        openPreferences,
        setConsent,
      }}
    >
      {children}

      {showBanner ? (
        <aside
          aria-label="Cookie consent"
          className="fixed right-4 bottom-20 left-4 z-50 mx-auto max-w-2xl rounded-xl border border-border-strong bg-surface/95 p-4 shadow-xl backdrop-blur-md md:bottom-6"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <p className="text-sm font-medium text-ink">Analytics cookies are off by default</p>
              <p className="text-xs leading-relaxed text-ink-secondary">
                We only load PostHog EU analytics if you opt in. No emails, search prompts, or CSV
                contents are ever sent.{" "}
                <Link
                  href="/cookies"
                  prefetch={false}
                  className="font-medium text-accent underline-offset-4 hover:underline"
                >
                  Cookie Notice
                </Link>
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="flex-1 sm:flex-initial"
                onClick={() => void setConsent(false)}
              >
                Decline
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="flex-1 border-accent text-accent hover:bg-accent hover:text-on-accent sm:flex-initial"
                onClick={() => void setConsent(true)}
              >
                Accept analytics
              </Button>
            </div>
          </div>
        </aside>
      ) : null}

      <Dialog open={preferencesOpen} onOpenChange={setPreferencesOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cookie preferences</DialogTitle>
            <DialogDescription>
              Choose whether Reel may record opt in product analytics through PostHog EU. Strictly
              necessary auth and theme storage always remain active.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-sm text-ink-secondary">
            <div className="rounded-lg border border-border-subtle bg-elevated/60 p-3">
              <p className="font-medium text-ink">Strictly necessary</p>
              <p className="mt-1 text-xs">
                Authentication session cookies, dark or light theme preference, and your cookie
                consent choice. Always active.
              </p>
            </div>
            <div className="rounded-lg border border-border-subtle bg-elevated/60 p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="font-medium text-ink">Optional product analytics (PostHog EU)</p>
                <span className="text-xs font-medium text-accent">
                  {status === "accepted" ? "Enabled" : "Disabled"}
                </span>
              </div>
              <p className="mt-1 text-xs">
                Measures onboarding completion, watchlist saves, vibe searches, and share links
                using only an opaque account ID. Autocapture and session recording stay off.
              </p>
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={async () => {
                await setConsent(false);
                setPreferencesOpen(false);
              }}
            >
              Decline
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              className="border-accent text-accent hover:bg-accent hover:text-on-accent"
              onClick={async () => {
                await setConsent(true);
                setPreferencesOpen(false);
              }}
            >
              Accept analytics
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </CookieConsentContext.Provider>
  );
}
