import type { Metadata } from "next";
import { WatchlistView } from "@/components/library/watchlist-view";

export const metadata: Metadata = {
  title: "Watchlist · Reel",
  description: "Manage your watchlist, watched films, and dismissed recommendations.",
};

export default function WatchlistPage() {
  return <WatchlistView />;
}
