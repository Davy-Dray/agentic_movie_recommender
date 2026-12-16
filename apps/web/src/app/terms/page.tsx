import type { Metadata } from "next";
import Link from "next/link";
import { LegalPageShell } from "@/components/legal/legal-page-shell";
import { getLegalConfig, JUSTWATCH_ATTRIBUTION_TEXT, TMDB_ATTRIBUTION_TEXT } from "@/lib/legal";
import { buildPageMetadata } from "@/lib/seo";

export const metadata: Metadata = buildPageMetadata({
  title: "Terms of Use · Reel",
  description:
    "Terms governing use of Reel, AI generated movie recommendations, shareable links, and third party movie metadata attributions.",
  canonicalPath: "/terms",
});

export default function TermsPage() {
  const legal = getLegalConfig();

  return (
    <LegalPageShell
      title="Terms of Use"
      subtitle="The rules for using Reel, our AI powered movie recommendations, and third party catalog data."
      currentPath="/terms"
    >
      <section className="space-y-3">
        <h2 className="font-display text-xl font-semibold text-ink">1. Using Reel</h2>
        <p>
          Reel is a free consumer movie discovery and recommendation service operated by{" "}
          <strong className="text-ink">{legal.operatorName}</strong>. By creating an account or
          browsing Reel, you agree to these Terms of Use and our{" "}
          <Link href="/privacy" className="font-medium text-accent hover:underline">
            Privacy Policy
          </Link>
          .
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="font-display text-xl font-semibold text-ink">
          2. Accounts and acceptable use
        </h2>
        <ul className="list-disc space-y-2 pl-5">
          <li>You are responsible for keeping your sign in credentials secure.</li>
          <li>
            Do not abuse rate limits, attempt automated scraping, upload malicious files to the
            Letterboxd CSV importer, or interfere with service availability.
          </li>
          <li>
            Public links you create with the Share feature are readable by anyone with the link
            until you revoke them from Account settings.
          </li>
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="font-display text-xl font-semibold text-ink">
          3. AI recommendations and availability accuracy
        </h2>
        <p>
          Personalized picks, explanations, and vibe search results are generated with AI models and
          matched against our movie catalog. Streaming availability changes frequently by region, so
          we cannot guarantee that a film is currently available on a specific platform or that AI
          generated descriptions are free of inaccuracies.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="font-display text-xl font-semibold text-ink">
          4. Third party data and attribution
        </h2>
        <p>{TMDB_ATTRIBUTION_TEXT}</p>
        <p>{JUSTWATCH_ATTRIBUTION_TEXT}</p>
      </section>

      <section className="space-y-3">
        <h2 className="font-display text-xl font-semibold text-ink">
          5. Service availability and governing law
        </h2>
        <p>
          Reel is provided on an &ldquo;as is&rdquo; basis without warranties of uninterrupted
          availability. We may suspend accounts that violate these terms or update the service over
          time. These terms are governed by the laws applicable in {legal.jurisdiction}. Questions
          can be sent to{" "}
          <a
            href={`mailto:${legal.contactEmail}`}
            className="font-medium text-accent hover:underline"
          >
            {legal.contactEmail}
          </a>
          .
        </p>
      </section>
    </LegalPageShell>
  );
}
