"use client";

import { useRouter } from "next/navigation";
import { ErrorState } from "@/components/feedback/error-state";

export interface CuratedVibeErrorProps {
  title?: string;
  description: string;
}

export function CuratedVibeError({
  title = "Could not load curated vibes",
  description,
}: CuratedVibeErrorProps) {
  const router = useRouter();

  return (
    <div className="py-8">
      <ErrorState
        title={title}
        description={description}
        retryLabel="Try again"
        onRetry={() => router.refresh()}
      />
    </div>
  );
}
