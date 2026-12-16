import type { Metadata } from "next";
import { CookiePreferencesButton } from "@/components/legal/cookie-preferences-button";
import { LegalPageShell } from "@/components/legal/legal-page-shell";
import { buildPageMetadata } from "@/lib/seo";

export const metadata: Metadata = buildPageMetadata({
  title: "Cookie Notice · Reel",
  description:
    "How Reel uses strictly necessary authentication storage and optional opt in PostHog EU analytics cookies.",
  canonicalPath: "/cookies",
});

export default function CookiesPage() {
  return (
    <LegalPageShell
      title="Cookie Notice"
      subtitle="Clear details on strictly necessary storage versus optional analytics cookies."
      currentPath="/cookies"
    >
      <section className="space-y-3">
        <h2 className="font-display text-xl font-semibold text-ink">
          1. Strictly necessary cookies and storage
        </h2>
        <p>
          These items are required for Reel to work and cannot be turned off while using the app:
        </p>
        <ul className="list-disc space-y-2 pl-5">
          <li>
            <strong className="text-ink">Supabase authentication cookies</strong>: keep you signed
            in securely across page loads and protect private routes.
          </li>
          <li>
            <strong className="text-ink">Theme preference</strong> (`localStorage`): remembers your
            dark or light cinema mode choice.
          </li>
          <li>
            <strong className="text-ink">Cookie consent choice</strong> (`reel_cookie_consent_v1` in
            `localStorage`): remembers whether you accepted or declined optional analytics so we do
            not ask on every visit.
          </li>
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="font-display text-xl font-semibold text-ink">
          2. Optional product analytics (PostHog EU)
        </h2>
        <p>
          Analytics cookies are <strong className="text-ink">off by default</strong>. Zero PostHog
          requests are sent until you click <strong className="text-ink">Accept analytics</strong>.
          When enabled, PostHog EU helps us measure core product health (onboarding completion,
          Letterboxd imports, watchlist saves, vibe searches, and share links) using only an opaque
          account UUID with autocapture and session recording turned off.
        </p>
        <p>
          If you are signed in, your choice also syncs to your account so background workers respect
          it and your preference stays consistent across devices.
        </p>
      </section>

      <section className="space-y-3 rounded-xl border border-border-subtle bg-surface p-5">
        <h2 className="font-display text-lg font-semibold text-ink">
          Manage your cookie preferences
        </h2>
        <p className="text-sm text-ink-secondary">
          You can accept or decline optional analytics at any time. Changing your preference takes
          effect immediately without reloading the page.
        </p>
        <div className="pt-1">
          <CookiePreferencesButton label="Open cookie preferences" />
        </div>
      </section>
    </LegalPageShell>
  );
}
