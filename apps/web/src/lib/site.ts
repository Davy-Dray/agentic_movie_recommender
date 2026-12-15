/**
 * Server only canonical site URL resolver for metadataBase, canonical links,
 * Schema.org JSON LD, robots.txt, and sitemap.xml.
 * Do not import into Client Components (VERCEL_* env vars are server only).
 */
export function getSiteUrl(): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configured) {
    return configured.replace(/\/+$/, "");
  }

  const productionHost = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (productionHost) {
    const cleanHost = productionHost.replace(/^https?:\/\//, "").replace(/\/+$/, "");
    return `https://${cleanHost}`;
  }

  const previewHost = process.env.VERCEL_URL?.trim();
  if (previewHost) {
    const cleanHost = previewHost.replace(/^https?:\/\//, "").replace(/\/+$/, "");
    return `https://${cleanHost}`;
  }

  return "http://localhost:3000";
}
