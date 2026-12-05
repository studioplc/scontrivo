/**
 * Impekko brand assets — generates every icon / logo file from the single mark definition below.
 * Usage: node scripts/brand-assets.mjs   (then commit public/icons, public/brand, public/favicon.png)
 * Keep MARK in sync with src/components/logo.tsx.
 */
import sharp from "sharp";
import { writeFileSync } from "node:fs";

// Lowercase "i": a perfectly aligned stack of three receipts topped by the emerald dot. 32×32 grid.
const SLABS = [12.6, 17.8, 23].map((y) => ({ x: 12.5, y, w: 7, h: 4, rx: 1.2 }));
const DOT = { cx: 16, cy: 7.6, r: 3.2 };
const GRAD = `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7A6CFF"/><stop offset="1" stop-color="#5544E8"/></linearGradient></defs>`;
const glyph = (ink = "#fff", dot = "#10B981") =>
  `<g>${SLABS.map((s) => `<rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" rx="${s.rx}" fill="${ink}"/>`).join("")}<circle cx="${DOT.cx}" cy="${DOT.cy}" r="${DOT.r}" fill="${dot}"/></g>`;

const icon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">${GRAD}<rect width="32" height="32" rx="9" fill="url(#g)"/>${glyph()}</svg>`;
const maskable = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">${GRAD}<rect width="32" height="32" fill="url(#g)"/><g transform="translate(4.8 4.8) scale(.7)">${glyph()}</g></svg>`;
const font = `font-family="Geist, Inter, -apple-system, Segoe UI, Helvetica, Arial, sans-serif" font-size="22" letter-spacing="-0.6"`;
const wordmark = (ink, accent) => `<text x="42" y="23.5" ${font} fill="${ink}"><tspan font-weight="600">Impekko</tspan><tspan font-weight="800" fill="${accent}">.</tspan></text>`; // text dot: follows the word whatever the fallback font
const lockup = (tile, ink, accent) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 140 32" role="img" aria-label="Impekko">${tile}${wordmark(ink, accent)}</svg>`;
const tile = `${GRAD}<rect width="32" height="32" rx="9" fill="url(#g)"/>${glyph()}`;

writeFileSync("public/icons/icon.svg", icon);
writeFileSync("public/icons/maskable.svg", maskable);
writeFileSync("public/brand/logo-light.svg", lockup(tile, "#111827", "#10B981"));
writeFileSync("public/brand/logo-dark.svg", lockup(tile, "#FFFFFF", "#10B981"));
writeFileSync("public/brand/logo-mono.svg", lockup(glyph("#111827", "#111827"), "#111827", "#111827"));

const png = (svg, size, out) => sharp(Buffer.from(svg), { density: 1200 }).resize(size, size).png().toFile(out);
// apple-touch: no rounded corners / transparency (iOS applies its own mask)
const square = icon.replace('rx="9" ', "");
await Promise.all([
  png(icon, 192, "public/icons/icon-192.png"),
  png(icon, 512, "public/icons/icon-512.png"),
  png(maskable, 512, "public/icons/maskable-512.png"),
  png(square, 180, "public/icons/apple-touch-icon.png"),
  png(icon, 64, "public/favicon.png"),
]);
console.log("brand assets written");
