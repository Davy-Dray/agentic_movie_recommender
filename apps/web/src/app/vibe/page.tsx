import type { Metadata } from "next";
import { VibeSearchView } from "@/components/vibe/vibe-search-view";

export const metadata: Metadata = {
  title: "Vibe search · Reel",
  description: "Describe a mood, setting, or feeling and discover matching films.",
};

function sanitizeInitialPrompt(raw: string | string[] | undefined): string {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (typeof value !== "string") {
    return "";
  }
  let cleaned = "";
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code === 0x09 || code === 0x0a || code === 0x0d) {
      cleaned += " ";
    } else if (code >= 0x20 && code !== 0x7f) {
      cleaned += value[i] ?? "";
    }
  }
  const normalized = cleaned.replace(/\s+/g, " ").trim().slice(0, 300);
  return normalized.length >= 3 ? normalized : "";
}

export default async function VibeSearchPage({
  searchParams,
}: {
  searchParams: Promise<{ prompt?: string | string[] }>;
}) {
  const params = await searchParams;
  const initialPrompt = sanitizeInitialPrompt(params.prompt);
  return <VibeSearchView initialPrompt={initialPrompt} />;
}
