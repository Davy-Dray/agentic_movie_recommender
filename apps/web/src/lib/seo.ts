import type { Metadata } from "next";

export interface BuildPageMetadataOptions {
  title: string;
  description: string;
  canonicalPath: string;
  ogType?: "website" | "video.movie";
  ogImageUrl?: string | null;
  ogImageAlt?: string;
  robots?: Metadata["robots"];
}

/**
 * Builds consistent Next.js page metadata so child routes never lose
 * `openGraph.siteName` or `twitter.card` under Next.js shallow metadata merging.
 */
export function buildPageMetadata(options: BuildPageMetadataOptions): Metadata {
  const openGraph: NonNullable<Metadata["openGraph"]> = {
    type: options.ogType ?? "website",
    siteName: "Reel",
    title: options.title,
    description: options.description,
    url: options.canonicalPath,
  };

  const twitter: NonNullable<Metadata["twitter"]> = {
    card: "summary_large_image",
    title: options.title,
    description: options.description,
  };

  if (options.ogImageUrl) {
    openGraph.images = [
      {
        url: options.ogImageUrl,
        alt: options.ogImageAlt ?? options.title,
      },
    ];
    twitter.images = [options.ogImageUrl];
  }

  return {
    title: options.title,
    description: options.description,
    alternates: {
      canonical: options.canonicalPath,
    },
    openGraph,
    twitter,
    ...(options.robots ? { robots: options.robots } : {}),
  };
}
