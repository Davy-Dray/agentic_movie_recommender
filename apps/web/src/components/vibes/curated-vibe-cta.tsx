"use client";

import { Sparkles, UserPlus } from "lucide-react";
import Link from "next/link";
import { useSupabaseUser } from "@/components/auth/use-auth-session";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { captureEvent } from "@/lib/analytics";

export interface CuratedVibeCtaProps {
  slug: string;
  prompt: string;
}

export function CuratedVibeCta({ slug, prompt }: CuratedVibeCtaProps) {
  const { user, loading } = useSupabaseUser();

  if (loading) {
    return (
      <div className="flex flex-wrap items-center gap-3 pt-1" aria-hidden="true">
        <Skeleton className="h-11 w-52 rounded-lg" />
      </div>
    );
  }

  if (user) {
    return (
      <div className="flex flex-wrap items-center gap-3 pt-1">
        <Button asChild size="lg" className="min-h-11">
          <Link
            href={`/vibe?prompt=${encodeURIComponent(prompt)}`}
            prefetch={false}
            onClick={() => captureEvent("curated_vibe_cta_clicked", { slug })}
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            Try this vibe in Vibe search
          </Link>
        </Button>
      </div>
    );
  }

  const nextParam = encodeURIComponent(`/vibes/${slug}`);

  return (
    <div className="flex flex-wrap items-center gap-3 pt-1">
      <Button asChild size="lg" className="min-h-11">
        <Link
          href={`/sign-up?next=${nextParam}`}
          prefetch={false}
          onClick={() => captureEvent("curated_vibe_cta_clicked", { slug })}
        >
          <UserPlus className="h-4 w-4" aria-hidden="true" />
          Create free account
        </Link>
      </Button>
      <Button asChild variant="outline" size="lg" className="min-h-11">
        <Link href={`/sign-in?next=${nextParam}`} prefetch={false}>
          Sign in
        </Link>
      </Button>
    </div>
  );
}
