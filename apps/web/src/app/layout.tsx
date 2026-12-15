import type { Metadata } from "next";
import { Fraunces, Inter } from "next/font/google";
import type { ReactNode } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { Providers } from "@/components/providers";
import { getSiteUrl } from "@/lib/site";
import "./globals.css";

const fraunces = Fraunces({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-fraunces",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(getSiteUrl()),
  title: "Reel · Personalized Movie Recommendations",
  description:
    "Personalized movie recommendations with clear reasons, curated movie vibes, and natural language vibe search.",
  openGraph: {
    siteName: "Reel",
    type: "website",
    title: "Reel · Personalized Movie Recommendations",
    description:
      "Personalized movie recommendations with clear reasons, curated movie vibes, and natural language vibe search.",
  },
  twitter: {
    card: "summary_large_image",
    title: "Reel · Personalized Movie Recommendations",
    description:
      "Personalized movie recommendations with clear reasons, curated movie vibes, and natural language vibe search.",
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${fraunces.variable} ${inter.variable}`} suppressHydrationWarning>
      <body
        className="min-h-screen bg-canvas font-sans text-ink antialiased"
        suppressHydrationWarning
      >
        <Providers>
          <AppShell>{children}</AppShell>
        </Providers>
      </body>
    </html>
  );
}
