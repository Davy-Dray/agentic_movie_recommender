import { ImageResponse } from "next/og";
import { fetchMovieBySlug } from "@/lib/public-movie";

export const runtime = "nodejs";
export const alt = "Movie details on Reel";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

function truncate(text: string, max: number): string {
  if (text.length <= max) {
    return text;
  }
  return `${text.slice(0, max - 1).trimEnd()}…`;
}

export default async function OpenGraphImage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const result = await fetchMovieBySlug(slug);

  if (result.kind === "not_found") {
    return new Response(null, {
      status: 404,
      headers: { "Cache-Control": "no-store" },
    });
  }

  const movie = result.kind === "ok" ? result.movie : null;
  const titleText = movie ? truncate(movie.title, 72) : "Explore Cinema on Reel";
  const subtitleParts: string[] = [];
  if (movie?.releaseYear) {
    subtitleParts.push(String(movie.releaseYear));
  }
  if (movie?.runtimeMinutes && movie.runtimeMinutes > 0) {
    const hours = Math.floor(movie.runtimeMinutes / 60);
    const mins = movie.runtimeMinutes % 60;
    subtitleParts.push(hours > 0 ? `${hours}h ${mins}m` : `${mins}m`);
  }
  const subtitleText =
    subtitleParts.length > 0
      ? subtitleParts.join(" · ")
      : "Cast, synopsis, and regional streaming availability";
  const genres = movie ? movie.genres.slice(0, 4).map((g) => g.name) : [];

  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        backgroundColor: "#0D0B0A",
        color: "#F5F0E8",
        padding: "56px 64px",
        fontFamily: "sans-serif",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
          <div
            style={{
              width: "40px",
              height: "40px",
              borderRadius: "10px",
              backgroundColor: "#F5A623",
              color: "#0D0B0A",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "22px",
              fontWeight: 700,
            }}
          >
            R
          </div>
          <span style={{ fontSize: "28px", fontWeight: 700, letterSpacing: "-0.02em" }}>Reel</span>
        </div>

        <div
          style={{
            display: "flex",
            padding: "8px 18px",
            borderRadius: "999px",
            border: "1px solid #3A322C",
            backgroundColor: "#181512",
            color: "#F5A623",
            fontSize: "16px",
            fontWeight: 600,
            letterSpacing: "0.08em",
          }}
        >
          FILM GUIDE
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
        <div
          style={{
            display: "flex",
            fontSize: "54px",
            fontWeight: 700,
            lineHeight: 1.1,
            letterSpacing: "-0.02em",
            color: "#F5F0E8",
          }}
        >
          {titleText}
        </div>
        <div style={{ display: "flex", fontSize: "24px", color: "#A89F94" }}>{subtitleText}</div>
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: "12px" }}>
        {genres.length > 0 ? (
          genres.map((genre) => (
            <div
              key={genre}
              style={{
                display: "flex",
                padding: "10px 18px",
                borderRadius: "12px",
                backgroundColor: "#181512",
                border: "1px solid #2A2420",
                color: "#E8E0D5",
                fontSize: "20px",
              }}
            >
              {genre}
            </div>
          ))
        ) : (
          <div style={{ display: "flex", fontSize: "20px", color: "#A89F94" }}>
            Where to watch tonight on Reel
          </div>
        )}
      </div>
    </div>,
    {
      ...size,
      headers: {
        "Cache-Control": movie ? "public, max-age=300" : "no-store",
      },
    },
  );
}
