import type { MetadataRoute } from "next";
import { getSiteUrl } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  const siteUrl = getSiteUrl();

  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/vibes", "/privacy", "/terms", "/cookies"],
        disallow: [
          "/account",
          "/watchlist",
          "/onboarding",
          "/vibe",
          "/auth",
          "/sign-in",
          "/sign-up",
          "/forgot-password",
          "/reset-password",
          "/design-system",
          "/s/",
        ],
      },
    ],
    sitemap: `${siteUrl}/sitemap.xml`,
  };
}
