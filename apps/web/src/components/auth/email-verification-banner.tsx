"use client";

import { Mail, X } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export interface EmailVerificationBannerProps {
  userId: string;
  email: string;
}

export function EmailVerificationBanner({ userId, email }: EmailVerificationBannerProps) {
  const storageKey = `reel:verify-banner-dismissed:${userId}`;
  const [dismissed, setDismissed] = useState(true);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    try {
      setDismissed(sessionStorage.getItem(storageKey) === "1");
    } catch {
      setDismissed(false);
    }
  }, [storageKey]);

  if (dismissed) {
    return null;
  }

  const handleDismiss = () => {
    setDismissed(true);
    try {
      sessionStorage.setItem(storageKey, "1");
    } catch {
      // Ignore storage errors in private browsing.
    }
  };

  const handleResend = async () => {
    setSending(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.resend({ type: "signup", email });
      if (error) {
        toast.error(error.message);
      } else {
        toast.success("Verification email sent. Check your inbox.");
      }
    } catch {
      toast.error("Could not resend verification email. Please try again.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      role="status"
      className="border-b border-border-subtle bg-elevated px-4 py-2.5 text-sm text-ink"
    >
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 sm:px-2 lg:px-4">
        <div className="flex items-center gap-2.5">
          <Mail className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
          <p className="text-ink-secondary">
            Verify <span className="font-medium text-ink">{email}</span> to keep password recovery
            and account notifications working smoothly.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={sending}
            onClick={handleResend}
          >
            {sending ? "Sending..." : "Resend verification email"}
          </Button>
          <button
            type="button"
            aria-label="Dismiss email verification banner"
            onClick={handleDismiss}
            className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg text-ink-secondary transition-colors hover:bg-surface hover:text-ink"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
