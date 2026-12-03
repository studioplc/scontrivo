import { ImageResponse } from "next/og";
import { BRAND, BRAND_COLORS } from "@/lib/brand";
import en from "@/marketing/dictionaries/en";

export const alt = en.meta.ogAlt;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const C = BRAND_COLORS;

/** Open Graph card: logo, signature and a product preview (fictional example, labelled). */
export default function OpengraphImage() {
  const row = (label: string, value: string) => (
    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 20, marginTop: 10 }}>
      <span style={{ color: "#475569" }}>{label}</span>
      <span style={{ color: C.midnight, fontWeight: 600 }}>{value}</span>
    </div>
  );
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          background: C.midnight,
          backgroundImage: `radial-gradient(circle at 18% 0%, rgba(101,88,245,0.55), transparent 55%), radial-gradient(circle at 95% 90%, rgba(140,128,255,0.35), transparent 50%)`,
          padding: "64px 72px",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: 600 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <svg width="56" height="56" viewBox="0 0 32 32">
              <rect width="32" height="32" rx="9" fill={C.electric} />
              <g fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <path d="M8 12.5V10a2 2 0 0 1 2-2h2.5M19.5 8H22a2 2 0 0 1 2 2v2.5M24 19.5V22a2 2 0 0 1-2 2h-2.5M12.5 24H10a2 2 0 0 1-2-2v-2.5" />
                <path d="m11.8 16.2 2.9 2.9 5.6-6" />
              </g>
            </svg>
            <div style={{ display: "flex", fontSize: 40, fontWeight: 700, color: "#fff", letterSpacing: -1.5 }}>
              {BRAND.name.toLowerCase()}
              <span style={{ color: C.lavender }}>.</span>
            </div>
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", fontSize: 76, fontWeight: 700, color: "#fff", lineHeight: 1.02, letterSpacing: -3 }}>Your expenses.</div>
            <div style={{ display: "flex", fontSize: 76, fontWeight: 700, color: "#B4ABFF", lineHeight: 1.02, letterSpacing: -3 }}>On autopilot.</div>
            <div style={{ display: "flex", marginTop: 28, fontSize: 26, color: "rgba(255,255,255,0.78)", lineHeight: 1.35 }}>
              AI receipt scanner & expense management — multi-currency, reports, AI by Mistral.
            </div>
          </div>
        </div>

        <div style={{ display: "flex", flex: 1, alignItems: "center", justifyContent: "flex-end" }}>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              width: 400,
              background: "#fff",
              borderRadius: 28,
              padding: 32,
              boxShadow: "0 40px 80px -20px rgba(0,0,0,0.6)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
              <div style={{ display: "flex", width: 48, height: 48, borderRadius: 14, background: "#EFEDFF", alignItems: "center", justifyContent: "center", color: C.electric }}>
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={C.electric} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2M7 2v20M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7" />
                </svg>
              </div>
              <div style={{ display: "flex", flexDirection: "column" }}>
                <span style={{ fontSize: 22, fontWeight: 700, color: C.midnight }}>Lotus Garden Kitchen</span>
                <span style={{ fontSize: 17, color: "#475569" }}>Restaurant</span>
              </div>
            </div>
            <div style={{ display: "flex", fontSize: 52, fontWeight: 700, color: C.midnight, marginTop: 22, letterSpacing: -2 }}>HK$ 495.00</div>
            {row("Date", "Nov 28, 2026")}
            {row("Category", "Meals & entertainment")}
            <div style={{ display: "flex", gap: 10, marginTop: 22 }}>
              <span style={{ display: "flex", background: "#E7F8F1", color: "#047857", borderRadius: 999, padding: "6px 14px", fontSize: 17, fontWeight: 700, alignItems: "center", gap: 6 }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#047857" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M20 6 9 17l-5-5" />
                </svg>
                Validated
              </span>
              <span style={{ display: "flex", background: "#EFEDFF", color: "#4338CA", borderRadius: 999, padding: "6px 14px", fontSize: 17, fontWeight: 700 }}>Read by AI</span>
            </div>
            <div style={{ display: "flex", marginTop: 20, fontSize: 14, color: "#64748B" }}>Fictional example</div>
          </div>
        </div>
      </div>
    ),
    size,
  );
}
