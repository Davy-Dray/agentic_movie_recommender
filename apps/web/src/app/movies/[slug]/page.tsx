import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MovieDetailError } from "@/components/movie/movie-detail-error";
import { MovieDetailView } from "@/components/movie/movie-detail-view";
import { JsonLd } from "@/components/seo/json-ld";
import { buildMovieJsonLd } from "@/lib/json-ld";
import { fetchMovieBySlug } from "@/lib/public-movie";
import { buildPageMetadata } from "@/lib/seo";
import { getSiteUrl } from "@/lib/site";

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
  const imageBase = movie.imageBaseUrl.replace(/\/+$/, "");
  const ogImageUrl = movie.backdropPath
    ? `${imageBase}/w1280${movie.backdropPath}`
    : movie.posterPath
      ? `${imageBase}/w780${movie.posterPath}`
      : null;

  return buildPageMetadata({
    title,
    description,
    canonicalPath: `/movies/${movie.slug}`,
    ogType: "video.movie",
    ogImageUrl,
    ogImageAlt: movie.title,
  });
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

  const siteUrl = getSiteUrl();

  return (
    <>
      <JsonLd data={buildMovieJsonLd(result.movie, siteUrl)} />
      <MovieDetailView movie={result.movie} />
    </>
  );
}
