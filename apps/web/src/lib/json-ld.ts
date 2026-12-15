import type { components } from "@movie-app/api-client";

type MovieDetail = components["schemas"]["MovieDetailDto"];
type CuratedVibeSummary = components["schemas"]["CuratedVibeSummaryDto"];
type CuratedVibeDetail = components["schemas"]["CuratedVibeDetailDto"];

/**
 * Serializes a JSON LD object while escaping `<` as `\u003c` so untrusted
 * TMDB or editorial text can never break out of `<script type="application/ld+json">`.
 */
export function serializeJsonLd(data: Record<string, unknown>): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

export function buildWebsiteJsonLd(siteUrl: string): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "Reel",
    url: siteUrl,
    description:
      "Personalized movie recommendations with clear reasons, curated movie vibes, and regional streaming availability.",
  };
}

export function buildMovieJsonLd(movie: MovieDetail, siteUrl: string): Record<string, unknown> {
  const imageBase = movie.imageBaseUrl.replace(/\/+$/, "");
  const imageUrl = movie.posterPath
    ? `${imageBase}/w780${movie.posterPath}`
    : movie.backdropPath
      ? `${imageBase}/w1280${movie.backdropPath}`
      : null;

  const payload: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "Movie",
    name: movie.title,
    url: `${siteUrl}/movies/${movie.slug}`,
  };

  const overview = movie.overview?.trim();
  if (overview) {
    payload.description = overview;
  }

  if (imageUrl) {
    payload.image = imageUrl;
  }

  if (movie.releaseDate) {
    payload.datePublished = movie.releaseDate;
  }

  if (movie.runtimeMinutes !== null && movie.runtimeMinutes > 0) {
    payload.duration = `PT${movie.runtimeMinutes}M`;
  }

  if (movie.genres.length > 0) {
    payload.genre = movie.genres.map((g) => g.name);
  }

  if (movie.credits.directors.length > 0) {
    payload.director = movie.credits.directors.map((d) => ({
      "@type": "Person",
      name: d.name,
    }));
  }

  if (movie.credits.cast.length > 0) {
    payload.actor = movie.credits.cast.slice(0, 10).map((member) => ({
      "@type": "Person",
      name: member.name,
    }));
  }

  if (
    movie.voteAverage !== null &&
    movie.voteAverage > 0 &&
    movie.voteCount !== null &&
    movie.voteCount > 0
  ) {
    payload.aggregateRating = {
      "@type": "AggregateRating",
      ratingValue: Number(movie.voteAverage.toFixed(1)),
      ratingCount: movie.voteCount,
      bestRating: 10,
      worstRating: 1,
    };
  }

  return payload;
}

export function buildCuratedVibesDirectoryJsonLd(
  vibes: readonly CuratedVibeSummary[],
  siteUrl: string,
): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: "Curated Movie Vibes · Reel",
    url: `${siteUrl}/vibes`,
    description:
      "Handpicked movie collections organized by mood, setting, and feeling with clear reasons to watch.",
    mainEntity: {
      "@type": "ItemList",
      itemListElement: vibes.map((vibe, index) => ({
        "@type": "ListItem",
        position: index + 1,
        name: vibe.title,
        url: `${siteUrl}/vibes/${vibe.slug}`,
      })),
    },
  };
}

export function buildCuratedVibeDetailJsonLd(
  vibe: CuratedVibeDetail,
  siteUrl: string,
): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: vibe.title,
    url: `${siteUrl}/vibes/${vibe.slug}`,
    description: vibe.description,
    mainEntity: {
      "@type": "ItemList",
      itemListElement: vibe.items.map((item) => ({
        "@type": "ListItem",
        position: item.rank,
        name: item.movie.title,
        url: `${siteUrl}/movies/${item.movie.slug}`,
      })),
    },
  };
}
