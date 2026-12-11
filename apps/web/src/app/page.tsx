import { Film, Sparkles } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export default function HomePage() {
  const isDev = process.env.NODE_ENV !== "production";

  return (
    <section className="flex flex-col items-start gap-6 py-8 sm:py-14">
      <Badge variant="default">
        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
        Warm Cinema Editorial
      </Badge>
      <div className="max-w-2xl space-y-3">
        <h1 className="font-display text-3xl leading-tight font-semibold tracking-tight text-ink sm:text-4xl">
          Find tonight&apos;s film with reasons that actually fit your taste.
        </h1>
        <p className="text-base leading-relaxed text-ink-secondary">
          The foundation stack, database schema, and UI design system are wired and ready for Slice
          1 (authentication, catalog sync, swipe onboarding, and personalized feed).
        </p>
      </div>
      {isDev ? (
        <Button asChild>
          <Link href="/design-system" prefetch={false}>
            <Film className="h-4 w-4" aria-hidden="true" />
            Open design system preview
          </Link>
        </Button>
      ) : null}
    </section>
  );
}
