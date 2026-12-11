import type { Metadata } from "next";
import { SignInForm } from "./sign-in-form";

export const metadata: Metadata = {
  title: "Sign in — Reel",
};

interface SignInPageProps {
  searchParams: Promise<{ next?: string; authError?: string }>;
}

export default async function SignInPage({ searchParams }: SignInPageProps) {
  const params = await searchParams;
  return <SignInForm nextParam={params.next ?? null} authError={params.authError ?? null} />;
}
