"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { AuthCard } from "@/components/auth/auth-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getSafeRedirectPath } from "@/lib/auth/safe-redirect";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export interface SignUpFormProps {
  nextParam: string | null;
}

export function SignUpForm({ nextParam }: SignUpFormProps) {
  const router = useRouter();
  const safeNext = getSafeRedirectPath(nextParam);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [oauthLoading, setOauthLoading] = useState(false);

  const handleSignUp = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);

    if (password.length < 8) {
      setErrorMessage("Password must be at least 8 characters long.");
      return;
    }

    setSubmitting(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
      });

      if (error) {
        setErrorMessage("Could not create account. Try signing in if you already have one.");
        return;
      }

      if (data.session) {
        router.push(safeNext);
        router.refresh();
        return;
      }

      router.push("/sign-in");
    } catch {
      setErrorMessage("Could not create account right now. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignUp = async () => {
    setErrorMessage(null);
    setOauthLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const callbackUrl = new URL("/auth/callback", window.location.origin);
      callbackUrl.searchParams.set("next", safeNext);
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: callbackUrl.toString(),
        },
      });
      if (error) {
        setErrorMessage("Could not start Google sign up. Please try again.");
        setOauthLoading(false);
      }
    } catch {
      setErrorMessage("Could not start Google sign up. Please try again.");
      setOauthLoading(false);
    }
  };

  return (
    <AuthCard
      title="Create your account"
      description="Seed your taste, save films to your watchlist, and search movies by vibe."
      footer={
        <p>
          Already have an account?{" "}
          <Link
            href={safeNext !== "/" ? `/sign-in?next=${encodeURIComponent(safeNext)}` : "/sign-in"}
            className="font-medium text-accent hover:underline"
          >
            Sign in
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
        onClick={handleGoogleSignUp}
      >
        {oauthLoading ? "Redirecting to Google..." : "Continue with Google"}
      </Button>

      <div className="my-5 flex items-center gap-3 text-xs text-ink-muted">
        <span className="h-px flex-1 bg-border-subtle" aria-hidden="true" />
        <span>or sign up with email</span>
        <span className="h-px flex-1 bg-border-subtle" aria-hidden="true" />
      </div>

      <form onSubmit={handleSignUp} className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="sign-up-email" className="block text-sm font-medium text-ink">
            Email
          </label>
          <Input
            id="sign-up-email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="sign-up-password" className="block text-sm font-medium text-ink">
            Password
          </label>
          <Input
            id="sign-up-password"
            type="password"
            autoComplete="new-password"
            minLength={8}
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="At least 8 characters"
          />
        </div>

        <Button type="submit" className="w-full" disabled={submitting || oauthLoading}>
          {submitting ? "Creating account..." : "Create account"}
        </Button>
      </form>
    </AuthCard>
  );
}
