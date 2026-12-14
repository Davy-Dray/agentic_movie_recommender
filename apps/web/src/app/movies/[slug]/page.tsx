import type { components } from "@movie-app/api-client";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { MovieDetailError } from "@/components/movie/movie-detail-error";
import { MovieDetailView } from "@/components/movie/movie-detail-view";
import { getApiBaseUrl } from "@/lib/api";

type MovieDetail = components["schemas"]["MovieDetailDto"];

type FetchMovieResult =
  | { kind: "ok"; movie: MovieDetail }
  | { kind: "not_found" }
  | { kind: "error"; message: string };

const SSR_TIMEOUT_MS = 8_000;

const fetchMovieBySlug = cache(async (slug: string): Promise<FetchMovieResult> => {
  const baseUrl = getApiBaseUrl().replace(/\/$/, "");
  const url = `${baseUrl}/v1/movies/${encodeURIComponent(slug)}?region=US`;

  try {
    const res = await fetch(url, {
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(SSR_TIMEOUT_MS),
    });

    if (res.status === 404) {
      return { kind: "not_found" };
    }
    if (!res.ok) {
      return {
        kind: "error",
        message: "The movie catalog is temporarily unavailable. Please try again shortly.",
      };
    }

    const movie = (await res.json()) as MovieDetail;
    return { kind: "ok", movie };
  } catch {
    return {
      kind: "error",
      message: "Could not reach the movie catalog right now. Please try again in a moment.",
    };
  }
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const result = await fetchMovieBySlug(slug);

  if (result.kind !== "ok") {
    return {
      title: "Movie · Reel",
      description: "Explore film details, cast, and regional streaming availability on Reel.",
    };
  }

  const { movie } = result;
  const title = movie.releaseYear
    ? `${movie.title} (${movie.releaseYear}) · Reel`
    : `${movie.title} · Reel`;
  const description =
    movie.overview?.trim() || `See cast, runtime, and where to stream ${movie.title} on Reel.`;

  return {
    title,
    description,
  };
}

export default async function MovieDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const result = await fetchMovieBySlug(slug);

  if (result.kind === "not_found") {
    notFound();
  }

  if (result.kind === "error") {
    return <MovieDetailError description={result.message} />;
  }

  return <MovieDetailView movie={result.movie} />;
}
