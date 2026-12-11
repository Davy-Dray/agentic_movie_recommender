import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Load movie posters directly from TMDB image CDN without exhausting Vercel image quotas.
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
