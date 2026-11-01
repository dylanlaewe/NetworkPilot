import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "NetworkPilot",
    short_name: "NetworkPilot",
    description: "A private workspace for thoughtful professional outreach and durable relationship history.",
    start_url: "/today",
    display: "standalone",
    background_color: "#f2f1ed",
    theme_color: "#191a1d",
    icons: [
      { src: "/brand/pwa-192.png", sizes: "192x192", type: "image/png" },
      { src: "/brand/pwa-512.png", sizes: "512x512", type: "image/png" },
      { src: "/brand/pwa-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
