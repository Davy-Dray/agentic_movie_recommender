import { ImageResponse } from "next/og";

export const runtime = "nodejs";
export const alt = "Reel — Personalized Movie Recommendations";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const HIGHLIGHTS = [
  "Personalized AI Picks",
  "Curated Movie Vibes",
  "Where to Stream",
  "Letterboxd Import",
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
              width: "44px",
              height: "44px",
              borderRadius: "10px",
              backgroundColor: "#F5A623",
              color: "#0D0B0A",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "24px",
              fontWeight: 700,
            }}
          >
            R
          </div>
          <span style={{ fontSize: "30px", fontWeight: 700, letterSpacing: "-0.02em" }}>Reel</span>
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
          CURATED BY YOUR TASTE
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
        <div
          style={{
            display: "flex",
            fontSize: "56px",
            fontWeight: 700,
            lineHeight: 1.08,
            letterSpacing: "-0.02em",
            color: "#F5F0E8",
          }}
        >
          Find tonight&apos;s film with reasons that actually fit your taste.
        </div>
        <div style={{ display: "flex", fontSize: "24px", color: "#A89F94" }}>
          Personalized recommendations, natural language vibe search, and curated cinema
          collections.
        </div>
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: "12px" }}>
        {HIGHLIGHTS.map((item) => (
          <div
            key={item}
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
            {item}
          </div>
        ))}
      </div>
    </div>,
    {
      ...size,
    },
  );
}
