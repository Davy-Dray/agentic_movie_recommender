import type { Metadata } from "next";
import { VibeSearchView } from "@/components/vibe/vibe-search-view";

export const metadata: Metadata = {
  title: "Vibe search · Reel",
  description: "Describe a mood, setting, or feeling and discover matching films.",
};

export default function VibeSearchPage() {
  return <VibeSearchView />;
}
