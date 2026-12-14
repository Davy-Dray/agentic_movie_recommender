import type { Metadata } from "next";
import { LetterboxdImportCard } from "@/components/imports/letterboxd-import-card";
import { SwipeDeck } from "@/components/onboarding/swipe-deck";

export const metadata: Metadata = {
  title: "Seed your taste · Reel",
  description:
    "Swipe through curated films or import your Letterboxd ratings to personalize your Reel recommendations.",
};

export default function OnboardingPage() {
  return (
    <div className="space-y-8 pb-6">
      <SwipeDeck />
      <div className="mx-auto max-w-md">
        <LetterboxdImportCard variant="onboarding" />
      </div>
    </div>
  );
}
