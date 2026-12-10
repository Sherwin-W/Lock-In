import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  experimental: {
    // Proof photos are shrunk on the phone (~1600px JPEG); this leaves headroom.
    serverActions: { bodySizeLimit: "4mb" },
  },
};

export default nextConfig;
