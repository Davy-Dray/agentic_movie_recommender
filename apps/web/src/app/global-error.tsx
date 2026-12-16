"use client";

import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";
import "./globals.css";

export interface GlobalErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function GlobalError({ error, reset }: GlobalErrorProps) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="en" className="dark">
      <body className="flex min-h-screen items-center justify-center bg-canvas px-4 font-sans text-ink antialiased">
        <main
          role="alert"
          className="w-full max-w-lg rounded-2xl border border-border-subtle bg-surface p-8 text-center"
        >
          <h1 className="font-display text-2xl font-semibold text-ink">Something went wrong</h1>
          <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
            Reel ran into an unexpected error. Try reloading the screen or return to the home page.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={reset}
              className="inline-flex min-h-10 cursor-pointer items-center justify-center rounded-lg bg-accent px-4 py-2 text-sm font-medium text-on-accent transition-opacity hover:opacity-90"
            >
              Try again
            </button>
            <a
              href="/"
              className="inline-flex min-h-10 items-center justify-center rounded-lg border border-border-strong bg-elevated px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-surface"
            >
              Back to home
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
