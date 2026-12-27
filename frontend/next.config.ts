import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "export",
  basePath: "/Kneelens-ai",
  assetPrefix: "/Kneelens-ai/", 
  images: {
    unoptimized: true,
  },
};

export default nextConfig;