import type { Metadata } from "next";
import { SwipeDeck } from "@/components/onboarding/swipe-deck";

export const metadata: Metadata = {
  title: "Seed your taste · Reel",
  description: "Swipe through curated films to personalize your Reel movie recommendations.",
};

export default function OnboardingPage() {
  return <SwipeDeck />;
}
