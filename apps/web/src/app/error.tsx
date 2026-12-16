"use client";

import * as Sentry from "@sentry/nextjs";
import { AlertCircle, Home, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";

export interface ErrorPageProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function ErrorPage({ error, reset }: ErrorPageProps) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <div
      role="alert"
      className="mx-auto my-12 flex max-w-lg flex-col items-center rounded-2xl border border-border-subtle bg-surface p-8 text-center"
    >
      <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-elevated text-danger">
        <AlertCircle className="h-6 w-6" aria-hidden="true" />
      </span>
      <h1 className="mt-4 font-display text-2xl font-semibold text-ink">Something went wrong</h1>
      <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
        We hit an unexpected snag loading this view. You can retry right now or head back to the
        home feed.
      </p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <Button type="button" onClick={reset}>
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          Try again
        </Button>
        <Button asChild variant="outline">
          <Link href="/" prefetch={false}>
            <Home className="h-4 w-4" aria-hidden="true" />
            Back to home
          </Link>
        </Button>
      </div>
    </div>
  );
}
