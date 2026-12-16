import type { Metadata } from "next";
import Link from "next/link";
import { LegalPageShell } from "@/components/legal/legal-page-shell";
import { getLegalConfig } from "@/lib/legal";
import { buildPageMetadata } from "@/lib/seo";

export const metadata: Metadata = buildPageMetadata({
  title: "Privacy Policy · Reel",
  description:
    "How Reel collects, stores, and protects your account, taste signals, and analytics preferences under EU GDPR.",
  canonicalPath: "/privacy",
});

export default function PrivacyPage() {
  const legal = getLegalConfig();

  return (
    <LegalPageShell
      title="Privacy Policy"
      subtitle="How we handle your account, taste signals, third party processors, and privacy rights."
      currentPath="/privacy"
    >
      <section className="space-y-3">
        <h2 className="font-display text-xl font-semibold text-ink">1. Who operates Reel</h2>
        <p>
          Reel is operated by <strong className="text-ink">{legal.operatorName}</strong> (governing
          jurisdiction: {legal.jurisdiction}). If you have questions about this policy or want to
          exercise your privacy rights, email{" "}
          <a
            href={`mailto:${legal.contactEmail}`}
            className="font-medium text-accent hover:underline"
          >
            {legal.contactEmail}
          </a>
          .
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="font-display text-xl font-semibold text-ink">2. Data we collect</h2>
        <ul className="list-disc space-y-2 pl-5">
          <li>
            <strong className="text-ink">Account details</strong>: your email address, optional
            display name, preferred streaming region, and authentication identifiers managed through
            Supabase Auth.
          </li>
          <li>
            <strong className="text-ink">Taste and library activity</strong>: onboarding swipes,
            imported Letterboxd ratings, watchlist, watched, and dismissed films, vibe search
            queries, and shareable links you choose to create.
          </li>
          <li>
            <strong className="text-ink">Optional product analytics</strong>: only if you explicitly
            opt in through the cookie banner, footer preferences, or account settings. When enabled,
            we record high level product events tied to an opaque account ID and never send your
            email address, raw vibe prompt text, or Letterboxd CSV contents to PostHog.
          </li>
          <li>
            <strong className="text-ink">Error monitoring</strong>: unexpected application crashes
            and sampled performance traces sent to Sentry with auth tokens, cookies, emails, CSV
            uploads, and vibe prompt strings scrubbed before transmission.
          </li>
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="font-display text-xl font-semibold text-ink">
          3. EU hosting and international transfers
        </h2>
        <p>Core user data is hosted in the European Union:</p>
        <ul className="list-disc space-y-2 pl-5">
          <li>
            <strong className="text-ink">Supabase</strong> (AWS Frankfurt, EU) for primary Postgres
            storage and authentication.
          </li>
          <li>
            <strong className="text-ink">Vercel</strong> (Frankfurt `fra1`, EU) for the web
            application.
          </li>
          <li>
            <strong className="text-ink">Railway</strong> (EU West) for the NestJS API, Redis cache,
            and background workers.
          </li>
          <li>
            <strong className="text-ink">Resend</strong> (EU region) for transactional
            authentication emails.
          </li>
          <li>
            <strong className="text-ink">PostHog EU Cloud</strong> for optional opt in product
            analytics.
          </li>
        </ul>
        <p>
          Two external services process requests in the United States under their respective data
          processing terms: <strong className="text-ink">Google Gemini API</strong> (to generate
          personalized movie recommendations, reasons, and vibe search matches) and{" "}
          <strong className="text-ink">TMDB API</strong> (to fetch public film metadata and regional
          streaming availability). We do not send your email address or account credentials to
          either service.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="font-display text-xl font-semibold text-ink">
          4. Retention and account deletion
        </h2>
        <p>
          You can schedule your account for deletion at any time from{" "}
          <Link href="/account" className="font-medium text-accent hover:underline">
            Account settings
          </Link>
          . Deletion enters a 30 day recovery grace window during which you may restore your
          account. After 30 days, our background purge worker permanently removes your application
          data and authentication account.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="font-display text-xl font-semibold text-ink">5. Your GDPR rights</h2>
        <p>
          Under EU GDPR, you have the right to access, correct, or delete your personal data,
          withdraw analytics consent at any time without affecting essential app features, object to
          processing, and lodge a complaint with your local supervisory authority. See our{" "}
          <Link href="/cookies" className="font-medium text-accent hover:underline">
            Cookie Notice
          </Link>{" "}
          to manage analytics preferences directly.
        </p>
      </section>
    </LegalPageShell>
  );
}
