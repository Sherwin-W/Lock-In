import type { NextConfig } from "next";

// One id per build, compiled into the client bundle and /version.json so an open
// page can tell when a newer deployment is live. Kept in process.env because
// build workers load this file again and must see the same value.
const buildId = (process.env.APP_BUILD_ID ??= crypto.randomUUID());

const nextConfig: NextConfig = {
  env: { APP_BUILD_ID: buildId },
  reactStrictMode: true,
  // Keep the dev-only Next badge off the bottom tab bar.
  devIndicators: { position: "top-right" },
  serverExternalPackages: ["@electric-sql/pglite"],
  // Local demo media never belongs in a deployment.
  outputFileTracingExcludes: { "/**": ["./src/lib/local/fixtures/**"] },
  // Send metadata in <head> to every browser. Next otherwise streams it into
  // <body>, where Chrome ignores the manifest link and won't offer to install.
  htmlLimitedBots: /.*/,
  async headers() {
    return ["/sw.js", "/version.json"].map((source) => ({
      source,
      headers: [{ key: "Cache-Control", value: "no-cache" }],
    }));
  },
  experimental: {
    // Proof photos are shrunk on the phone (~1600px JPEG); this leaves headroom.
    serverActions: { bodySizeLimit: "4mb" },
  },
};

export default nextConfig;
