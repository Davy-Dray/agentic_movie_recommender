import { ImageResponse } from "next/og";
import { fetchCuratedVibeBySlug } from "@/lib/public-vibes";

export const runtime = "nodejs";
export const alt = "Curated Movie Vibe on Reel";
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
  const result = await fetchCuratedVibeBySlug(slug);

  if (result.kind === "not_found") {
    return new Response(null, {
      status: 404,
      headers: { "Cache-Control": "no-store" },
    });
  }

  const vibe = result.kind === "ok" ? result.vibe : null;
  const titleText = vibe ? truncate(vibe.title, 72) : "Curated Movie Vibe";
  const descText = vibe
    ? truncate(vibe.description, 130)
    : "Handpicked movie recommendations organized by mood and feeling.";
  const countText = vibe
    ? `${vibe.items.length} ${vibe.items.length === 1 ? "film" : "films"}`
    : "Curated cinema picks";
  const featuredTitles = vibe ? vibe.items.slice(0, 4).map((i) => i.movie.title) : [];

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
          {`CURATED VIBE · ${countText.toUpperCase()}`}
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
        <div
          style={{
            display: "flex",
            fontSize: "52px",
            fontWeight: 700,
            lineHeight: 1.1,
            letterSpacing: "-0.02em",
            color: "#F5F0E8",
          }}
        >
          {titleText}
        </div>
        <div style={{ display: "flex", fontSize: "24px", lineHeight: 1.35, color: "#A89F94" }}>
          {descText}
        </div>
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: "12px" }}>
        {featuredTitles.length > 0 ? (
          featuredTitles.map((filmTitle) => (
            <div
              key={filmTitle}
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
              {truncate(filmTitle, 32)}
            </div>
          ))
        ) : (
          <div style={{ display: "flex", fontSize: "20px", color: "#A89F94" }}>
            Discover tonight&apos;s film on Reel
          </div>
        )}
      </div>
    </div>,
    {
      ...size,
      headers: {
        "Cache-Control": vibe ? "public, max-age=3600" : "no-store",
      },
    },
  );
}
