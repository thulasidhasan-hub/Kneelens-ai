import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "export",
  basePath: "/Kneelens-ai",
  
  images: {
    unoptimized: true,
  },
};

export default nextConfig;