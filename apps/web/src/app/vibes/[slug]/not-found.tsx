import { Sparkles } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function CuratedVibeNotFound() {
  return (
    <div className="mx-auto flex max-w-lg flex-col items-center gap-4 py-20 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-elevated text-accent">
        <Sparkles className="h-6 w-6" aria-hidden="true" />
      </div>
      <h1 className="font-display text-2xl font-semibold text-ink">Curated vibe not found</h1>
      <p className="text-sm leading-relaxed text-ink-secondary">
        We could not find a published collection at this link. Browse all curated movie vibes or
        head back to Reel.
      </p>
      <div className="flex flex-wrap justify-center gap-3 pt-2">
        <Button asChild size="lg" className="min-h-11">
          <Link href="/vibes" prefetch={false}>
            Browse curated vibes
          </Link>
        </Button>
        <Button asChild variant="outline" size="lg" className="min-h-11">
          <Link href="/" prefetch={false}>
            Back to home
          </Link>
        </Button>
      </div>
    </div>
  );
}
