import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
  reactStrictMode: true,
  // Keep the dev-only Next badge off the bottom tab bar.
  devIndicators: { position: "top-right" },
  serverExternalPackages: ["@electric-sql/pglite"],
};

export default nextConfig;
