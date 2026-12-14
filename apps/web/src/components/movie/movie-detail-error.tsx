"use client";

import { useRouter } from "next/navigation";
import { ErrorState } from "@/components/feedback/error-state";

export interface MovieDetailErrorProps {
  title?: string;
  description?: string;
}

export function MovieDetailError({
  title = "Could not load this movie",
  description = "The catalog service is temporarily unavailable. Please try again in a moment.",
}: MovieDetailErrorProps) {
  const router = useRouter();

  return (
    <div className="mx-auto max-w-xl py-12">
      <ErrorState title={title} description={description} onRetry={() => router.refresh()} />
    </div>
  );
}
