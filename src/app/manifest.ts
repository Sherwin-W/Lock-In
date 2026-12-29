import type { MetadataRoute } from "next";

// Served at /manifest.webmanifest. URLs stay relative so any domain works.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Lock In",
    short_name: "Lock In",
    description: "A private weekly leaderboard for friends who keep each other honest.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#0b1020",
    theme_color: "#0b1020",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
