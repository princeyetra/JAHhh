import type { NextConfig } from "next";
import { networkInterfaces } from "node:os";

const lanDevOrigins = Object.values(networkInterfaces()).flatMap((interfaces) =>
  interfaces?.filter((networkInterface) => networkInterface.family === "IPv4" && !networkInterface.internal)
    .map((networkInterface) => networkInterface.address) ?? [],
);

const nextConfig: NextConfig = {
  devIndicators: false,
  allowedDevOrigins: lanDevOrigins,
  serverExternalPackages: ["pdf-parse", "officeparser", "tesseract.js", "sharp"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
