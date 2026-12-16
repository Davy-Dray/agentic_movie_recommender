"use client";

import { Bookmark, Compass, Film, Sparkles, User } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { AccountScheduledForDeletion } from "@/components/auth/account-scheduled-deletion";
import { EmailVerificationBanner } from "@/components/auth/email-verification-banner";
import { useMeQuery, useSupabaseUser } from "@/components/auth/use-auth-session";
import { CookiePreferencesButton } from "@/components/legal/cookie-preferences-button";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { JUSTWATCH_ATTRIBUTION_TEXT, TMDB_ATTRIBUTION_TEXT } from "@/lib/legal";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { href: "/", label: "Feed", icon: Compass },
  { href: "/vibe", label: "Vibe", icon: Sparkles },
  { href: "/watchlist", label: "Watchlist", icon: Bookmark },
  { href: "/account", label: "Account", icon: User },
] as const;

const RECOVERY_EXEMPT_PREFIXES = [
  "/sign-in",
  "/sign-up",
  "/forgot-password",
  "/reset-password",
  "/movies",
  "/vibes",
  "/share",
  "/s",
  "/privacy",
  "/terms",
  "/cookies",
] as const;

export interface AppShellProps {
  children: ReactNode;
}

function isRouteActive(pathname: string, href: string): boolean {
  if (href === "/") {
    return pathname === "/";
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

function isRecoveryExempt(pathname: string): boolean {
  return RECOVERY_EXEMPT_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export function AppShell({ children }: AppShellProps) {
  const pathname = usePathname();
  const { user, loading: authLoading, signOutLocal } = useSupabaseUser();
  const exemptFromRecovery = isRecoveryExempt(pathname);
  const meQuery = useMeQuery(user?.id, Boolean(user) && !exemptFromRecovery);

  const isCheckingRecovery = Boolean(user) && !exemptFromRecovery && meQuery.isPending;
  const isSoftDeleted = Boolean(user) && !exemptFromRecovery && Boolean(meQuery.data?.deletedAt);
  const showVerificationBanner =
    Boolean(user) && !isSoftDeleted && !user?.email_confirmed_at && Boolean(user?.email);

  return (
    <div className="flex min-h-screen flex-col bg-canvas text-ink">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-accent focus:px-4 focus:py-2.5 focus:text-sm focus:font-medium focus:text-on-accent"
      >
        Skip to main content
      </a>

      {/* Desktop top navigation bar + compact mobile top bar */}
      <header className="sticky top-0 z-30 border-b border-border-subtle bg-surface/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link
            href="/"
            prefetch={false}
            className="inline-flex items-center gap-2.5 rounded-lg py-1 text-ink transition-colors hover:text-accent"
          >
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-on-accent">
              <Film className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="font-display text-xl font-semibold tracking-tight">Reel</span>
          </Link>

          <nav aria-label="Primary navigation" className="hidden items-center gap-1 md:flex">
            {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
              const active = isRouteActive(pathname, href);
              return (
                <Link
                  key={href}
                  href={href}
                  prefetch={false}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "inline-flex min-h-10 items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors",
                    active
                      ? "bg-elevated text-accent"
                      : "text-ink-secondary hover:bg-elevated hover:text-ink",
                  )}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  <span>{label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-2">
            {!authLoading && !user ? (
              <Button asChild size="sm" variant="outline">
                <Link href="/sign-in" prefetch={false}>
                  Sign in
                </Link>
              </Button>
            ) : null}
            <ThemeToggle />
          </div>
        </div>
      </header>

      {showVerificationBanner && user?.email ? (
        <EmailVerificationBanner userId={user.id} email={user.email} />
      ) : null}

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-7xl flex-1 px-4 pt-6 pb-8 outline-none sm:px-6 md:pb-10 lg:px-8"
      >
        {isCheckingRecovery ? (
          <div className="mx-auto max-w-2xl space-y-4 py-8">
            <Skeleton className="h-8 w-48" />
            <Skeleton className="h-48 w-full rounded-xl" />
          </div>
        ) : isSoftDeleted && user ? (
          <AccountScheduledForDeletion
            userId={user.id}
            purgeAfter={meQuery.data?.purgeAfter ?? null}
            onSignOut={signOutLocal}
          />
        ) : (
          children
        )}
      </main>

      <footer className="border-t border-border-subtle bg-surface/60 pb-24 md:pb-8">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-6 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <nav
              aria-label="Footer legal links"
              className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs"
            >
              <Link
                href="/privacy"
                prefetch={false}
                className="text-ink-secondary underline-offset-4 transition-colors hover:text-ink hover:underline"
              >
                Privacy Policy
              </Link>
              <Link
                href="/terms"
                prefetch={false}
                className="text-ink-secondary underline-offset-4 transition-colors hover:text-ink hover:underline"
              >
                Terms of Use
              </Link>
              <Link
                href="/cookies"
                prefetch={false}
                className="text-ink-secondary underline-offset-4 transition-colors hover:text-ink hover:underline"
              >
                Cookie Notice
              </Link>
              <CookiePreferencesButton variant="link" label="Cookie preferences" />
            </nav>
            <span className="text-xs text-ink-muted">Reel</span>
          </div>
          <p className="text-xs leading-relaxed text-ink-muted">
            {TMDB_ATTRIBUTION_TEXT} {JUSTWATCH_ATTRIBUTION_TEXT}
          </p>
        </div>
      </footer>

      {/* Mobile sticky bottom tab bar */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-border-subtle bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
      >
        <ul className="grid h-16 grid-cols-4">
          {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
            const active = isRouteActive(pathname, href);
            return (
              <li key={href} className="flex">
                <Link
                  href={href}
                  prefetch={false}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex min-h-11 w-full flex-col items-center justify-center gap-1 text-xs font-medium transition-colors",
                    active ? "text-accent" : "text-ink-secondary hover:text-ink",
                  )}
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                  <span>{label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
