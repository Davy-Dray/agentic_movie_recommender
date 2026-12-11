import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Keep dev output separate from production `.next` so `pnpm build` never clobbers a running `next dev` server.
  distDir: process.env.NODE_ENV === "development" ? ".next-dev" : ".next",
  // Load movie posters directly from TMDB image CDN without exhausting Vercel image quotas.
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
