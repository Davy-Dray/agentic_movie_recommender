"use client";

import Link from "next/link";
import { type FormEvent, useState } from "react";
import { AuthCard } from "@/components/auth/auth-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitting(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const redirectTo = `${window.location.origin}/auth/callback?next=/reset-password`;
      await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo });
    } catch {
      // Always show neutral confirmation copy to avoid account enumeration.
    } finally {
      setSubmitting(false);
      setSubmitted(true);
    }
  };

  return (
    <AuthCard
      title="Reset your password"
      description="Enter your email address and we will send you a password reset link."
      footer={
        <p>
          Remembered your password?{" "}
          <Link href="/sign-in" className="font-medium text-accent hover:underline">
            Back to sign in
          </Link>
        </p>
      }
    >
      {submitted ? (
        <div
          role="status"
          className="rounded-lg border border-positive/30 bg-elevated p-4 text-sm leading-relaxed text-ink"
        >
          If an account exists for <span className="font-medium">{email.trim()}</span>, a password
          reset link is on its way. Check your inbox and spam folder.
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="forgot-email" className="block text-sm font-medium text-ink">
              Email
            </label>
            <Input
              id="forgot-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
            />
          </div>

          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting ? "Sending reset link..." : "Send reset link"}
          </Button>
        </form>
      )}
    </AuthCard>
  );
}
