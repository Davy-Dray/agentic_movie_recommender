import { ImageResponse } from "next/og";

export const runtime = "nodejs";
export const alt = "Curated Movie Vibes on Reel";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const FEATURED_MOODS = [
  "Rainy Night Neo Noir",
  "Cozy Autumn Mysteries",
  "Philosophical Space Sci Fi",
  "Bittersweet Road Trips",
];

export default function OpenGraphImage() {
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
          CURATED VIBES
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
          Curated Movie Vibes for Tonight
        </div>
        <div style={{ display: "flex", fontSize: "24px", color: "#A89F94" }}>
          Handpicked film collections organized by mood, setting, and feeling.
        </div>
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: "12px" }}>
        {FEATURED_MOODS.map((mood) => (
          <div
            key={mood}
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
            {mood}
          </div>
        ))}
      </div>
    </div>,
    {
      ...size,
    },
  );
}
