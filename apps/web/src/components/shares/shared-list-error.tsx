"use client";

import { useRouter } from "next/navigation";
import { ErrorState } from "@/components/feedback/error-state";

export interface SharedListErrorProps {
  description?: string;
}

export function SharedListError({
  description = "Could not load this shared list right now. Please try again in a moment.",
}: SharedListErrorProps) {
  const router = useRouter();

  return (
    <div className="mx-auto max-w-xl py-12">
      <ErrorState
        title="Could not load shared list"
        description={description}
        onRetry={() => router.refresh()}
      />
    </div>
  );
}
