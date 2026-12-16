"use client";

import { Button } from "@/components/ui/button";
import { OPEN_COOKIE_PREFERENCES_EVENT } from "@/lib/legal";

export interface CookiePreferencesButtonProps {
  variant?: "link" | "button";
  label?: string;
}

export function CookiePreferencesButton({
  variant = "button",
  label = "Cookie preferences",
}: CookiePreferencesButtonProps) {
  const handleOpen = () => {
    window.dispatchEvent(new CustomEvent(OPEN_COOKIE_PREFERENCES_EVENT));
  };

  if (variant === "link") {
    return (
      <button
        type="button"
        onClick={handleOpen}
        className="cursor-pointer rounded text-xs text-ink-secondary underline-offset-4 transition-colors hover:text-ink hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        {label}
      </button>
    );
  }

  return (
    <Button type="button" variant="outline" size="sm" onClick={handleOpen}>
      {label}
    </Button>
  );
}
