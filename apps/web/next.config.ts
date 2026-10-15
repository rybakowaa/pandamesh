import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  transpilePackages: ["@pandamesh/shared"],
  async rewrites() {
    return [{ source: "/api/:path*", destination: "http://127.0.0.1:4000/:path*" }];
  },
  async headers() {
    return [{ source: "/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] }];
  },
};

export default nextConfig;
