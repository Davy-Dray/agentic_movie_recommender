"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { AuthCard } from "@/components/auth/auth-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { captureEvent, setOAuthAnalyticsIntent } from "@/lib/analytics";
import { getSafeRedirectPath } from "@/lib/auth/safe-redirect";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export interface SignInFormProps {
  nextParam: string | null;
  authError: string | null;
}

export function SignInForm({ nextParam, authError }: SignInFormProps) {
  const router = useRouter();
  const safeNext = getSafeRedirectPath(nextParam);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(
    authError === "callback" || authError === "confirm"
      ? "That sign in or verification link expired or could not be completed. Please try again."
      : null,
  );
  const [submitting, setSubmitting] = useState(false);
  const [oauthLoading, setOauthLoading] = useState(false);

  const handlePasswordSignIn = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);
    setSubmitting(true);

    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error) {
        if (error.code === "email_not_confirmed") {
          setErrorMessage("Please confirm your email address before signing in.");
        } else {
          setErrorMessage("Invalid email or password.");
        }
        return;
      }

      captureEvent("auth_signed_in", { method: "email" });
      router.push(safeNext);
      router.refresh();
    } catch {
      setErrorMessage("Could not sign in right now. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorMessage(null);
    setOauthLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const callbackUrl = new URL("/auth/callback", window.location.origin);
      callbackUrl.searchParams.set("next", safeNext);
      setOAuthAnalyticsIntent("sign_in");
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: callbackUrl.toString(),
        },
      });
      if (error) {
        setErrorMessage("Could not start Google sign in. Please try again.");
        setOauthLoading(false);
      }
    } catch {
      setErrorMessage("Could not start Google sign in. Please try again.");
      setOauthLoading(false);
    }
  };

  return (
    <AuthCard
      title="Welcome back"
      description="Sign in to see your personalized film recommendations, watchlist, and vibe searches."
      footer={
        <p>
          New to Reel?{" "}
          <Link
            href={safeNext !== "/" ? `/sign-up?next=${encodeURIComponent(safeNext)}` : "/sign-up"}
            className="font-medium text-accent hover:underline"
          >
            Create an account
          </Link>
        </p>
      }
    >
      {errorMessage ? (
        <div
          role="alert"
          className="mb-4 rounded-lg border border-danger/30 bg-elevated px-3.5 py-2.5 text-sm text-danger"
        >
          {errorMessage}
        </div>
      ) : null}

      <Button
        type="button"
        variant="outline"
        className="w-full"
        disabled={oauthLoading || submitting}
        onClick={handleGoogleSignIn}
      >
        {oauthLoading ? "Redirecting to Google..." : "Continue with Google"}
      </Button>

      <div className="my-5 flex items-center gap-3 text-xs text-ink-muted">
        <span className="h-px flex-1 bg-border-subtle" aria-hidden="true" />
        <span>or continue with email</span>
        <span className="h-px flex-1 bg-border-subtle" aria-hidden="true" />
      </div>

      <form onSubmit={handlePasswordSignIn} className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="sign-in-email" className="block text-sm font-medium text-ink">
            Email
          </label>
          <Input
            id="sign-in-email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label htmlFor="sign-in-password" className="block text-sm font-medium text-ink">
              Password
            </label>
            <Link
              href="/forgot-password"
              className="text-xs font-medium text-accent hover:underline"
            >
              Forgot password?
            </Link>
          </div>
          <Input
            id="sign-in-password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Your password"
          />
        </div>

        <Button type="submit" className="w-full" disabled={submitting || oauthLoading}>
          {submitting ? "Signing in..." : "Sign in"}
        </Button>
      </form>
    </AuthCard>
  );
}
