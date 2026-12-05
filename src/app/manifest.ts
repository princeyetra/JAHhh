import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "JAH — Study smarter",
    short_name: "JAH",
    description: "Your personal study coach. Turn course material into exam practice.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f6f7ff",
    theme_color: "#f6f7ff",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
