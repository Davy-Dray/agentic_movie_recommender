"use client";

import { useTheme } from "next-themes";
import { Toaster as SonnerToaster } from "sonner";

export function Toaster() {
  const { resolvedTheme } = useTheme();
  const theme = resolvedTheme === "light" ? "light" : "dark";

  return (
    <SonnerToaster
      theme={theme}
      position="bottom-right"
      toastOptions={{
        classNames: {
          toast: "rounded-xl border border-border-subtle bg-elevated text-ink shadow-lg font-sans",
          description: "text-ink-secondary",
          actionButton: "bg-accent text-on-accent",
          cancelButton: "bg-surface text-ink-secondary",
        },
      }}
    />
  );
}
