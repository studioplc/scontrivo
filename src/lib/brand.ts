/** DolceBazar brand. Name/colours can still be overridden at build time for a white-label install. */
export const BRAND = {
  name: process.env.NEXT_PUBLIC_BRAND_NAME ?? "DolceBazar",
  short: process.env.NEXT_PUBLIC_BRAND_SHORT ?? "DolceBazar",
  /** Main signature (EN) and functional signature. */
  signature: "Your expenses. On autopilot.",
  functional: "Capture. Understand. Done.",
  /** In-app tagline (the app UI is French). */
  tagline: "Photographiez. DolceBazar s’occupe du reste.",
  themeColor: "#6558F5",
  domain: "dolcebazar.com", // target domain — availability to be confirmed before purchase
};

/** Brand palette (brand book v1.1). CSS tokens in globals.css mirror these values. */
export const BRAND_COLORS = {
  midnight: "#111827",
  electric: "#6558F5",
  lavender: "#8C80FF",
  mint: "#10B981",
  cloud: "#F8FAFC",
  slate: "#64748B",
  white: "#FFFFFF",
} as const;
