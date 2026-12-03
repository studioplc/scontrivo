import type { MetadataRoute } from "next";
import { BRAND } from "@/lib/brand";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: BRAND.name,
    short_name: BRAND.short,
    description: BRAND.tagline,
    start_url: "/dashboard",
    scope: "/",
    lang: "fr",
    display: "standalone",
    orientation: "portrait",
    background_color: "#F8FAFC",
    theme_color: BRAND.themeColor,
    categories: ["finance", "business", "productivity"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Capturer un justificatif", url: "/capture", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Boîte de réception", url: "/inbox" },
    ],
    // Android/Chrome: receive files shared from other apps (Web Share Target).
    share_target: {
      action: "/share-target",
      method: "POST",
      enctype: "multipart/form-data",
      params: { title: "title", text: "text", files: [{ name: "files", accept: ["image/*", "application/pdf"] }] },
    },
  } as MetadataRoute.Manifest;
}
