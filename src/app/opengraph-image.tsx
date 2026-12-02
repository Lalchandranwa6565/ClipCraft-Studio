import { ImageResponse } from "next/og";

export const alt = "ClipCraft Studio — Make a little video. Make a big impression.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        padding: "76px",
        color: "#f4f1f8",
        background:
          "radial-gradient(ellipse at 75% 15%, #332b4b 0%, transparent 48%), linear-gradient(140deg, #0b0c10, #15141b)",
        fontFamily: "Arial, sans-serif",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: "14px", color: "#c5ef9e", fontSize: "26px", fontWeight: 700 }}>
        <span style={{ display: "flex", width: "42px", height: "42px", alignItems: "center", justifyContent: "center", borderRadius: "12px", color: "#10120d", background: "#c5ef9e" }}>C</span>
        clipcraft<span style={{ color: "#918d9b" }}>studio</span>
      </div>
      <div style={{ display: "flex", marginTop: "42px", fontSize: "70px", lineHeight: 1.08, fontWeight: 700, letterSpacing: "-4px" }}>
        Make a little video.
        <br />
        Make a big impression.
      </div>
      <div style={{ display: "flex", marginTop: "28px", color: "#b1adba", fontSize: "25px" }}>
        Scroll-stopping app promos, made simple.
      </div>
    </div>,
    size,
  );
}
