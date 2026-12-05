/**
 * Impekko brand assets — generates every icon / logo file from the single mark definition below.
 * Usage: node scripts/brand-assets.mjs   (then commit public/icons, public/brand, public/favicon.png)
 * Keep MARK in sync with src/components/logo.tsx.
 */
import sharp from "sharp";
import { writeFileSync } from "node:fs";

// White receipt (slanted top, scalloped bottom) with a check mark, on a vertical violet gradient. 32×32 grid.
const RECEIPT = "M10.6 8.2L20.9 6.8L22.5 23.2C22.35 26.60 19.35 26.75 19.2 23.35C19.05 26.75 16.05 26.90 15.9 23.5C15.75 26.90 12.75 27.05 12.6 23.65C12.45 27.05 9.45 27.20 9.3 23.8Z";
const CHECK = "M12.7 15.6L15.3 18.2L19.7 12.9";
const GRAD = `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8B7DF2"/><stop offset="1" stop-color="#5343D6"/></linearGradient></defs>`;
const glyph = (paper = "#fff", ink = "#362A86") =>
  `<g><path d="${RECEIPT}" fill="${paper}" stroke="${paper}" stroke-width="1.4" stroke-linejoin="round"/><path d="${CHECK}" fill="none" stroke="${ink}" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"/></g>`;

const icon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">${GRAD}<rect width="32" height="32" rx="9" fill="url(#g)"/>${glyph()}</svg>`;
const maskable = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">${GRAD}<rect width="32" height="32" fill="url(#g)"/><g transform="translate(4.8 4.8) scale(.7)">${glyph()}</g></svg>`;
const font = `font-family="Fredoka, Nunito, 'Varela Round', Quicksand, 'Arial Rounded MT Bold', sans-serif" font-size="23" letter-spacing="-0.2"`; // same typeface as the app wordmark (Fredoka 600)
const wordmark = (ink, accent) => `<text x="42" y="23.5" ${font} fill="${ink}"><tspan font-weight="600">impekko</tspan><tspan font-weight="800" fill="${accent}">.</tspan></text>`; // text dot: follows the word whatever the fallback font
const lockup = (tile, ink, accent) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 140 32" role="img" aria-label="Impekko">${tile}${wordmark(ink, accent)}</svg>`;
const tile = `${GRAD}<rect width="32" height="32" rx="9" fill="url(#g)"/>${glyph()}`;

writeFileSync("public/icons/icon.svg", icon);
writeFileSync("public/icons/maskable.svg", maskable);
writeFileSync("public/brand/logo-light.svg", lockup(tile, "#111827", "#10B981"));
writeFileSync("public/brand/logo-dark.svg", lockup(tile, "#FFFFFF", "#10B981"));
writeFileSync("public/brand/logo-mono.svg", lockup(glyph("#111827", "#FFFFFF"), "#111827", "#111827"));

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
