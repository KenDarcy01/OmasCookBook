import type { MetadataRoute } from "next";

export const dynamic = "force-static";

// Lets the cookbook be added to a phone's home screen with its own icon. The 1024px
// public/icons/app-icon-1024.png is the source for the App Store and Play icons later.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Oma's Cookbook",
    short_name: "Oma's Cookbook",
    description: "Oma's family recipes: the bakes, the puddings and the Sunday dinners.",
    id: "/recipes/",
    start_url: "/recipes/",
    scope: "/",
    display: "standalone",
    background_color: "#fffaf2",
    theme_color: "#7a2e5a",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
